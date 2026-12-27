import {
  assertAllowedOrigin,
  checkRateLimit,
  errorResponse,
  getEntitlement,
  getProductionConfig,
  jsonResponse,
  logStructured,
  razorpayRequest,
  readJson,
  supabaseRest,
  verifySupabaseUser
} from './_lib/production.mjs';

function jwtClaims(token) {
  try {
    const part = String(token || '').split('.')[1];
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

function authenticatedAtSeconds(claims) {
  if (Number(claims.auth_time) > 0) return Number(claims.auth_time);
  const amrTimes = Array.isArray(claims.amr)
    ? claims.amr.map(entry => Number(entry && entry.timestamp) || 0).filter(Boolean)
    : [];
  return amrTimes.length ? Math.max(...amrTimes) : 0;
}

async function selectRows(config, path) {
  const rows = await supabaseRest(config, path, { service: true });
  return Array.isArray(rows) ? rows : [];
}

export async function POST(request) {
  const config = getProductionConfig();
  const originError = assertAllowedOrigin(request, config);
  if (originError) return originError;
  if (!config.accountsEnabled || !config.serverDataEnabled) {
    return errorResponse(503, 'ACCOUNTS_NOT_ENABLED', 'Accounts are not enabled yet.');
  }
  if (!checkRateLimit(request, 'account', 20)) {
    return errorResponse(429, 'RATE_LIMITED', 'Too many account requests.');
  }
  const user = await verifySupabaseUser(request, config).catch(() => null);
  if (!user) return errorResponse(401, 'AUTH_REQUIRED', 'Sign in first.');

  let payload;
  try {
    payload = await readJson(request, 16384);
  } catch (err) {
    return errorResponse(err.status || 400, err.code || 'INVALID_JSON', err.message);
  }

  try {
    if (payload.action === 'export') {
      const encoded = encodeURIComponent(user.id);
      const [profiles, resumes, versions, applications, subscriptions] = await Promise.all([
        selectRows(config, `profiles?id=eq.${encoded}&select=id,email,display_name,plan,plan_expires_at,created_at,updated_at`),
        selectRows(config, `resumes?user_id=eq.${encoded}&deleted_at=is.null&select=id,title,resume_data,jd_text,template,settings,schema_version,revision,created_at,updated_at&order=updated_at.desc&limit=20`),
        selectRows(config, `resume_versions?user_id=eq.${encoded}&select=id,client_id,label,resume_data,jd_text,created_at,updated_at&order=created_at.desc&limit=200`),
        selectRows(config, `applications?user_id=eq.${encoded}&select=id,client_id,role,company,status,applied_on,notes,created_at,updated_at&order=updated_at.desc&limit=2000`),
        selectRows(config, `subscriptions?user_id=eq.${encoded}&select=provider,provider_subscription_id,provider_plan_id,status,current_period_start,current_period_end,cancel_at_period_end,created_at,updated_at&order=created_at.desc`)
      ]);
      return jsonResponse({
        success: true,
        export: {
          exported_at: new Date().toISOString(),
          account: { id: user.id, email: user.email || null },
          profile: profiles[0] || null,
          resumes,
          resume_versions: versions,
          applications,
          subscriptions
        }
      });
    }

    if (payload.action === 'delete') {
      if (payload.confirmation !== 'DELETE') {
        return errorResponse(400, 'CONFIRMATION_REQUIRED', 'Type DELETE to confirm account deletion.');
      }
      const claims = jwtClaims(user.accessToken);
      const authTime = authenticatedAtSeconds(claims);
      if (!authTime || Date.now() / 1000 - authTime > 15 * 60) {
        return errorResponse(
          403,
          'REAUTH_REQUIRED',
          'For security, sign in again with a fresh email link, then delete your account within 15 minutes.'
        );
      }

      const entitlement = await getEntitlement(config, user.id);
      const subscription = entitlement.subscription;
      if (
        config.paymentsEnabled &&
        subscription &&
        ['created', 'authenticated', 'active', 'pending', 'halted', 'paused'].includes(subscription.status)
      ) {
        await razorpayRequest(
          config,
          `subscriptions/${encodeURIComponent(subscription.provider_subscription_id)}/cancel`,
          { method: 'POST', body: { cancel_at_cycle_end: false } }
        );
      }

      const encoded = encodeURIComponent(user.id);
      // Billing events are retained for dispute evidence, but remove any
      // user_id note stored by an earlier webhook version before deletion.
      try {
        const allSubscriptions = await selectRows(
          config,
          `subscriptions?user_id=eq.${encoded}&select=provider_subscription_id&limit=20`
        );
        for (const row of allSubscriptions) {
          const events = await selectRows(
            config,
            `billing_events?provider_subscription_id=eq.${encodeURIComponent(row.provider_subscription_id)}&select=id,payload&limit=100`
          );
          for (const event of events) {
            const payload = event.payload && typeof event.payload === 'object' ? { ...event.payload } : {};
            if (payload.subscription && typeof payload.subscription === 'object') {
              payload.subscription = { ...payload.subscription, notes: {} };
            }
            await supabaseRest(config, `billing_events?id=eq.${encodeURIComponent(event.id)}`, {
              method: 'PATCH', service: true, prefer: 'return=minimal', body: { payload }
            });
          }
        }
      } catch {
        logStructured('account_delete_billing_anonymise_failed', {});
      }
      await Promise.allSettled([
        supabaseRest(config, `product_events?user_id=eq.${encoded}`, {
          method: 'DELETE', service: true, prefer: 'return=minimal'
        }),
        supabaseRest(config, `client_errors?user_id=eq.${encoded}`, {
          method: 'DELETE', service: true, prefer: 'return=minimal'
        }),
        supabaseRest(config, `ai_usage_events?user_id=eq.${encoded}`, {
          method: 'PATCH', service: true, prefer: 'return=minimal', body: { user_id: null }
        })
      ]);

      const headers = {
        apikey: config.supabaseSecretKey,
        'Content-Type': 'application/json'
      };
      if (!config.supabaseSecretKey.startsWith('sb_secret_')) {
        headers.Authorization = `Bearer ${config.supabaseSecretKey}`;
      }
      const response = await fetch(
        `${config.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
        { method: 'DELETE', headers, signal: AbortSignal.timeout(15000) }
      );
      if (!response.ok) {
        return errorResponse(502, 'DELETE_FAILED', 'Account deletion could not be completed. Contact support.');
      }
      logStructured('account_deleted', {});
      return jsonResponse({ success: true, deleted: true });
    }

    return errorResponse(400, 'INVALID_ACTION', 'Unknown account action.');
  } catch (err) {
    logStructured('account_error', { action: payload.action, status: err.status || 500 });
    return errorResponse(502, 'ACCOUNT_UNAVAILABLE', 'Account service is temporarily unavailable.');
  }
}
