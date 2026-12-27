import {
  getProductionConfig,
  jsonResponse,
  publicConfig,
  supabaseRest
} from './_lib/production.mjs';

export async function GET() {
  const config = getProductionConfig();
  const checks = {
    app: 'ok',
    accounts: config.accountsEnabled ? 'configured' : 'disabled',
    cloudSync: config.cloudSyncEnabled ? 'configured' : 'disabled',
    payments: config.paymentsEnabled ? `configured_${config.razorpayMode}` : 'disabled',
    telemetry: config.telemetryEnabled ? 'configured' : 'disabled',
    database: 'not_checked'
  };

  if (config.serverDataEnabled) {
    try {
      await supabaseRest(config, 'profiles?select=id&limit=1', {
        service: true,
        timeoutMs: 4000
      });
      checks.database = 'ok';
    } catch {
      checks.database = 'error';
    }
  } else {
    checks.database = 'disabled';
  }

  const degraded = checks.database === 'error';
  return jsonResponse({
    success: !degraded,
    status: degraded ? 'degraded' : 'ok',
    release: publicConfig(config).release,
    checks
  }, degraded ? 503 : 200);
}
