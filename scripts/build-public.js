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
  'js/chat-corrections.js'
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

console.log(`Built clean public/ directory with ${productionFiles.length} production assets.`);
