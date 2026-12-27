import crypto from 'node:crypto';

export const RELEASE = '20261227_production_shell';
export const PRO_PRICE_PAISE = 9900;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://resucraftai.vercel.app',
  'https://resucraftaai.netlify.app',
  'https://resucraft.ai',
  'https://www.resucraft.ai'
];

const rateBuckets = new Map();

function clean(value) {
  return String(value || '').trim();
}

function boolEnv(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function intEnv(value, fallback) {
  const parsed = Number.parseInt(String(value || ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getProductionConfig(env = process.env) {
  const supabaseUrl = clean(env.SUPABASE_URL).replace(/\/+$/, '');
  const supabasePublishableKey = clean(
    env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY
  );
  const supabaseSecretKey = clean(
    env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  );
  const razorpayKeyId = clean(env.RAZORPAY_KEY_ID);
  const razorpayKeySecret = clean(env.RAZORPAY_KEY_SECRET);
  const razorpayPlanId = clean(env.RAZORPAY_PRO_PLAN_ID);
  const razorpayWebhookSecret = clean(env.RAZORPAY_WEBHOOK_SECRET);
  const appUrl = clean(env.APP_URL || 'https://resucraftai.vercel.app').replace(/\/+$/, '');
  const environment = clean(env.APP_ENV || env.VERCEL_ENV || 'production').toLowerCase();
  const razorpayMode = razorpayKeyId.startsWith('rzp_live_')
    ? 'live'
    : razorpayKeyId.startsWith('rzp_test_')
      ? 'test'
      : razorpayKeyId
        ? 'unknown'
        : 'unconfigured';
  const paymentsModeAllowed = environment === 'production'
    ? razorpayMode === 'live'
    : razorpayMode === 'test' || boolEnv(env.ALLOW_LIVE_PAYMENTS_IN_PREVIEW, false);

  let supabaseUrlValid = false;
  try {
    const parsedSupabaseUrl = new URL(supabaseUrl);
    supabaseUrlValid = parsedSupabaseUrl.protocol === 'https:' ||
      (parsedSupabaseUrl.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(parsedSupabaseUrl.hostname));
  } catch { supabaseUrlValid = false; }
  const accountsEnabled = Boolean(supabaseUrlValid && supabasePublishableKey);
  const cloudSyncEnabled = accountsEnabled;
  const serverDataEnabled = Boolean(supabaseUrlValid && supabaseSecretKey);
  const paymentsEnabled = Boolean(
    accountsEnabled &&
    serverDataEnabled &&
    razorpayKeyId &&
    razorpayKeySecret &&
    razorpayPlanId.startsWith('plan_') &&
    razorpayWebhookSecret &&
    paymentsModeAllowed
  );
  const telemetryEnabled = serverDataEnabled && boolEnv(env.TELEMETRY_ENABLED, true);
  // Before payments exist, AI remains in observe mode so the current guest
  // experience does not change. Once ₹99 Pro is enabled, owner-funded AI
  // requires an account and the free allowance is enforced unless the
  // operator explicitly overrides either setting. Pro itself is unlimited
  // for normal human use; only invisible anti-abuse limits apply.
  const requireAuthForAi = accountsEnabled && boolEnv(env.AI_REQUIRE_AUTH, paymentsEnabled);
  const aiEntitlementMode = clean(env.AI_ENTITLEMENT_MODE || (paymentsEnabled ? 'enforce' : 'observe'))
    .toLowerCase() === 'enforce' ? 'enforce' : 'observe';

  return {
    release: RELEASE,
    environment,
    appUrl,
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    razorpayKeyId,
    razorpayKeySecret,
    razorpayPlanId,
    razorpayWebhookSecret,
    razorpayMode,
    accountsEnabled,
    cloudSyncEnabled,
    serverDataEnabled,
    paymentsEnabled,
    telemetryEnabled,
    googleAuthEnabled: accountsEnabled && boolEnv(env.SUPABASE_GOOGLE_AUTH_ENABLED, false),
    requireAuthForAi,
    aiEntitlementMode,
    aiFreeMonthlyRequests: Math.max(0, intEnv(env.AI_FREE_MONTHLY_REQUESTS, 25)),
    aiDailyOwnerBudgetInr: Math.max(0, Number(env.AI_DAILY_OWNER_BUDGET_INR || 0) || 0),
    allowedOrigins: new Set([
      ...DEFAULT_ALLOWED_ORIGINS,
      appUrl,
      ...clean(env.ALLOWED_ORIGINS).split(',').map(v => v.trim()).filter(Boolean)
    ])
  };
}

export function publicConfig(config = getProductionConfig()) {
  return {
    release: config.release,
    environment: config.environment,
    accountsEnabled: config.accountsEnabled,
    cloudSyncEnabled: config.cloudSyncEnabled,
    paymentsEnabled: config.paymentsEnabled,
    telemetryEnabled: config.telemetryEnabled,
    googleAuthEnabled: config.googleAuthEnabled,
    requireAuthForAi: config.requireAuthForAi,
    aiEntitlementMode: config.aiEntitlementMode,
    aiFreeMonthlyRequests: config.aiFreeMonthlyRequests,
    supabaseUrl: config.accountsEnabled ? config.supabaseUrl : '',
    supabasePublishableKey: config.accountsEnabled ? config.supabasePublishableKey : '',
    razorpayKeyId: config.paymentsEnabled ? config.razorpayKeyId : '',
    razorpayMode: config.paymentsEnabled ? config.razorpayMode : 'unconfigured',
    proPricePaise: PRO_PRICE_PAISE,
    proPriceLabel: '₹99/month'
  };
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...extraHeaders
    }
  });
}

export function errorResponse(status, code, message) {
  return jsonResponse({ success: false, error: code, message }, status);
}

export function isAllowedOrigin(origin, config = getProductionConfig()) {
  if (!origin) return false;
  if (config.allowedOrigins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function assertAllowedOrigin(request, config = getProductionConfig()) {
  const origin = request.headers.get('origin') || '';
  if (isAllowedOrigin(origin, config)) return null;
  const method = String(request.method || 'GET').toUpperCase();
  const fetchSite = request.headers.get('sec-fetch-site') || '';
  if (!origin && (method === 'GET' || method === 'HEAD') &&
      (!fetchSite || fetchSite === 'same-origin' || fetchSite === 'none')) {
    return null;
  }
  return errorResponse(403, 'ORIGIN_NOT_ALLOWED', 'This request origin is not allowed.');
}

export async function readJson(request, maxBytes = 65536) {
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    const err = new Error('Request body is too large.');
    err.status = 413;
    err.code = 'PAYLOAD_TOO_LARGE';
    throw err;
  }
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object');
    return parsed;
  } catch {
    const err = new Error('Request body must be a JSON object.');
    err.status = 400;
    err.code = 'INVALID_JSON';
    throw err;
  }
}

export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  return clean(
    request.headers.get('x-real-ip') ||
    forwarded.split(',')[0] ||
    request.headers.get('x-nf-client-connection-ip') ||
    'unknown'
  );
}

export function checkRateLimit(request, bucket, limit, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const key = `${bucket}:${clientIp(request)}`;
  const recent = (rateBuckets.get(key) || []).filter(ts => now - ts < windowMs);
  if (recent.length >= limit) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 5000) {
    for (const [bucketKey, timestamps] of rateBuckets) {
      if (!timestamps.some(ts => now - ts < windowMs)) rateBuckets.delete(bucketKey);
    }
  }
  return true;
}

function supabaseHeaders(config, { service = false, userToken = '', prefer = '' } = {}) {
  const headers = {
    apikey: service ? config.supabaseSecretKey : config.supabasePublishableKey,
    'Content-Type': 'application/json'
  };
  if (userToken) headers.Authorization = `Bearer ${userToken}`;
  else if (service && !config.supabaseSecretKey.startsWith('sb_secret_')) {
    // Legacy service_role keys are JWTs and are also sent as bearer tokens.
    headers.Authorization = `Bearer ${config.supabaseSecretKey}`;
  } else if (!service && !config.supabasePublishableKey.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${config.supabasePublishableKey}`;
  }
  if (prefer) headers.Prefer = prefer;
  return headers;
}

export async function supabaseRest(config, path, options = {}) {
  if (!config.supabaseUrl) throw new Error('Supabase is not configured.');
  const response = await fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: supabaseHeaders(config, options),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs || 10000)
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!response.ok) {
    const message = data && typeof data === 'object'
      ? data.message || data.error_description || data.error || `Supabase HTTP ${response.status}`
      : `Supabase HTTP ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function bearerToken(request) {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export async function verifySupabaseUser(request, config = getProductionConfig()) {
  const token = bearerToken(request);
  if (!token || !config.accountsEnabled) return null;
  const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
    headers: supabaseHeaders(config, { userToken: token }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  if (!user || !user.id) return null;
  return { ...user, accessToken: token };
}

export function subscriptionEntitlement(subscription, now = new Date()) {
  if (!subscription) return { isPro: false, status: 'free', accessUntil: null };
  const periodEnd = subscription.current_period_end
    ? new Date(subscription.current_period_end)
    : null;
  const graceEnd = periodEnd ? new Date(periodEnd.getTime() + 3 * 24 * 60 * 60 * 1000) : null;
  const status = subscription.status || 'free';
  let isPro = false;
  let accessUntil = null;
  if (['active', 'authenticated'].includes(status)) {
    if (!periodEnd) {
      isPro = true;
    } else if (periodEnd > now) {
      isPro = true;
      accessUntil = periodEnd;
    } else if (graceEnd > now) {
      // Renewal webhooks can arrive late; do not cut off a paying customer
      // for a short provider/notification delay.
      isPro = true;
      accessUntil = graceEnd;
    }
  } else if (['pending', 'halted'].includes(status)) {
    if (periodEnd && periodEnd > now) {
      isPro = true;
      accessUntil = periodEnd;
    } else if (graceEnd && graceEnd > now) {
      isPro = true;
      accessUntil = graceEnd;
    }
  } else if (['paused', 'cancelled', 'completed'].includes(status)) {
    if (periodEnd && periodEnd > now) {
      isPro = true;
      accessUntil = periodEnd;
    }
  }
  return {
    isPro,
    status,
    accessUntil: isPro && accessUntil ? accessUntil.toISOString() : null,
    cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end)
  };
}

export async function getEntitlement(config, userId) {
  if (!config.serverDataEnabled || !userId) {
    return { plan: 'free', isPro: false, status: 'free', accessUntil: null, subscription: null };
  }
  const subscriptions = await supabaseRest(
    config,
    `subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=*&order=created_at.desc&limit=5`,
    { service: true }
  );
  const rows = Array.isArray(subscriptions) ? subscriptions : [];
  for (const subscription of rows) {
    const entitlement = subscriptionEntitlement(subscription);
    if (entitlement.isPro) {
      return {
        plan: 'pro',
        isPro: true,
        status: entitlement.status,
        accessUntil: entitlement.accessUntil,
        cancelAtPeriodEnd: entitlement.cancelAtPeriodEnd,
        subscription
      };
    }
  }
  const latest = rows[0] || null;
  return {
    plan: 'free',
    isPro: false,
    status: latest ? latest.status : 'free',
    accessUntil: null,
    cancelAtPeriodEnd: Boolean(latest && latest.cancel_at_period_end),
    subscription: latest
  };
}

export async function syncProfilePlan(config, userId, entitlement) {
  if (!config.serverDataEnabled || !userId) return;
  await supabaseRest(config, `profiles?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    service: true,
    prefer: 'return=minimal',
    body: {
      plan: entitlement.isPro ? 'pro' : 'free',
      plan_source: entitlement.subscription ? 'razorpay' : null,
      plan_expires_at: entitlement.accessUntil || null
    }
  }).catch(() => {});
}

export async function razorpayRequest(config, path, options = {}) {
  const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json'
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs || 15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.description || data?.error?.message || `Razorpay HTTP ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

function timingSafeEqualHex(expected, actual) {
  const a = Buffer.from(String(expected || ''), 'utf8');
  const b = Buffer.from(String(actual || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayCheckoutSignature({ paymentId, subscriptionId, signature }, secret) {
  if (!paymentId || !subscriptionId || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex');
  return timingSafeEqualHex(expected, signature);
}

export function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeEqualHex(expected, signature);
}

export function razorpaySubscriptionRow(userId, subscription, extra = {}) {
  const toIso = seconds => seconds ? new Date(Number(seconds) * 1000).toISOString() : null;
  return {
    user_id: userId,
    provider: 'razorpay',
    provider_customer_id: subscription.customer_id || extra.provider_customer_id || null,
    provider_subscription_id: subscription.id,
    provider_plan_id: subscription.plan_id,
    status: subscription.status,
    current_period_start: toIso(subscription.current_start),
    current_period_end: toIso(subscription.current_end),
    cancel_at_period_end: Boolean(subscription.cancel_at_cycle_end ?? extra.cancel_at_period_end),
    cancelled_at: subscription.ended_at ? toIso(subscription.ended_at) : null,
    last_payment_id: extra.last_payment_id || null,
    raw_status: {
      id: subscription.id,
      plan_id: subscription.plan_id,
      customer_id: subscription.customer_id || null,
      status: subscription.status,
      current_start: subscription.current_start || null,
      current_end: subscription.current_end || null,
      charge_at: subscription.charge_at || null,
      paid_count: subscription.paid_count ?? null,
      remaining_count: subscription.remaining_count ?? null,
      source: subscription.source || null
    }
  };
}

export async function upsertSubscription(config, row) {
  const data = await supabaseRest(config, 'subscriptions?on_conflict=provider_subscription_id', {
    method: 'POST',
    service: true,
    prefer: 'resolution=merge-duplicates,return=representation',
    body: row
  });
  return Array.isArray(data) ? data[0] : data;
}

const EVENT_PROPERTIES = {
  app_loaded: ['view', 'signed_in', 'plan'],
  resume_loaded: ['source', 'signed_in', 'plan'],
  analysis_completed: ['score_bucket', 'signed_in', 'plan'],
  tailor_completed: ['method', 'signed_in', 'plan'],
  export_completed: ['format', 'template', 'signed_in', 'plan'],
  account_signed_in: ['method', 'plan'],
  cloud_saved: ['kind', 'plan'],
  cloud_conflict: ['kind', 'plan'],
  checkout_started: ['plan'],
  checkout_completed: ['plan'],
  subscription_cancelled: ['plan']
};

function coarseString(value, max = 60) {
  const text = clean(value).slice(0, max);
  return /^[A-Za-z0-9 _.:/-]+$/.test(text) ? text : '';
}

const EVENT_PROPERTY_VALUES = {
  view: new Set(['scanner', 'results']),
  source: new Set(['custom', 'sample', 'blank']),
  score_bucket: new Set(['0-49', '50-74', '75-89', '90-100']),
  method: new Set(['email', 'magic_link', 'google', 'session', 'ai', 'local']),
  format: new Set(['pdf', 'docx']),
  template: new Set(['classic-ats', 'tech', 'executive', 'minimal', 'nordic']),
  kind: new Set(['resume', 'versions', 'applications']),
  plan: new Set(['free', 'pro', 'unknown'])
};

export function sanitizeProductEvent(input) {
  const eventName = clean(input && input.event_name);
  const allowed = EVENT_PROPERTIES[eventName];
  if (!allowed) return null;
  const source = input.properties && typeof input.properties === 'object' ? input.properties : {};
  const properties = {};
  for (const key of allowed) {
    if (key === 'signed_in' && typeof source[key] === 'boolean') {
      properties[key] = source[key];
    } else if (EVENT_PROPERTY_VALUES[key]) {
      const value = coarseString(source[key]);
      if (EVENT_PROPERTY_VALUES[key].has(value)) properties[key] = value;
    }
  }
  return {
    event_name: eventName,
    properties,
    path: coarseString(input.path || '/', 200) || '/',
    release: RELEASE
  };
}

export function scrubText(value, max = 1000) {
  return String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, '[phone]')
    .replace(/https?:\/\/[^\s)]+/gi, '[url]')
    .replace(/\b(?:sb_publishable|sb_secret|rzp_(?:live|test)|AIza)[A-Za-z0-9_-]+\b/g, '[secret]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .slice(0, max);
}

export function sanitizeClientError(input) {
  const message = scrubText(input && input.message, 1000).trim();
  if (!message) return null;
  const stack = scrubText(input && input.stack, 6000);
  const fingerprint = crypto
    .createHash('sha256')
    .update(`${message}\n${stack.split('\n').slice(0, 3).join('\n')}`)
    .digest('hex')
    .slice(0, 32);
  return {
    fingerprint,
    message,
    stack: stack || null,
    path: coarseString(input.path || '/', 200) || '/',
    release: RELEASE
  };
}

const GEMINI_PRICES_USD_PER_MILLION = {
  'gemini-3-flash-preview': { input: 0.50, output: 3.00 },
  'gemini-3.5-flash': { input: 1.50, output: 9.00 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-2.5-flash': { input: 0.30, output: 2.50 }
};

export function estimateGeminiCostInr(model, usage = {}, usdInr = Number(process.env.USD_INR_RATE || 92.85)) {
  const price = GEMINI_PRICES_USD_PER_MILLION[model];
  if (!price) return null;
  const prompt = Number(usage.promptTokenCount || usage.prompt_tokens || 0);
  const output = Number(usage.candidatesTokenCount || usage.output_tokens || 0);
  const thoughts = Number(usage.thoughtsTokenCount || usage.thoughts_tokens || 0);
  const usd = (prompt * price.input + (output + thoughts) * price.output) / 1_000_000;
  return Math.round(usd * usdInr * 1_000_000) / 1_000_000;
}

export async function insertServiceRow(config, table, row) {
  if (!config.telemetryEnabled && ['product_events', 'client_errors', 'ai_usage_events'].includes(table)) {
    return false;
  }
  if (!config.serverDataEnabled) return false;
  await supabaseRest(config, table, {
    method: 'POST',
    service: true,
    prefer: 'return=minimal',
    body: row,
    timeoutMs: 5000
  });
  return true;
}

export function logStructured(event, fields = {}) {
  const safe = {};
  for (const [key, value] of Object.entries(fields)) {
    if (/email|name|phone|resume|jd|prompt|token|secret|key|authorization/i.test(key)) continue;
    safe[key] = typeof value === 'string' ? scrubText(value, 300) : value;
  }
  console.log(JSON.stringify({ event, release: RELEASE, ...safe }));
}
