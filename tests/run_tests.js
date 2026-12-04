/**
 * ResuCraft Automated Regression & Quality Test Suite
 * Run: npm test
 */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { execSync } = require('child_process');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('\n=== ResuCraft Automated Quality Suite ===\n');

// 1. JS Syntax Checks
test('All JS & serverless files pass Node syntax check', () => {
  const files = [
    'js/app.js', 'js/engine.js', 'js/resume-parser.js',
    'js/templates.js', 'js/sample-data.js', 'api/parse-resume.js'
  ];
  for (const f of files) {
    execSync(`node -c ${f}`, { stdio: 'pipe' });
  }
});

// 2. CSS Brace Balance
test('css/styles.css and css/resume-templates.css have balanced braces', () => {
  for (const f of ['css/styles.css', 'css/resume-templates.css']) {
    const css = fs.readFileSync(f, 'utf8');
    const opens = (css.match(/\{/g) || []).length;
    const closes = (css.match(/\}/g) || []).length;
    assert.strictEqual(opens, closes, `${f} has ${opens} '{' vs ${closes} '}'`);
  }
});

// 3. HTML Duplicate ID Check
test('index.html has zero duplicate element IDs', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
  const counts = {};
  for (const id of ids) counts[id] = (counts[id] || 0) + 1;
  const dups = Object.entries(counts).filter(([, c]) => c > 1);
  assert.deepStrictEqual(dups, [], `Duplicate IDs found: ${JSON.stringify(dups)}`);
});

// Load Parser, Engine, Templates into sandboxed VM
const ctx = { window: {}, console, Date, Math, Array, Object, String, RegExp, Set, Map, JSON };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/resume-parser.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/templates.js', 'utf8'), ctx);

const parser = ctx.window.resumeParser;
const engine = ctx.window.resumeEngine;
const templates = ctx.window.resumeTemplates;

// 4. Non-Tech Pharmacy Persona (Vivek Aradhya)
test('Pharmacy resume parses title/company accurately and never leaks tech/Titan/Amazon', () => {
  const vivekText = `Vivek ARADHYA
+91 7204046036 | aradhyavivek1998@gmail.com | linkedin.com/in/vivek-aradhya
Professional Summary
Pharmacovigilance professional with 3+ years of experience in ICSR case processing, Oracle Argus Safety, adverse event reporting, MedDRA coding, case triage, PSUR support, and regulatory compliance.
Work Experience
Relicare tech services pvt ltd (Adcock Ingram pvt ltd)
Pharmacovigilance Officer | Mar 2023 - Present
• Monitored company AE mailbox, ensuring timely triage, acknowledgment, and escalation of adverse event reports.
• Book-in and complete ICSR case processing in Oracle Argus across post-marketing and clinical trial sources.`;

  const parsed = parser.parseText(vivekText);
  assert.strictEqual(parsed.name, 'Vivek ARADHYA');
  assert.strictEqual(parsed.targetTitle, 'Pharmacovigilance Officer');
  assert.ok(parsed.experience.length >= 1);
  assert.strictEqual(parsed.experience[0].title, 'Pharmacovigilance Officer');
  assert.ok(parsed.experience[0].company.includes('Relicare'), 'Company should be Relicare');

  const pvJd = 'Seeking a Pharmacovigilance Officer experienced in Oracle Argus Safety, ICSR Case Processing, MedDRA Coding, PSUR Support, and Regulatory Compliance.';
  const ats = engine.evaluateATS(parsed, pvJd);
  assert.ok(ats.overallScore >= 60, `Expected Pharmacy ATS score >= 60, got ${ats.overallScore}`);

  // Tailor and verify zero fabricated employers/degrees/tech
  engine.autoTailorResume(parsed, ats.missingKeywords, pvJd);
  const fullJson = JSON.stringify(parsed);
  assert.ok(!/Titan|Amazon|M\.Tech|PL-300|25K\+ SKUs|Last Mile/i.test(fullJson), 'Must not inject sample-resume employers/metrics');
});

// 5. Finance Persona
test('Finance resume evaluates accurately on Finance JD without tech-only 0% score', () => {
  const finText = `Aarav Mehta
aarav.mehta@finance.com | +91 9876543210
Summary
Chartered Accountant with 4+ years in Financial Modeling, GAAP Compliance, and Corporate Auditing.
Experience
Senior Financial Analyst
Deloitte | Jan 2021 - Present
• Led quarterly Financial Modeling and variance analysis across $45M portfolio.`;

  const parsed = parser.parseText(finText);
  const finJd = 'Hiring Senior Financial Analyst with strong Financial Modeling, GAAP Compliance, Corporate Auditing, and Variance Analysis.';
  const ats = engine.evaluateATS(parsed, finJd);
  assert.ok(ats.overallScore >= 60, `Expected Finance ATS score >= 60, got ${ats.overallScore}`);
});

// 6. All 5 Templates Render Cleanly
test('All 5 resume templates render without undefined or NaN', () => {
  const sample = {
    name: 'Test Candidate',
    targetTitle: 'Operations Lead',
    email: 'test@example.com',
    phone: '+1 555-0100',
    location: 'Austin, TX',
    summary: 'Experienced operations leader.',
    skills: { 'Core Skills': ['Operations', 'Compliance'] },
    experience: [{ title: 'Operations Lead', company: 'Acme Corp', period: '2022 - Present', location: 'Austin, TX', bullets: ['Improved throughput by 20%.'] }],
    projects: [], education: [{ degree: 'B.S. Management', school: 'UT Austin', year: '2020' }], certifications: []
  };
  for (const tpl of ['classic-ats', 'tech', 'executive', 'minimal', 'nordic']) {
    templates.setTemplate(tpl);
    const out = templates.render(sample, []);
    assert.ok(out && out.length > 200, `${tpl} rendered empty`);
    assert.ok(!/\bundefined\b|\bNaN\b/.test(out), `${tpl} contains undefined or NaN`);
  }
});

// 7. Vercel API Adapter Check
test('Vercel /api/parse-resume adapter exports valid handler', () => {
  const fn = require('../api/parse-resume.js');
  assert.strictEqual(typeof fn, 'function');
});

console.log(`\n${passed} tests completed.\n`);
