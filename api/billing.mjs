import {
  PRO_PRICE_PAISE,
  assertAllowedOrigin,
  checkRateLimit,
  errorResponse,
  getEntitlement,
  getProductionConfig,
  jsonResponse,
  logStructured,
  razorpayRequest,
  razorpaySubscriptionRow,
  readJson,
  supabaseRest,
  syncProfilePlan,
  upsertSubscription,
  verifyRazorpayCheckoutSignature,
  verifySupabaseUser
} from './_lib/production.mjs';

async function requireUser(request, config) {
  const user = await verifySupabaseUser(request, config).catch(() => null);
  if (!user) {
    return { error: errorResponse(401, 'AUTH_REQUIRED', 'Sign in before managing Pro.') };
  }
  return { user };
}

function entitlementPayload(entitlement) {
  return {
    plan: entitlement.plan,
    isPro: entitlement.isPro,
    status: entitlement.status,
    accessUntil: entitlement.accessUntil,
    cancelAtPeriodEnd: Boolean(entitlement.cancelAtPeriodEnd)
  };
}

export async function GET(request) {
  const config = getProductionConfig();
  const originError = assertAllowedOrigin(request, config);
  if (originError) return originError;
  if (!config.accountsEnabled) {
    return jsonResponse({
      success: true,
      paymentsEnabled: false,
      entitlement: { plan: 'free', isPro: false, status: 'accounts_disabled', accessUntil: null }
    });
  }
  const { user, error } = await requireUser(request, config);
  if (error) return error;
  const entitlement = await getEntitlement(config, user.id);
  await syncProfilePlan(config, user.id, entitlement);
  return jsonResponse({
    success: true,
    paymentsEnabled: config.paymentsEnabled,
    razorpayMode: config.paymentsEnabled ? config.razorpayMode : 'unconfigured',
    entitlement: entitlementPayload(entitlement)
  });
}

export async function POST(request) {
  const config = getProductionConfig();
  const originError = assertAllowedOrigin(request, config);
  if (originError) return originError;
  if (!checkRateLimit(request, 'billing', 30)) {
    return errorResponse(429, 'RATE_LIMITED', 'Too many billing requests.');
  }
  if (!config.paymentsEnabled) {
    return errorResponse(503, 'PAYMENTS_NOT_ENABLED', 'Pro payments are not enabled yet.');
  }

  const { user, error } = await requireUser(request, config);
  if (error) return error;

  let payload;
  try {
    payload = await readJson(request, 16384);
  } catch (err) {
    return errorResponse(err.status || 400, err.code || 'INVALID_JSON', err.message);
  }
  const action = String(payload.action || '');

  try {
    if (action === 'checkout') {
      const entitlement = await getEntitlement(config, user.id);
      if (entitlement.isPro) {
        return jsonResponse({
          success: true,
          alreadyPro: true,
          entitlement: entitlementPayload(entitlement)
        });
      }

      const existing = entitlement.subscription;
      if (existing && existing.status === 'created' && existing.provider_plan_id === config.razorpayPlanId) {
        return jsonResponse({
          success: true,
          checkout: {
            keyId: config.razorpayKeyId,
            subscriptionId: existing.provider_subscription_id,
            amountPaise: PRO_PRICE_PAISE,
            currency: 'INR'
          },
          entitlement: entitlementPayload(entitlement)
        });
      }
      if (existing && ['authenticated', 'active', 'pending', 'halted', 'paused'].includes(existing.status)) {
        return errorResponse(
          409,
          'SUBSCRIPTION_EXISTS',
          'A Pro subscription already exists for this account. Refresh billing status before trying again.'
        );
      }

      const subscription = await razorpayRequest(config, 'subscriptions', {
        method: 'POST',
        body: {
          plan_id: config.razorpayPlanId,
          total_count: 120,
          quantity: 1,
          customer_notify: 1,
          notes: { user_id: user.id, product: 'resucraft_pro' }
        }
      });
      if (subscription.plan_id !== config.razorpayPlanId) {
        return errorResponse(502, 'PLAN_MISMATCH', 'Razorpay returned an unexpected plan.');
      }
      const row = razorpaySubscriptionRow(user.id, subscription);
      await upsertSubscription(config, row);
      logStructured('billing_checkout_created', { status: subscription.status });
      return jsonResponse({
        success: true,
        checkout: {
          keyId: config.razorpayKeyId,
          subscriptionId: subscription.id,
          amountPaise: PRO_PRICE_PAISE,
          currency: 'INR'
        },
        entitlement: entitlementPayload(entitlement)
      });
    }

    if (action === 'verify') {
      const paymentId = String(payload.razorpay_payment_id || '');
      const subscriptionId = String(payload.razorpay_subscription_id || '');
      const signature = String(payload.razorpay_signature || '');
      if (!paymentId || !subscriptionId || !signature) {
        return errorResponse(400, 'INVALID_CHECKOUT_RESULT', 'Checkout result is incomplete.');
      }
      const rows = await supabaseRest(
        config,
        `subscriptions?provider_subscription_id=eq.${encodeURIComponent(subscriptionId)}&user_id=eq.${encodeURIComponent(user.id)}&select=*&limit=1`,
        { service: true }
      );
      const stored = Array.isArray(rows) ? rows[0] : null;
      if (!stored) {
        return errorResponse(403, 'SUBSCRIPTION_NOT_OWNED', 'This subscription does not belong to your account.');
      }
      const valid = verifyRazorpayCheckoutSignature(
        { paymentId, subscriptionId: stored.provider_subscription_id, signature },
        config.razorpayKeySecret
      );
      if (!valid) {
        return errorResponse(400, 'INVALID_SIGNATURE', 'Payment signature verification failed.');
      }

      const [subscription, payment] = await Promise.all([
        razorpayRequest(config, `subscriptions/${encodeURIComponent(subscriptionId)}`),
        razorpayRequest(config, `payments/${encodeURIComponent(paymentId)}`)
      ]);
      if (
        subscription.id !== stored.provider_subscription_id ||
        subscription.plan_id !== config.razorpayPlanId ||
        payment.subscription_id !== stored.provider_subscription_id ||
        Number(payment.amount) !== PRO_PRICE_PAISE ||
        payment.currency !== 'INR' ||
        !['captured', 'authorized'].includes(payment.status)
      ) {
        return errorResponse(502, 'PAYMENT_MISMATCH', 'Razorpay payment details did not match the ₹99 Pro plan.');
      }

      await upsertSubscription(config, razorpaySubscriptionRow(user.id, subscription, {
        last_payment_id: paymentId,
        cancel_at_period_end: stored.cancel_at_period_end
      }));
      const entitlement = await getEntitlement(config, user.id);
      await syncProfilePlan(config, user.id, entitlement);
      logStructured('billing_checkout_verified', { status: subscription.status });
      return jsonResponse({ success: true, entitlement: entitlementPayload(entitlement) });
    }

    if (action === 'cancel') {
      const entitlement = await getEntitlement(config, user.id);
      const stored = entitlement.subscription;
      if (!stored || ['cancelled', 'completed', 'expired'].includes(stored.status)) {
        return jsonResponse({ success: true, entitlement: entitlementPayload(entitlement) });
      }
      const cancelAtCycleEnd = stored.status !== 'created';
      const subscription = await razorpayRequest(
        config,
        `subscriptions/${encodeURIComponent(stored.provider_subscription_id)}/cancel`,
        { method: 'POST', body: { cancel_at_cycle_end: cancelAtCycleEnd } }
      );
      await upsertSubscription(config, razorpaySubscriptionRow(user.id, subscription, {
        last_payment_id: stored.last_payment_id,
        cancel_at_period_end: cancelAtCycleEnd
      }));
      const updated = await getEntitlement(config, user.id);
      await syncProfilePlan(config, user.id, updated);
      logStructured('billing_cancel_requested', { status: subscription.status, cancelAtCycleEnd });
      return jsonResponse({ success: true, entitlement: entitlementPayload(updated) });
    }

    return errorResponse(400, 'INVALID_ACTION', 'Unknown billing action.');
  } catch (err) {
    logStructured('billing_error', { action, status: err.status || 500 });
    return errorResponse(
      err.status && err.status < 500 ? err.status : 502,
      'BILLING_UNAVAILABLE',
      'Billing is temporarily unavailable. No Pro change was made from this request.'
    );
  }
}
