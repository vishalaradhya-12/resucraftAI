import {
  assertAllowedOrigin,
  checkRateLimit,
  errorResponse,
  getProductionConfig,
  insertServiceRow,
  jsonResponse,
  readJson,
  sanitizeClientError,
  sanitizeProductEvent,
  scrubText,
  verifySupabaseUser
} from './_lib/production.mjs';

export async function POST(request) {
  const config = getProductionConfig();
  const originError = assertAllowedOrigin(request, config);
  if (originError) return originError;
  if (!config.telemetryEnabled) {
    return jsonResponse({ success: true, stored: false, reason: 'telemetry_disabled' }, 202);
  }
  if (!checkRateLimit(request, 'telemetry', 120)) {
    return errorResponse(429, 'RATE_LIMITED', 'Too many telemetry events.');
  }

  let payload;
  try {
    payload = await readJson(request, 32768);
  } catch (err) {
    return errorResponse(err.status || 400, err.code || 'INVALID_JSON', err.message);
  }

  const anonymousId = /^[A-Za-z0-9_-]{8,80}$/.test(String(payload.anonymous_id || ''))
    ? String(payload.anonymous_id)
    : null;
  const user = await verifySupabaseUser(request, config).catch(() => null);
  const base = { user_id: user ? user.id : null, anonymous_id: anonymousId };

  try {
    if (payload.kind === 'error') {
      const row = sanitizeClientError(payload);
      if (!row) return errorResponse(400, 'INVALID_ERROR', 'Invalid client error.');
      row.user_agent = scrubText(request.headers.get('user-agent') || '', 300) || null;
      await insertServiceRow(config, 'client_errors', { ...base, ...row });
    } else {
      const row = sanitizeProductEvent(payload);
      if (!row) return errorResponse(400, 'INVALID_EVENT', 'Unknown or invalid product event.');
      await insertServiceRow(config, 'product_events', { ...base, ...row });
    }
  } catch {
    return jsonResponse({ success: true, stored: false, reason: 'telemetry_unavailable' }, 202);
  }

  return jsonResponse({ success: true, stored: true }, 202);
}
