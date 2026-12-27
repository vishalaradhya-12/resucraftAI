/**
 * Netlify Serverless Function: parse-resume.js
 * 
 * Uses Google Gemini 1.5 Flash to semantically parse complex, multi-column,
 * Canva, or scanned resumes into ResuCraft's high-precision JSON schema.
 * 
 * Environment Variable: GEMINI_API_KEY (configured in Netlify Site Configuration)
 * Also supports a client-supplied key via the 'x-gemini-key' header only.
 * Requests are origin-checked, rate-limited and payload-limited to protect the owner's quota.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'https://resucraftai.vercel.app',
  'https://resucraftaai.netlify.app',
  'https://resucraft.ai',
  'https://www.resucraft.ai'
];
const MAX_BODY_BYTES = 4_000_000;
const MAX_TEXT_CHARS = 120_000;
const MAX_JD_CHARS = 30_000;
const MAX_IMAGES = 5;
const MAX_IMAGE_BASE64_CHARS = 1_500_000;
const MAX_DOCUMENT_BASE64_CHARS = 3_000_000;
const MAX_LAYOUT_CHARS = 80_000;
const MAX_CHAT_MESSAGE_CHARS = 2_000;
const MAX_CHAT_HISTORY = 16;
const MAX_CHAT_RESUME_CHARS = 60_000;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const rateLimitBuckets = new Map();

function configuredAllowedOrigins() {
  const extra = String(process.env.ALLOWED_ORIGINS || '')
    .split(',').map(v => v.trim()).filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Non-browser clients do not send Origin; rate limits still apply.
  if (configuredAllowedOrigins().has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch (e) {
    return false;
  }
}

function corsHeaders(event) {
  const origin = event && event.headers ? (event.headers.origin || event.headers.Origin || '') : '';
  const headers = {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-gemini-key, x-resucraft-anonymous-id',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Vary': 'Origin'
  };
  if (origin && isAllowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function clientIp(event) {
  const h = (event && event.headers) || {};
  const forwarded = String(h['x-forwarded-for'] || h['X-Forwarded-For'] || '').split(',')[0].trim();
  return h['x-nf-client-connection-ip'] || h['x-real-ip'] || forwarded || 'unknown';
}

function checkRateLimit(event) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const configured = Number.parseInt(process.env.AI_RATE_LIMIT_PER_10_MIN || '30', 10);
  const limit = Number.isFinite(configured) && configured > 0 ? Math.min(configured, 300) : 30;
  const key = clientIp(event);
  const recent = (rateLimitBuckets.get(key) || []).filter(ts => now - ts < windowMs);
  if (recent.length >= limit) {
    rateLimitBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateLimitBuckets.set(key, recent);
  if (rateLimitBuckets.size > 5000) {
    for (const [bucketKey, timestamps] of rateLimitBuckets) {
      if (!timestamps.some(ts => now - ts < windowMs)) rateLimitBuckets.delete(bucketKey);
    }
  }
  return true;
}


/* --------------------------------------------------------------------------
 * Production shell: AI entitlement + cost observability
 *
 * Guest/local behaviour is unchanged until Supabase accounts are configured.
 * Once Razorpay Pro is enabled, owner-funded AI requires a signed-in account
 * and free users get a monthly allowance; Pro is unlimited for normal human
 * use. A user-supplied Gemini key is recorded as user-funded and does not
 * consume the free owner-funded allowance, but it does not bypass sign-in
 * when accounts/payments are enabled.
 * ------------------------------------------------------------------------ */
const PRODUCTION_RELEASE = '20261227_production_shell';
const GEMINI_PRICES_USD_PER_MILLION = {
  'gemini-3-flash-preview': { input: 0.50, output: 3.00 },
  'gemini-3.5-flash': { input: 1.50, output: 9.00 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-2.5-flash': { input: 0.30, output: 2.50 }
};

function cleanEnv(value) {
  return String(value || '').trim();
}

function boolEnv(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function productionAiConfig(env = process.env) {
  const supabaseUrl = cleanEnv(env.SUPABASE_URL).replace(/\/+$/, '');
  const supabasePublishableKey = cleanEnv(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY);
  const supabaseSecretKey = cleanEnv(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY);
  const razorpayKeyId = cleanEnv(env.RAZORPAY_KEY_ID);
  const environment = cleanEnv(env.APP_ENV || env.VERCEL_ENV || 'production').toLowerCase();
  const razorpayMode = razorpayKeyId.startsWith('rzp_live_')
    ? 'live'
    : razorpayKeyId.startsWith('rzp_test_')
      ? 'test'
      : razorpayKeyId ? 'unknown' : 'unconfigured';
  const paymentsModeAllowed = environment === 'production'
    ? razorpayMode === 'live'
    : razorpayMode === 'test' || boolEnv(env.ALLOW_LIVE_PAYMENTS_IN_PREVIEW, false);
  let supabaseUrlValid = false;
  try {
    const parsed = new URL(supabaseUrl);
    supabaseUrlValid = parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname));
  } catch { supabaseUrlValid = false; }
  const accountsEnabled = Boolean(supabaseUrlValid && supabasePublishableKey);
  const serverDataEnabled = Boolean(supabaseUrlValid && supabaseSecretKey);
  const paymentsEnabled = Boolean(
    accountsEnabled && serverDataEnabled && razorpayKeyId &&
    cleanEnv(env.RAZORPAY_KEY_SECRET) &&
    cleanEnv(env.RAZORPAY_PRO_PLAN_ID).startsWith('plan_') &&
    cleanEnv(env.RAZORPAY_WEBHOOK_SECRET) &&
    paymentsModeAllowed
  );
  const freeMonthly = Number.parseInt(String(env.AI_FREE_MONTHLY_REQUESTS || '25'), 10);
  return {
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    accountsEnabled,
    serverDataEnabled,
    paymentsEnabled,
    telemetryEnabled: serverDataEnabled && boolEnv(env.TELEMETRY_ENABLED, true),
    requireAuthForAi: accountsEnabled && boolEnv(env.AI_REQUIRE_AUTH, paymentsEnabled),
    aiEntitlementMode: cleanEnv(env.AI_ENTITLEMENT_MODE || (paymentsEnabled ? 'enforce' : 'observe'))
      .toLowerCase() === 'enforce' ? 'enforce' : 'observe',
    aiFreeMonthlyRequests: Number.isFinite(freeMonthly) ? Math.max(0, freeMonthly) : 25,
    aiDailyOwnerBudgetInr: Math.max(0, Number(env.AI_DAILY_OWNER_BUDGET_INR || 0) || 0),
    usdInrRate: Number(env.USD_INR_RATE || 92.85) || 92.85
  };
}

function eventHeader(event, name) {
  const headers = (event && event.headers) || {};
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return String(value || '');
  }
  return '';
}

function supabaseAiHeaders(config, options = {}) {
  const headers = {
    apikey: options.service ? config.supabaseSecretKey : config.supabasePublishableKey,
    'Content-Type': 'application/json'
  };
  if (options.userToken) {
    headers.Authorization = `Bearer ${options.userToken}`;
  } else if (options.service && !config.supabaseSecretKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${config.supabaseSecretKey}`;
  } else if (!options.service && !config.supabasePublishableKey.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${config.supabasePublishableKey}`;
  }
  if (options.prefer) headers.Prefer = options.prefer;
  return headers;
}

async function supabaseAiRequest(config, path, options = {}) {
  const response = await fetch(`${config.supabaseUrl}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: supabaseAiHeaders(config, options),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
      ? AbortSignal.timeout(options.timeoutMs || 8000)
      : undefined
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!response.ok) {
    const err = new Error(
      data && typeof data === 'object'
        ? data.message || data.error_description || data.error || `Supabase HTTP ${response.status}`
        : `Supabase HTTP ${response.status}`
    );
    err.status = response.status;
    throw err;
  }
  return data;
}

async function verifyAiUser(event, config) {
  const match = eventHeader(event, 'authorization').match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token || !config.accountsEnabled) return { user: null, tokenPresent: Boolean(token) };
  try {
    const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      headers: supabaseAiHeaders(config, { userToken: token }),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(8000)
        : undefined
    });
    if (response.status === 401 || response.status === 403) {
      return { user: null, tokenPresent: true, invalidToken: true };
    }
    if (!response.ok) return { user: null, tokenPresent: true, unavailable: true };
    const user = await response.json().catch(() => null);
    return { user: user && user.id ? user : null, tokenPresent: true, invalidToken: !(user && user.id) };
  } catch {
    return { user: null, tokenPresent: true, unavailable: true };
  }
}

function aiSubscriptionEntitlement(subscription, now = new Date()) {
  if (!subscription) return { isPro: false, status: 'free' };
  const periodEnd = subscription.current_period_end
    ? new Date(subscription.current_period_end)
    : null;
  const graceEnd = periodEnd ? new Date(periodEnd.getTime() + 3 * 24 * 60 * 60 * 1000) : null;
  const status = subscription.status || 'free';
  let isPro = false;
  if (['active', 'authenticated'].includes(status)) {
    isPro = !periodEnd || periodEnd > now || graceEnd > now;
  } else if (['pending', 'halted'].includes(status)) {
    isPro = Boolean((periodEnd && periodEnd > now) || (graceEnd && graceEnd > now));
  } else if (['paused', 'cancelled', 'completed'].includes(status)) {
    isPro = Boolean(periodEnd && periodEnd > now);
  }
  return { isPro, status };
}

async function getAiEntitlement(config, userId) {
  const rows = await supabaseAiRequest(
    config,
    `subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=status,current_period_end,cancel_at_period_end,created_at&order=created_at.desc&limit=5`,
    { service: true }
  );
  for (const row of Array.isArray(rows) ? rows : []) {
    const entitlement = aiSubscriptionEntitlement(row);
    if (entitlement.isPro) return { plan: 'pro', isPro: true, status: entitlement.status };
  }
  return { plan: 'free', isPro: false, status: rows && rows[0] ? rows[0].status : 'free' };
}

async function countFreeAiRequests(config, userId, allowance) {
  if (allowance <= 0) return 1;
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const rows = await supabaseAiRequest(
    config,
    `ai_usage_events?user_id=eq.${encodeURIComponent(userId)}&funding=eq.owner&status=in.(success,error)&created_at=gte.${encodeURIComponent(monthStart)}&select=id&limit=${allowance + 1}`,
    { service: true }
  );
  return Array.isArray(rows) ? rows.length : 0;
}

async function ownerAiCostTodayInr(config) {
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const data = await supabaseAiRequest(config, 'rpc/ai_owner_cost_since', {
    method: 'POST',
    service: true,
    body: { since: dayStart.toISOString() }
  });
  if (typeof data === 'number') return data;
  if (Array.isArray(data) && data[0]) {
    return Number(data[0].ai_owner_cost_since || data[0].sum || 0) || 0;
  }
  return Number(data) || 0;
}

function aiTaskForPayload(payload) {
  if (payload && payload.repairContext) return 'repair';
  if (payload && ['jd', 'tailor', 'tailor_full', 'chat'].includes(payload.mode)) return payload.mode;
  return 'parse';
}

function estimateGeminiCostInr(model, usage = {}, usdInr = 92.85) {
  const price = GEMINI_PRICES_USD_PER_MILLION[model];
  if (!price) return null;
  const prompt = Number(usage.promptTokenCount || usage.prompt_tokens || 0);
  const output = Number(usage.candidatesTokenCount || usage.output_tokens || 0);
  const thoughts = Number(usage.thoughtsTokenCount || usage.thoughts_tokens || 0);
  const usd = (prompt * price.input + (output + thoughts) * price.output) / 1_000_000;
  return Math.round(usd * usdInr * 1_000_000) / 1_000_000;
}

async function recordAiUsage(context, status, usage = {}, errorCode = null) {
  if (!context || !context.config.serverDataEnabled || !context.config.telemetryEnabled) return false;
  const model = context.model || 'unknown';
  const row = {
    user_id: context.userId || null,
    anonymous_id: context.anonymousId || null,
    task: context.task,
    model,
    status,
    funding: context.funding,
    latency_ms: Math.max(0, Date.now() - context.startedAt),
    prompt_tokens: Number(usage.promptTokenCount || 0) || null,
    output_tokens: Number(usage.candidatesTokenCount || 0) || null,
    thoughts_tokens: Number(usage.thoughtsTokenCount || 0) || null,
    total_tokens: Number(usage.totalTokenCount || 0) || null,
    estimated_cost_inr: estimateGeminiCostInr(model, usage, context.config.usdInrRate),
    error_code: errorCode ? String(errorCode).slice(0, 120) : null,
    release: PRODUCTION_RELEASE
  };
  try {
    await supabaseAiRequest(context.config, 'ai_usage_events', {
      method: 'POST',
      service: true,
      prefer: 'return=minimal',
      body: row,
      timeoutMs: 3000
    });
    return true;
  } catch {
    return false;
  }
}

async function authorizeAiRequest(event, payload, suppliedKey) {
  const config = productionAiConfig();
  const anonymousRaw = eventHeader(event, 'x-resucraft-anonymous-id');
  const context = {
    config,
    userId: null,
    anonymousId: /^[A-Za-z0-9_-]{8,80}$/.test(anonymousRaw) ? anonymousRaw : null,
    task: aiTaskForPayload(payload),
    funding: suppliedKey ? 'user_key' : 'owner',
    plan: 'free',
    model: 'unknown',
    startedAt: Date.now()
  };
  const fail = (status, code, message) => ({ context, error: { status, code, message } });

  if (config.accountsEnabled && !eventHeader(event, 'origin')) {
    return fail(403, 'ORIGIN_NOT_ALLOWED', 'Origin not allowed.');
  }

  const auth = await verifyAiUser(event, config);
  if (auth.user) context.userId = auth.user.id;
  const ownerFunded = context.funding === 'owner';
  const entitlementRequired = config.aiEntitlementMode === 'enforce' && ownerFunded;

  if (auth.invalidToken && (config.requireAuthForAi || entitlementRequired)) {
    return fail(401, 'AUTH_REQUIRED', 'Your sign-in expired. Sign in again to continue with AI.');
  }
  if (auth.unavailable && (config.requireAuthForAi || entitlementRequired)) {
    return fail(503, 'AUTH_UNAVAILABLE', 'Sign-in verification is temporarily unavailable. Local tools still work.');
  }
  if (config.requireAuthForAi && !auth.user) {
    return fail(401, 'AUTH_REQUIRED', 'Sign in to use Gemini AI. Local parsing, tailoring and export remain available without an account.');
  }

  if (auth.user && config.serverDataEnabled) {
    try {
      const entitlement = await getAiEntitlement(config, auth.user.id);
      context.plan = entitlement.plan;
      context.isPro = entitlement.isPro;
    } catch {
      if (entitlementRequired) {
        return fail(503, 'ENTITLEMENT_UNAVAILABLE', 'Pro status could not be verified right now. Local tools still work.');
      }
    }
  }

  if (entitlementRequired) {
    if (!config.serverDataEnabled) {
      return fail(503, 'ENTITLEMENT_UNAVAILABLE', 'AI entitlement checks are not configured yet.');
    }
    if (!auth.user) {
      return fail(401, 'AUTH_REQUIRED', 'Sign in to use Gemini AI. Local tools remain available without an account.');
    }
    if (!context.isPro) {
      try {
        const used = await countFreeAiRequests(config, auth.user.id, config.aiFreeMonthlyRequests);
        if (used >= config.aiFreeMonthlyRequests) {
          return fail(
            402,
            'FREE_AI_LIMIT_REACHED',
            `You have used this month's ${config.aiFreeMonthlyRequests} free AI requests. Upgrade to Pro for unlimited normal use, or keep using local tools.`
          );
        }
      } catch {
        return fail(503, 'ENTITLEMENT_UNAVAILABLE', 'Free AI usage could not be verified right now. Local tools still work.');
      }
    }
  }

  if (ownerFunded && config.aiDailyOwnerBudgetInr > 0) {
    if (!config.serverDataEnabled) {
      return fail(503, 'AI_BUDGET_UNAVAILABLE', 'AI budget checks are not configured yet.');
    }
    try {
      const spentToday = await ownerAiCostTodayInr(config);
      if (spentToday >= config.aiDailyOwnerBudgetInr) {
        return fail(503, 'AI_BUDGET_REACHED', 'Gemini AI is paused for today to control costs. Local tools still work.');
      }
    } catch {
      return fail(503, 'AI_BUDGET_UNAVAILABLE', 'AI budget status could not be verified right now. Local tools still work.');
    }
  }

  return { context, error: null };
}

function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return 'Request body must be a JSON object.';
  if (payload.mode !== undefined && !['tailor', 'jd', 'tailor_full', 'chat'].includes(payload.mode)) return 'Unsupported AI mode.';
  if (payload.text !== undefined && (typeof payload.text !== 'string' || payload.text.length > MAX_TEXT_CHARS)) return 'Resume text is invalid or too large.';
  if (payload.jdText !== undefined && (typeof payload.jdText !== 'string' || payload.jdText.length > MAX_JD_CHARS)) return 'Job description is invalid or too large.';
  if (payload.resume !== undefined && JSON.stringify(payload.resume).length > 150_000) return 'Resume payload is too large.';
  if (payload.bullets !== undefined) {
    if (!Array.isArray(payload.bullets) || payload.bullets.length > 4) return 'Too many bullets.';
    for (const bullet of payload.bullets) {
      const text = typeof bullet === 'string' ? bullet : bullet && bullet.text;
      if (typeof text !== 'string' || text.length > 2_000) return 'Bullet payload is invalid or too large.';
    }
  }
  if (payload.images !== undefined) {
    if (!Array.isArray(payload.images) || payload.images.length > MAX_IMAGES) return 'Too many images.';
    for (const image of payload.images) {
      if (!image || !ALLOWED_IMAGE_MIME_TYPES.has(image.mimeType) || typeof image.data !== 'string') return 'Unsupported image payload.';
      const base64 = image.data.replace(/^data:[^;]+;base64,/, '');
      if (base64.length > MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/=\s]+$/.test(base64)) return 'Image payload is invalid or too large.';
    }
  }
  if (payload.document !== undefined && payload.document !== null) {
    const doc = payload.document;
    if (!doc || doc.mimeType !== 'application/pdf' || typeof doc.data !== 'string') return 'Unsupported document payload.';
    const base64 = doc.data.replace(/^data:[^;]+;base64,/, '');
    if (base64.length > MAX_DOCUMENT_BASE64_CHARS || !/^[A-Za-z0-9+/=\s]+$/.test(base64)) return 'Document payload is invalid or too large.';
  }
  if (payload.layout !== undefined && payload.layout !== null && JSON.stringify(payload.layout).length > MAX_LAYOUT_CHARS) return 'Layout payload is too large.';
  if (payload.mode === 'chat') {
    if (typeof payload.message !== 'string' || !payload.message.trim() || payload.message.length > MAX_CHAT_MESSAGE_CHARS) return 'Chat message is invalid or too large.';
    if (!payload.resume || typeof payload.resume !== 'object' || Array.isArray(payload.resume)) return 'Chat resume payload is invalid.';
    if (JSON.stringify(payload.resume).length > MAX_CHAT_RESUME_CHARS) return 'Chat resume payload is too large.';
    if (payload.history !== undefined) {
      if (!Array.isArray(payload.history) || payload.history.length > MAX_CHAT_HISTORY) return 'Chat history is invalid or too large.';
      for (const turn of payload.history) {
        if (!turn || !['user', 'assistant', 'bot'].includes(turn.role) || typeof turn.content !== 'string' || turn.content.length > MAX_CHAT_MESSAGE_CHARS) return 'Chat history is invalid or too large.';
      }
    }
    if (payload.context !== undefined && payload.context !== null && JSON.stringify(payload.context).length > 2_000) return 'Chat context is too large.';
  }
  if (payload.format !== undefined && (typeof payload.format !== 'string' || payload.format.length > 30)) return 'Invalid source format.';
  if (payload.repairContext !== undefined && payload.repairContext !== null && JSON.stringify(payload.repairContext).length > 80_000) return 'Repair context is too large.';
  return null;
}

function resumeResponseSchema() {
  const string = { type: 'STRING' };
  const stringArray = { type: 'ARRAY', items: string };
  return {
    type: 'OBJECT',
    properties: {
      name: string, targetTitle: string, email: string, phone: string, location: string,
      linkedin: string, github: string, portfolio: string, summary: string,
      skills: { type: 'OBJECT', properties: { 'Technical Skills': stringArray, 'Tools & Platforms': stringArray, 'Domain Expertise': stringArray, 'Core Competencies': stringArray, 'Soft Skills': stringArray, Languages: stringArray } },
      experience: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: string, company: string, location: string, period: string, bullets: stringArray } } },
      projects: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: string, role: string, period: string, link: string, tech: string, techStack: string, description: string, bullets: stringArray } } },
      education: { type: 'ARRAY', items: { type: 'OBJECT', properties: { degree: string, institution: string, location: string, year: string } } },
      certifications: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: string, issuer: string, year: string } } },
      parseMeta: { type: 'OBJECT', properties: { layoutType: string, confidence: { type: 'NUMBER' }, warnings: stringArray, uncertainFields: stringArray } }
    },
    required: ['name', 'skills', 'experience', 'projects', 'education', 'certifications']
  };
}

const SYSTEM_INSTRUCTION = `You are an expert ATS Resume Parsing Engine. Your job is to extract all information from the provided raw resume into a strictly structured, clean JSON object.

Follow these critical extraction rules:
0. STRICT ZERO-TRIMMING & VERBATIM COMPLETENESS: Extract 100% of the resume across ALL pages. NEVER summarize, condense, shorten, paraphrase, or omit ANY bullet point, job role, project, skill, certification, course, achievement, or education entry. Copy every bullet statement verbatim, preserve all full date ranges (e.g. "2018 - 2022", not just "2022"), preserve every listed skill individually, and include every section present in the input.
1. Fix OCR, kerning, and line-wrapping errors (e.g. "Mar 202 3" -> "Mar 2023", "Pharmacolog y" -> "Pharmacology", "completenes s" -> "completeness", "G A G A N A" -> "GAGANA").
2. STRICT GROUNDING: Extract ONLY facts, job titles, employers, metrics, skills, projects, certifications, and education explicitly present in the resume. NEVER invent or infer missing employers, degrees, skills, or numbers.
3. Experience: Extract every job with exact job title, company name, location, and dates (e.g. "Nov 2023 - Present").
4. Bullets: Each bullet must be an individual, complete, clean accomplishment statement. Do NOT combine multiple bullets into one. Do NOT split a single sentence across bullets. Never include repeated job titles inside bullet text.
5. Skills: Group explicitly stated skills into clean Title Case category labels such as "Technical Skills", "Tools & Platforms", "Domain Expertise", "Soft Skills", "Languages", or the exact capitalized category names from the resume (NEVER use raw lowercase JSON keys like "technical", "tools", or "soft"; do NOT invent tech terms for non-tech resumes).
6. Projects: Extract notable personal, academic, or key projects with exact project name, role, period (the project date, e.g. "07/2026" — never put a date in role or name), URL, tech stack, and accomplishment bullets.
7. Education: Extract degrees/certifications/schooling (including Engineering, PUC/12th, High School/10th, CGPA/percentage), institutions, locations, and graduation years. Only populate "location" if it is NOT already included inside "institution" (never duplicate the city/state).
8. Certifications: Extract certification names, issuing bodies, courses, and training summaries without breaking multi-line sentences into fragments.
8b. LAYOUT AWARENESS: Resumes may be 2-column (sidebar + main), Canva/graphic, tables, or scanned. Read each column/section independently. NEVER merge content from one section into another: Skills, Key Skills, Profile, Languages, Contact, Certifications, and Education text must NEVER appear inside an experience or project bullet, and section headings (e.g. "KEY SKILLS", "PROJECTS", "K E Y S K I L L S") must never appear in bullet text. The name is the person's name, never a heading like "CONTACT", "PROFILE", "RESUME" or "CURRICULUM VITAE". If a section has labeled paragraphs (e.g. "LINUX: Configured VMs..."), store the label as a skills category and split the paragraph into its individual comma/sentence-separated items verbatim.
8c. EXPERIENCE GROUPING: Create one experience entry per employer/role, never one entry per line or sentence. If accomplishments are written as paragraphs without bullet markers, split them into faithful bullet strings. Do not leave bullets empty when the source contains accomplishment text.
8d. NAME/TITLE AND SIDEBAR SECTIONS: Name and target title are different fields; never put a job title such as Data Analyst in name. Sidebar Education and Certification sections must be extracted even when extracted-text order interleaves columns. Never include reasoning, alternatives or self-correction text in any field.
8e. MULTIMODAL LAYOUT: Use original PDF/page images and layout coordinates/structure to resolve single-column, two-column, sidebar, table, timeline, icon, skill-bar, header/footer and scanned layouts. Determine reading order visually; do not let extracted-text order override the document layout. Include parseMeta.layoutType, confidence from 0 to 1, warnings and uncertainFields.
8f. NO INVENTED METADATA: Never invent certification issuers, tools, locations, dates or skill categories. If issuer is not written, omit it. Skills must come from the skills section, not summary/projects. Do not duplicate an employer as a second bullet-less experience entry.
8g. MISSING OPTIONAL FIELDS: When an optional field (such as location, github, portfolio, project link, or project role) is not explicitly written in the resume, output "" (empty string). NEVER write placeholders like "Not Specified", "N/A", "None", or invent project roles like "Lead" or "Developer".
9. Output ONLY the raw JSON object matching this exact schema:
{
  "name": "Candidate Full Name",
  "targetTitle": "Current or Target Professional Title",
  "email": "candidate email",
  "phone": "candidate phone",
  "location": "City, State/Country",
  "linkedin": "LinkedIn URL or handle",
  "github": "GitHub URL or handle",
  "portfolio": "Portfolio/Website URL",
  "summary": "Executive / Professional Summary paragraph",
  "skills": {
    "Technical Skills": ["Skill 1", "Skill 2"],
    "Domain Expertise": ["Domain 1", "Domain 2"],
    "Tools & Platforms": ["Tool 1", "Tool 2"],
    "Soft Skills": ["Soft Skill 1"]
  },
  "experience": [
    {
      "title": "Job Title",
      "company": "Company Name",
      "location": "City, Country",
      "period": "Start Date - End Date",
      "bullets": [
        "Accomplishment bullet 1",
        "Accomplishment bullet 2"
      ]
    }
  ],
  "projects": [
    {
      "name": "Project Name",
      "role": "Role / Lead",
      "period": "Project Date / Period",
      "link": "URL",
      "techStack": "Technologies used",
      "description": "Brief description",
      "bullets": [
        "Project bullet 1"
      ]
    }
  ],
  "education": [
    {
      "degree": "Degree and Major",
      "institution": "Institution Name",
      "location": "City, State",
      "year": "Graduation Year"
    }
  ],
  "certifications": [
    {
      "name": "Certification Name",
      "issuer": "Issuing Body",
      "year": "Year"
    }
  ],
  "parseMeta": {
    "layoutType": "single-column|two-column|sidebar|table|timeline|scanned|image|other",
    "confidence": 0.95,
    "warnings": [],
    "uncertainFields": []
  }
}`;

const TAILOR_SYSTEM_INSTRUCTION = `You are a Principal Technical Resume Writer. Rewrite ONLY the provided resume bullet(s) so the specified target JD skills or tools weave naturally and credibly into the candidate's ACTUAL domain and role.

Strict rules:
1. STRICT GROUNDING: Preserve every real employer domain detail, tool context, and EVERY original number, percentage, or currency metric verbatim (e.g. keep 12%, 25K+, Rs/INR/USD exact — NEVER invent metrics or fabricate companies). NEVER transplant the target JD's team, department, or job title (such as "for Product Controllers" or "Analytics Solutions Associate") or unrelated degree majors ("Computer Science") into a past employer bullet.
2. KEYWORD MIRRORING: Where the original bullet evidences the work, rewrite using the JD's exact terminology for that same work (e.g. bullet describes tracking stock movement -> "inventory turnover analysis" only if that is what the bullet actually describes). Surface evidenced skills by naming them as the JD names them. For adjacent experience, frame generically (e.g. Power BI/Tableau work -> "BI dashboarding") and NEVER claim a named tool/platform not present in the original bullet.
3. EXECUTIVE GRAMMAR: Write ONE crisp, cohesive Google XYZ accomplishment sentence (~18-32 words). NEVER glue repetitive comma-tails (like "while sustaining 12% operational impact"), NEVER duplicate words (like "workflows workflows"), and NEVER output leading bullet glyphs.
4. Return ONLY raw JSON: { "tailoredBullets": [ { "expIdx": 0, "bIdx": 0, "text": "..." } ] }`;

const JD_SYSTEM_INSTRUCTION = `You are a senior technical recruiter configuring an ATS screen. From the job description, extract the 8-14 concrete, resume-matchable requirements the ATS should screen candidates for.

INCLUDE: tools, software, platforms, programming languages, frameworks, databases, cloud services, certifications/licenses, named methodologies (Agile, Six Sigma, GMP), regulated or specialist domain knowledge (e.g. GAAP, ICSR processing, pharmacovigilance, financial modeling, data governance), and specific hard skills.
EXCLUDE: job titles, team/department/company/client names (e.g. "Product Controllers", "Consumer and Business Banking"), degree names or majors (e.g. "Computer Science"), years of experience, shift timings, location, salary/benefits, vague nouns (business, transparency, insights, solutions, capabilities, outcomes), verb phrases ("deploy workflows", "communicate status"), and generic soft skills unless the JD contains almost nothing else.

Rules for each term:
- Short canonical form, 1-4 words, written as a recruiter would put it in a Skills section: "SQL" not "Advanced SQL skills"; "Alteryx" not "deploy Alteryx workflows"; "Machine Learning" not "AI/ML concepts".
- Never merge two tools into one term ("Snowflake" and "Databricks" are separate). Never invent tools not named in the JD.
- importance: "must" = required/mandatory qualification or repeated core tool; "high" = core responsibility; "nice" = preferred/bonus.
- category: one of "Programming & Querying", "Data Visualization & BI", "Cloud & Data Platforms", "Tools & Platforms", "Analytics & ML", "Methodologies", "Domain Knowledge", "Certifications", "Soft Skills".
- aliases: 1-4 lowercase variants that should count as a match in a resume (e.g. "Power BI" -> ["power bi", "powerbi"]; "SQL" -> ["sql", "mysql", "postgresql", "t-sql"]). Aliases must be genuine synonyms, never broader or different tools.

Return ONLY raw JSON: {"roleTitle": "...", "keywords": [{"term": "...", "importance": "must|high|nice", "category": "...", "aliases": ["..."]}]}`;

const TAILOR_FULL_SYSTEM_INSTRUCTION = `You are a senior resume writer tailoring a candidate's EXISTING resume to a job description. Truthfulness is the top priority: a recruiter must never catch a fabricated claim.

Input JSON: "resume" (summary, skills grouped by category, experience roles with indexed bullets: expIdx = role index, bIdx = bullet index), "missingKeywords" (JD requirements not currently found in the resume), and "jobDescription".

Step 1 - For EVERY missing keyword decide a status:
- "evidenced": the resume explicitly mentions the exact tool/skill or a direct synonym (e.g. MySQL/PostgreSQL -> "SQL"; built Power BI/Tableau dashboards -> "Data Visualization").
- "adjacent": ONLY for broad conceptual skills or methodologies clearly demonstrated by described work (e.g. automated Excel/SQL reports -> "Reporting Automation"; worked on AWS Redshift -> "Data Warehousing"; validated data accuracy -> "Data Quality" or "Data Governance").
- "unsupported": CRITICAL RULE — ANY named software product, cloud platform, database, programming language, or specific tool NOT explicitly present in the resume MUST be marked "unsupported" (NEVER "adjacent"). Examples: Excel/VBA/SQL experience does NOT justify adding "Alteryx", "Snowflake", "Databricks", "Python", or "Jira"; GitHub/Docker/Linux experience does NOT justify adding "Jira", "Tableau", "Alteryx", or "Snowflake"; Pharmacovigilance experience does NOT justify adding "SQL" or "AWS". NEVER add unsupported keywords anywhere — neither in skillsToAdd, nor bulletEdits, nor summary.

Step 2 - Produce edits ONLY from evidenced/adjacent keywords. Be aggressive within the truth: this is ATS tailoring, so maximise keyword coverage for work the candidate ACTUALLY did.
0. KEYWORD MIRRORING: Rewrite summary and bullets using the JD's exact terminology and phrasing for evidenced work (same work, JD's words — e.g. bullet about analysing stock movement for a JD asking "Inventory Turnover" may say "inventory turnover analysis" ONLY if the bullet truly describes that analysis). Scan experience bullets, projects and certifications for evidenced skills missing from the Skills section and surface them via skillsToAdd. For adjacent experience frame generically (e.g. Power BI/Tableau dashboards -> "BI dashboarding", "data visualisation") without ever claiming the JD's named tool (e.g. never "AWS QuickSight") unless it is explicitly in the resume.
1. skillsToAdd: include every evidenced/adjacent keyword not already in Skills, each with "targetCategory" = the best-fitting EXISTING skills category name copied exactly; only use a new short category name if none fits.
2. bulletEdits: at most 4 total and at most 2 per role, only where the keyword fits the work ACTUALLY described in that bullet. Rewrite as ONE natural, fluent sentence (max ~35 words) starting with a strong past-tense verb (present tense only for a current role if the original uses it). Keep every number, %, currency amount, and proper noun from the original bullet exactly. Do not add new numbers, tools, employers, or outcomes. Never mention the target company, its teams/departments, or the target job title. Never append keyword lists or tails like ", leveraging X, Y and Z" or "while sustaining ...". Never repeat a word twice in a row.
3. summary: rewrite the existing summary in the same voice, 2-4 sentences, max 75 words. Keep years of experience, domain, employers mentioned, and credentials exactly as stated. Mirror the JD's exact terminology for evidenced work and weave in up to 4 evidenced/adjacent keywords naturally. No tacked-on "Skilled in X, Y." sentences, no buzzword lists, no claims of unsupported skills. If the resume has no summary, write one strictly from resume facts.
4. gaps: every unsupported keyword (the candidate can add these manually if they truly have them).

Return ONLY raw JSON: {"decisions": [{"term": "...", "status": "evidenced|adjacent|unsupported", "reason": "short"}], "skillsToAdd": [{"term": "...", "targetCategory": "..."}], "bulletEdits": [{"expIdx": 0, "bIdx": 0, "text": "..."}], "summary": "...", "gaps": ["..."]}`;


const CHAT_SYSTEM_INSTRUCTION = `You are the correction assistant inside ResuCraft, a resume builder. The user is looking at their parsed resume and telling you, in their own words (informal, typos, Hinglish, follow-ups like "add country code +91 man" all count), what differs from their real resume or what to change. Work out what they mean using the resume JSON and recent chat history, then return ONLY raw JSON:
{"reply": "short friendly confirmation or answer", "operations": [...], "question": "optional clarifying question"}

OPERATIONS — you may ONLY use these, never return a whole resume:
- {"op":"set_field","field":"name|targetTitle|location|email|phone|linkedin|github|portfolio|summary","value":"..."}
- {"op":"replace_text","from":"...","to":"..."}
- {"op":"add_skill","skill":"...","category":"optional existing category"}
- {"op":"remove_skill","skill":"..."}
- {"op":"add_certification","name":"..."} / {"op":"remove_certification","match":"..."}
- {"op":"add_education","degree":"...","institution":"...","year":"..."} / {"op":"remove_education","match":"..."}
- {"op":"rename_company","from":"existing company","to":"..."}
- {"op":"set_experience_title","company":"existing company","title":"..."}
- {"op":"set_experience_dates","company":"existing company","period":"Month Year - Month Year|Present"}
- {"op":"add_bullet","targetType":"experience|project","target":"existing company or project","text":"..."}
- {"op":"remove_bullet","target":"company or project","contains":"..."}
- {"op":"rewrite_bullet","company":"existing company","contains":"words from the bullet","text":"rewritten bullet"}
- {"op":"set_project_dates","project":"existing project","period":"07/2026|Month Year - Month Year"}
- {"op":"rename_project","from":"existing project","to":"..."}
- {"op":"add_project","name":"..."} / {"op":"remove_project","match":"..."}
- {"op":"remove_experience","company":"existing company"}
- {"op":"move_experience","company":"existing company","position":"top|bottom|up|down"}
- {"op":"remove_duplicates","scope":"projects|skills|certifications|education|experience (optional)"}
- {"op":"rewrite_summary","text":"..."}

RULES:
1. TRUTHFULNESS: Never invent employers, dates, metrics, degrees, certifications or skills that are not in the user's instruction or the resume. Formatting transforms the user asked for (country code, capitalization, date format, rewording their own bullet without new facts) are fine. Rewriting a bullet/summary must keep every number and proper noun.
2. Targets must match existing resume entries (company/project names as they appear). If the user corrects a name, "from" is the current wrong name in the resume.
3. If the instruction is ambiguous or destructive (deleting a whole job/project when it is unclear which), return operations: [] and one short "question". Do not guess.
4. If the user asks a question about the resume, answer it in "reply" from the JSON, operations: []. Layout questions (e.g. "why project date is down of project title"): project dates render beside the project title, right-aligned; if a project date is stored in role/tech instead of period, fix it with set_project_dates using that exact date, otherwise explain placement in "reply" with operations: [].
5. If the message is unrelated to the resume, politely redirect in "reply", operations: [].
6. Compound instructions: return one operation per change, in order.
7. Keep "reply" to 1-2 short sentences, warm and plain. Confirm what will change. Never mention being an AI model, JSON, or operations.
8. Output ONLY the JSON object. No markdown fences, no commentary.`;

exports.handler = async function (event, context) {
  const headers = corsHeaders(event);
  const aiStartedAt = Date.now();
  let aiContext = null;
  const origin = event.headers ? (event.headers.origin || event.headers.Origin || '') : '';
  if (origin && !isAllowedOrigin(origin)) {
    return {
      statusCode: 403,
      headers,
      body: JSON.stringify({ success: false, error: 'ORIGIN_NOT_ALLOWED', message: 'Origin not allowed.' })
    };
  }

  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  // Only allow POST
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ success: false, error: 'METHOD_NOT_ALLOWED', message: 'Method Not Allowed' })
    };
  }

  if (!checkRateLimit(event)) {
    return {
      statusCode: 429,
      headers: { ...headers, 'Retry-After': '600' },
      body: JSON.stringify({ success: false, error: 'RATE_LIMITED', message: 'Too many AI requests. Please wait and try again.' })
    };
  }

  const rawBody = event.body || '{}';
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return {
      statusCode: 413,
      headers,
      body: JSON.stringify({ success: false, error: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' })
    };
  }

  try {
    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch (parseError) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ success: false, error: 'INVALID_JSON', message: 'Request body must be valid JSON.' })
      };
    }
    const validationError = validatePayload(payload);
    if (validationError) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ success: false, error: 'INVALID_PAYLOAD', message: validationError })
      };
    }
    const suppliedKey = event.headers ? (event.headers['x-gemini-key'] || event.headers['X-Gemini-Key'] || '') : '';
    const apiKey = String(suppliedKey || process.env.GEMINI_API_KEY || '').trim();
    if (apiKey && (apiKey.length > 256 || /\s/.test(apiKey))) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ success: false, error: 'INVALID_API_KEY', message: 'Invalid Gemini API key format.' })
      };
    }

    const authorization = await authorizeAiRequest(event, payload, suppliedKey);
    aiContext = authorization.context;
    aiContext.startedAt = aiStartedAt;
    if (authorization.error) {
      await recordAiUsage(aiContext, 'blocked', {}, authorization.error.code);
      return {
        statusCode: authorization.error.status,
        headers,
        body: JSON.stringify({
          success: false,
          error: authorization.error.code,
          message: authorization.error.message
        })
      };
    }

    if (!apiKey || apiKey.trim() === '') {
      await recordAiUsage(aiContext, 'blocked', {}, 'NO_API_KEY');
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({
          success: false,
          error: 'NO_API_KEY',
          message: 'Gemini API key is not configured. Please set GEMINI_API_KEY in your Netlify Site Configuration (Environment variables), or enter your free Google AI Studio key in the ResuCraft settings.'
        })
      };
    }

    const isTailorMode = payload.mode === 'tailor' && Array.isArray(payload.bullets) && payload.bullets.length > 0;
    const isJdMode = payload.mode === 'jd' && typeof payload.jdText === 'string' && payload.jdText.trim().length >= 40;
    const isTailorFullMode = payload.mode === 'tailor_full' && payload.resume && typeof payload.resume === 'object' && typeof payload.jdText === 'string';
    const isChatMode = payload.mode === 'chat' && typeof payload.message === 'string' && payload.message.trim().length > 0 && payload.resume && typeof payload.resume === 'object';
    const isAuxMode = isTailorMode || isJdMode || isTailorFullMode || isChatMode;
    const { text, images } = payload;
    if (!isAuxMode && !text && (!images || images.length === 0) && !payload.document) {
      await recordAiUsage(aiContext, 'blocked', {}, 'EMPTY_INPUT');
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          error: 'EMPTY_INPUT',
          message: 'No resume text or images were provided for extraction.'
        })
      };
    }

    // Build Gemini multimodal parts (extraction mode or semantic bullet tailoring mode)
    const parts = isChatMode
      ? [
        { text: CHAT_SYSTEM_INSTRUCTION },
        {
          text: JSON.stringify({
            resume: payload.resume,
            history: (Array.isArray(payload.history) ? payload.history : []).slice(-8),
            context: payload.context || null,
            instruction: String(payload.message).slice(0, MAX_CHAT_MESSAGE_CHARS)
          })
        }
      ]
      : isJdMode
      ? [
        { text: JD_SYSTEM_INSTRUCTION },
        { text: `JOB DESCRIPTION:\n\n${String(payload.jdText).slice(0, 12000)}` }
      ]
      : isTailorFullMode
        ? [
          { text: TAILOR_FULL_SYSTEM_INSTRUCTION },
          {
            text: JSON.stringify({
              resume: payload.resume,
              missingKeywords: Array.isArray(payload.missingKeywords) ? payload.missingKeywords.slice(0, 15) : [],
              jobDescription: String(payload.jdText || '').slice(0, 9000)
            })
          }
        ]
        : isTailorMode
          ? [
            { text: TAILOR_SYSTEM_INSTRUCTION },
            {
              text: JSON.stringify({
                targetKeywords: Array.isArray(payload.keywords) ? payload.keywords.slice(0, 6) : [],
                jobDescriptionContext: String(payload.jdText || '').slice(0, 1400),
                bullets: payload.bullets.slice(0, 4)
              })
            }
          ]
          : [
            { text: SYSTEM_INSTRUCTION }
          ];

    if (!isAuxMode) {
      parts.push({ text: `SOURCE FORMAT: ${payload.format || 'unknown'}\nINGESTION WARNINGS: ${JSON.stringify(payload.warnings || [])}` });
      if (payload.layout) parts.push({ text: `LAYOUT EVIDENCE (coordinates/structure; use for reading order, never copy metadata into resume fields):\n${JSON.stringify(payload.layout).slice(0, 60000)}` });
      if (payload.repairContext) parts.push({ text: `REPAIR PASS: Previous parse quality issues: ${JSON.stringify(payload.repairContext.issues || [])}. Re-read all source evidence and return a complete corrected resume. Previous parse:\n${JSON.stringify(payload.repairContext.previous || {}).slice(0, 60000)}` });
    }
    if (!isAuxMode && text) {
      parts.push({ text: `RAW RESUME CONTENT TO EXTRACT:\n\n${text}` });
    }
    if (!isAuxMode && payload.document && payload.document.data) {
      parts.push({ inlineData: { mimeType: 'application/pdf', data: payload.document.data.replace(/^data:[^;]+;base64,/, '') } });
    }

    if (!isAuxMode && Array.isArray(images) && images.length > 0) {
      for (const img of images) {
        if (img.data && img.mimeType) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.data.replace(/^data:[^;]+;base64,/, '')
            }
          });
        }
      }
    }

    // Same Flash models, quality-optimised: thinking HIGH (Gemini 3.x thinkingLevel;
    // Gemini 2.5 thinkingBudget 8192). Correctness over 3-second responses.
    const candidateEndpoints = [
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent', thinkingMode: 'high' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent', thinkingMode: 'high' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', thinkingMode: 'high' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', thinkingMode: 'budget8192' }
    ];

    let response = null;
    let lastErrMsg = '';
    let usedModel = 'gemini-3.5-flash';
    const attempts = [];
    const triedUrls = new Set();
    const startedAt = Date.now();
    const TOTAL_BUDGET_MS = 110000;
    const perModelTimeoutMs = isAuxMode ? 35000 : 50000;

    const postToGemini = async (url, thinkingMode) => {
      const geminiUrl = url;
      const genConfig = {
        temperature: isAuxMode ? 0.2 : 0.1,
        maxOutputTokens: isAuxMode ? 16384 : 32768,
        responseMimeType: 'application/json',
        ...(isAuxMode ? {} : { responseSchema: resumeResponseSchema() })
      };
      if (thinkingMode === 'high') {
        genConfig.thinkingConfig = { thinkingLevel: 'HIGH' };
      } else if (thinkingMode === 'budget8192') {
        genConfig.thinkingConfig = { thinkingBudget: 8192 };
      }
      const fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: genConfig
        })
      };
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
        fetchOpts.signal = AbortSignal.timeout(Math.max(4000, Math.min(perModelTimeoutMs, remaining)));
      }
      return fetch(geminiUrl, fetchOpts);
    };

    const tryEndpoint = async (endpointObj) => {
      const t0 = Date.now();
      const modelName = (endpointObj.url.match(/models\/([^:]+)/) || [])[1] || endpointObj.url;
      if (aiContext) aiContext.model = modelName;
      triedUrls.add(endpointObj.url);
      const mode = endpointObj.thinkingMode || 'none';
      let res = await postToGemini(endpointObj.url, mode);
      if (res.ok) {
        attempts.push({ model: modelName, status: res.status, ms: Date.now() - t0 });
        return { ok: true, res };
      }
      let errText = await res.text();
      if (res.status === 400 && mode !== 'none' && /thinking/i.test(errText)) {
        res = await postToGemini(endpointObj.url, 'none');
        if (res.ok) {
          attempts.push({ model: modelName, status: res.status, ms: Date.now() - t0 });
          return { ok: true, res };
        }
        errText = await res.text();
      }
      let errMsg = `HTTP ${res.status}`;
      try {
        const parsedErr = JSON.parse(errText);
        if (parsedErr.error && parsedErr.error.message) {
          errMsg = parsedErr.error.message;
        }
      } catch (e) { }
      attempts.push({ model: modelName, status: res.status, ms: Date.now() - t0, err: errMsg.slice(0, 140) });
      return { ok: false, status: res.status, errMsg };
    };

    for (const endpointObj of candidateEndpoints) {
      if (Date.now() - startedAt > TOTAL_BUDGET_MS - 4000) break;
      const t0 = Date.now();
      const modelName = (endpointObj.url.match(/models\/([^:]+)/) || [])[1] || endpointObj.url;
      try {
        const result = await tryEndpoint(endpointObj);
        if (result.ok) {
          response = result.res;
          usedModel = modelName;
          break;
        }

        lastErrMsg = result.errMsg;

        // Only invalid/unauthorized API keys should short-circuit immediately; 429/503/404 fall through to next model bucket
        if (result.status === 401 || result.status === 403) {
          await recordAiUsage(aiContext, 'error', {}, 'GEMINI_API_ERROR');
          return {
            statusCode: result.status,
            headers,
            body: JSON.stringify({
              success: false,
              error: 'GEMINI_API_ERROR',
              message: result.errMsg,
              attempts
            })
          };
        }
      } catch (networkErr) {
        lastErrMsg = networkErr.message;
        attempts.push({ model: modelName, status: 'ERR', ms: Date.now() - t0, err: String(networkErr.message || networkErr).slice(0, 140) });
      }
    }

    // Dynamic ListModels fallback ONLY if all hardcoded candidate models failed (skipping already-tried URLs)
    if (!response && Date.now() - startedAt < TOTAL_BUDGET_MS - 6000) {
      try {
        const listRes = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
          headers: { 'x-goog-api-key': apiKey },
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(6000) : undefined
        });
        if (listRes.ok) {
          const listData = await listRes.json();
          const scoreModel = (m) => {
            const name = (m.name || '').toLowerCase();
            const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/);
            const ver = verMatch ? parseFloat(verMatch[1]) : 1.0;
            return ver * 100 + (name.includes('flash') ? 50 : 0) + (name.includes('lite') ? 5 : 0) - (/(exp|preview)/.test(name) ? 10 : 0);
          };
          const dynModels = (listData.models || [])
            .filter(m => {
              const name = (m.name || '').toLowerCase();
              const methods = m.supportedGenerationMethods || [];
              return methods.includes('generateContent') &&
                name.includes('gemini') &&
                !/-(tts|image|audio|robotics|computer-use|live)/.test(name) &&
                !name.includes('embedding') &&
                !name.includes('aqa');
            })
            .sort((a, b) => scoreModel(b) - scoreModel(a))
            .map(m => {
              const name = (m.name || '').toLowerCase();
              const thinkingMode = /gemini-3/.test(name) ? 'high' : (name.includes('2.5') ? 'budget8192' : 'none');
              return { url: `https://generativelanguage.googleapis.com/v1beta/${m.name}:generateContent`, thinkingMode };
            })
            .filter(obj => !triedUrls.has(obj.url))
            .slice(0, 4);
          for (const dynObj of dynModels) {
            if (Date.now() - startedAt > TOTAL_BUDGET_MS - 4000) break;
            const t0 = Date.now();
            const modelName = (dynObj.url.match(/models\/([^:]+)/) || [])[1] || dynObj.url;
            try {
              const result = await tryEndpoint(dynObj);
              if (result.ok) {
                response = result.res;
                usedModel = modelName;
                break;
              }
              if (result.errMsg) lastErrMsg = result.errMsg;
            } catch (dynErr) {
              lastErrMsg = dynErr.message;
              attempts.push({ model: modelName, status: 'ERR', ms: Date.now() - t0, err: String(dynErr.message || dynErr).slice(0, 140) });
            }
          }
        }
      } catch (e) { }
    }

    if (!response || !response.ok) {
      await recordAiUsage(aiContext, 'error', {}, 'GEMINI_API_ERROR');
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({
          success: false,
          error: 'GEMINI_API_ERROR',
          message: lastErrMsg || 'Failed to reach any supported Gemini model.',
          attempts
        })
      };
    }

    const geminiData = await response.json();
    const usageMetadata = geminiData.usageMetadata || {};
    if (aiContext) aiContext.model = usedModel;
    const candidate = geminiData.candidates && geminiData.candidates[0];
    const outputText = candidate && candidate.content && candidate.content.parts && candidate.content.parts[0] && candidate.content.parts[0].text;

    if (!outputText) {
      await recordAiUsage(aiContext, 'error', usageMetadata, 'NO_RESPONSE');
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({
          success: false,
          error: 'NO_RESPONSE',
          message: 'Gemini completed without returning extracted text.'
        })
      };
    }

    if (candidate && candidate.finishReason === 'MAX_TOKENS') {
      await recordAiUsage(aiContext, 'error', usageMetadata, 'MAX_TOKENS');
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({
          success: false,
          error: 'MAX_TOKENS',
          message: 'AI output reached token limit before finishing resume JSON.'
        })
      };
    }

    let parsedResume;
    try {
      parsedResume = JSON.parse(outputText);
    } catch (parseErr) {
      try {
        const cleanedJson = outputText.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
        parsedResume = JSON.parse(cleanedJson);
      } catch (e2) {
        await recordAiUsage(aiContext, 'error', usageMetadata, 'JSON_PARSE_ERROR');
        return {
          statusCode: 500,
          headers,
          body: JSON.stringify({
            success: false,
            error: 'JSON_PARSE_ERROR',
            message: 'Failed to parse Gemini output as structured JSON.'
          })
        };
      }
    }

    await recordAiUsage(aiContext, 'success', usageMetadata);

    // Return successfully extracted structured resume
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        model: usedModel,
        attempts,
        data: parsedResume
      })
    };

  } catch (error) {
    if (aiContext) await recordAiUsage(aiContext, 'error', {}, 'INTERNAL_ERROR');
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        success: false,
        error: 'INTERNAL_ERROR',
        message: error.message || 'Internal server error processing resume.'
      })
    };
  }
};

exports._security = {
  isAllowedOrigin,
  validatePayload,
  resetRateLimit: () => rateLimitBuckets.clear(),
  productionAiConfig,
  aiTaskForPayload,
  estimateGeminiCostInr,
  aiSubscriptionEntitlement,
  CHAT_SYSTEM_INSTRUCTION,
  TAILOR_SYSTEM_INSTRUCTION,
  TAILOR_FULL_SYSTEM_INSTRUCTION
};
