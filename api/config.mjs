import { getProductionConfig, jsonResponse, publicConfig } from './_lib/production.mjs';

export async function GET() {
  return jsonResponse({ success: true, config: publicConfig(getProductionConfig()) });
}
