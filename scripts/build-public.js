const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
const productionFiles = [
  'index.html',
  'robots.txt',
  'sitemap.xml',
  'og-preview.png',
  'css/styles.css',
  'css/resume-templates.css',
  'js/app.js',
  'js/engine.js',
  'js/parser-v3.js',
  'js/resume-parser.js',
  'js/sample-data.js',
  'js/templates.js',
  'js/chat-corrections.js',
  'js/production-shell.js'
];

fs.rmSync(publicDir, { recursive: true, force: true });
for (const relativePath of productionFiles) {
  const source = path.join(root, relativePath);
  if (!fs.existsSync(source)) {
    throw new Error(`Missing production asset: ${relativePath}`);
  }
  const destination = path.join(publicDir, relativePath);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

// The browser build must never contain server credentials. Publishable
// Supabase keys are supplied at runtime by /api/config, not baked into assets.
const forbiddenSecretPatterns = [
  /SUPABASE_SECRET_KEY/,
  /SUPABASE_SERVICE_ROLE_KEY/,
  /RAZORPAY_KEY_SECRET/,
  /RAZORPAY_WEBHOOK_SECRET/,
  /\bsb_secret_[A-Za-z0-9_-]+/,
  /\brzp_(?:live|test)_[A-Za-z0-9_-]+/,
  /\bAIza[0-9A-Za-z_-]{20,}/
];
for (const relativePath of productionFiles) {
  if (!/\.(?:html|js|css|txt|xml)$/.test(relativePath)) continue;
  const text = fs.readFileSync(path.join(publicDir, relativePath), 'utf8');
  for (const pattern of forbiddenSecretPatterns) {
    if (pattern.test(text)) {
      throw new Error(`Forbidden secret pattern ${pattern} found in public/${relativePath}`);
    }
  }
}
const builtIndex = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
if (!builtIndex.includes('js/production-shell.js')) {
  throw new Error('Production shell script is missing from public/index.html');
}

console.log(`Built clean public/ directory with ${productionFiles.length} production assets.`);
