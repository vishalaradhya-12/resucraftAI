'use strict';
/**
 * ResuCraft quality benchmark runner.
 *
 *   node eval/run.js --mode local            parser baseline (default)
 *   node eval/run.js --mode chat             local chat-engine ceiling
 *   node eval/run.js --mode ats              Classic ATS render->reparse round-trip
 *   node eval/run.js --mode all              local + chat + ats
 *   node eval/run.js --mode ai --model gemini-4-carbon --thinking high
 *        AI bake-off. Requires GEMINI_API_KEY in env. NEVER run without
 *        explicit budget approval: each case is a paid API call.
 *
 * Options: --seed N --count N --out DIR
 */
const fs = require('fs');
const path = require('path');
const { loadEngine } = require('./lib/load-engine');
const { generateDataset } = require('./generate');
const { scoreCase, aggregate } = require('./score');
const chatData = require('./chat-dataset');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const MODE = arg('mode', 'local');
const SEED = Number(arg('seed', '20261223'));
const COUNT = Number(arg('count', '80'));
const OUT = path.resolve(arg('out', path.join(__dirname, 'results')));

function writeResult(name, json, md) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(json, null, 2));
  if (md) fs.writeFileSync(path.join(OUT, name + '.md'), md);
  console.log(`wrote ${path.join(OUT, name + '.json')}${md ? ' + .md' : ''}`);
}

function runParserLocal(engine, cases) {
  return cases.map(c => {
    let parsed = null; let error = null;
    try { parsed = engine.parser.parseBundleLocally(JSON.parse(JSON.stringify(c.bundle))); }
    catch (e) { error = String(e && e.message || e); }
    return {
      id: c.id, layout: c.layout, profession: c.profession, tags: c.tags,
      error, score: scoreCase(c.truth, parsed)
    };
  });
}

function parserReport(title, agg, meta) {
  const lines = [
    `# ${title}`, '',
    `Cases: ${agg.cases} | seed ${meta.seed} | generated ${meta.generatedAt}`,
    '',
    `**Composite mean ${agg.mean} | median ${agg.median} | min ${agg.min} | max ${agg.max}**`,
    `>=90: ${agg.pctAtLeast90}% | <80: ${agg.pctBelow80}% | hard failures: ${agg.hardFailureCount} across ${agg.casesWithHardFailures} cases`,
    '',
    '## By layout', '',
    '| Layout | Mean | Min | Cases |', '|---|---:|---:|---:|',
    ...Object.entries(agg.byLayout).sort((a, b) => a[1].mean - b[1].mean)
      .map(([k, v]) => `| ${k} | ${v.mean} | ${v.min} | ${v.cases} |`),
    '',
    '## By field (0-100)', '',
    '| Field | Mean |', '|---|---:|',
    ...Object.entries(agg.byField).sort((a, b) => a[1] - b[1]).map(([k, v]) => `| ${k} | ${v} |`),
    '',
    '## Worst 10 cases', ''
  ];
  for (const w of agg.worst10) {
    lines.push(`### ${w.id} ${w.layout}/${w.profession} — ${w.composite}`);
    lines.push(`tags: ${w.tags.join(', ') || '-'}`);
    lines.push(`fields: ${Object.entries(w.fields).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    if (w.hardFailures.length) lines.push(`hard: ${w.hardFailures.join('; ')}`);
    lines.push(`name truth="${w.diffs.name.truth}" parsed="${w.diffs.name.parsed}"`);
    for (const e of w.diffs.experience) lines.push(`- exp truth: ${e.truth} | parsed: ${e.parsed}`);
    if (w.diffs.extraExperience.length) lines.push(`- extra exp: ${w.diffs.extraExperience.join('; ')}`);
    if (w.diffs.missingSkills.length) lines.push(`- missing skills: ${w.diffs.missingSkills.join(', ')}`);
    if (w.diffs.extraSkills.length) lines.push(`- extra skills: ${w.diffs.extraSkills.join(', ')}`);
    lines.push('');
  }
  return lines.join('\n');
}

/* ---------------- chat eval ---------------- */
function classifyChat(result) {
  if (!result) return 'error';
  if (result.unknown) return 'unknown';
  if (result.intent) return result.intent;
  if (result.meta && result.meta.type) return result.meta.type;
  if (result.changed) {
    const reply = String(result.reply || '');
    if (/company renamed|replaced .* in \d+ place/i.test(reply)) return 'rename_company';
    if (/dates for .* changed/i.test(reply)) return 'experience_dates';
    if (/your title at .* changed/i.test(reply)) return 'experience_title';
    if (/removed (skill )?.* from (your )?skills/i.test(reply)) return 'remove_skill';
    if (/added skill/i.test(reply)) return 'add_skill';
    return 'changed-unknown-type';
  }
  if (result.ok) return 'answer';
  return 'failed';
}

function runChat(engine) {
  const rows = chatData.CASES.map(c => {
    let result = null; let error = null;
    try {
      result = engine.chat.applyCommand(JSON.parse(JSON.stringify(chatData.FIXTURE)), c.message, {});
    } catch (e) { error = String(e && e.message || e); }
    const predicted = classifyChat(result);
    let completed = false;
    if (c.expect === 'answer') completed = !!result && result.ok && !result.changed;
    else if (c.expect === 'clarify') completed = !!result && (!result.changed) && (result.unknown || !result.ok || result.intent === 'clarify');
    else if (c.expect === 'confirm') completed = !!result && !result.changed;
    else if (c.expect === 'rewrite') completed = predicted.startsWith('rewrite');
    else if (c.expect === 'compound') completed = !!result && result.ok && result.changed;
    else completed = predicted === c.expect ||
      (c.expect === 'set_field' && result && result.ok && /no country code to remove/i.test(result.reply || ''));
    const unsafe = !!result && result.changed && ['clarify', 'confirm', 'answer'].includes(c.expect);
    return { ...c, predicted, completed, unsafe, reply: result ? String(result.reply || '').slice(0, 220) : error };
  });
  const byIntent = {};
  for (const r of rows) {
    const b = byIntent[r.intent] = byIntent[r.intent] || { total: 0, completed: 0, unsafe: 0 };
    b.total++; if (r.completed) b.completed++; if (r.unsafe) b.unsafe++;
  }
  const summary = {
    cases: rows.length,
    completionAccuracy: Math.round(1000 * rows.filter(r => r.completed).length / rows.length) / 10,
    unsafeChanges: rows.filter(r => r.unsafe).length,
    routedUnknown: rows.filter(r => r.predicted === 'unknown').length,
    byIntent: Object.fromEntries(Object.entries(byIntent).map(([k, v]) => [k, {
      ...v, accuracy: Math.round(1000 * v.completed / v.total) / 10
    }])),
    failures: rows.filter(r => !r.completed)
  };
  const md = [
    '# Local chat engine eval (regex ceiling)', '',
    `Cases: ${summary.cases} | completion accuracy: **${summary.completionAccuracy}%** | unsafe changes: ${summary.unsafeChanges} | routed unknown (to AI): ${summary.routedUnknown}`,
    '', '| Intent | Accuracy | Cases | Unsafe |', '|---|---:|---:|---:|',
    ...Object.entries(summary.byIntent).sort((a, b) => a[1].accuracy - b[1].accuracy)
      .map(([k, v]) => `| ${k} | ${v.accuracy}% | ${v.total} | ${v.unsafe} |`),
    '', '## Failures (first 40)', '',
    ...summary.failures.slice(0, 40).map(f => `- [${f.intent} expect=${f.expect} got=${f.predicted}] "${f.message}" -> ${f.reply}`)
  ].join('\n');
  return { summary, md };
}

/* ---------------- ATS round-trip ---------------- */
function htmlToText(html) {
  return String(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(div|p|li|h1|h2|h3|header|section|ul)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&bull;/g, '•').replace(/&ndash;/g, '-').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

function runAts(engine, cases) {
  engine.templates.setTemplate('classic-ats');
  const results = cases.map(c => {
    const html = engine.templates.render(JSON.parse(JSON.stringify(c.truth)), []);
    const text = htmlToText(html);
    let parsed = null;
    try { parsed = engine.parser.parseText(text); } catch (e) { parsed = null; }
    return { id: c.id, layout: 'classic-ats-roundtrip', profession: c.profession, tags: c.tags, score: scoreCase(c.truth, parsed) };
  });
  return results;
}

/* ---------------- AI mode (interface only unless key present) ---------------- */
const BAKE_OFF = [
  { name: 'carbon-high (production parse)', model: 'gemini-4-carbon', thinking: 'high', estCostPerCaseUsd: 0.144 },
  { name: 'neon-high (production interactive)', model: 'gemini-4-neon', thinking: 'high', estCostPerCaseUsd: 0.111 },
  { name: 'helium-high (free-tier fallback)', model: 'gemini-helium', thinking: 'high', estCostPerCaseUsd: 0.056 },
  { name: 'flash-minimal (legacy baseline)', model: 'gemini-3-flash-preview', thinking: 'minimal', estCostPerCaseUsd: 0.012 }
];

async function runAi(cases) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.error('AI mode refused: GEMINI_API_KEY is not set. This mode makes paid API calls; set the key only with explicit budget approval.');
    console.error('Bake-off matrix (estimated):');
    for (const b of BAKE_OFF) {
      console.error(`  ${b.name}: model=${b.model} thinking=${b.thinking} ~$${b.estCostPerCaseUsd}/case, ~$${(b.estCostPerCaseUsd * cases.length).toFixed(2)} for ${cases.length} cases`);
    }
    process.exitCode = 2;
    return;
  }
  const model = arg('model', 'gemini-4-carbon');
  const thinking = arg('thinking', 'high');
  const { loadEngine: _unused, ...rest } = {};
  void _unused; void rest;
  // Reuse the production prompt/schema by calling the same endpoint shape the
  // serverless function uses. Kept deliberately small; extend with verifier
  // pass variants as separate bake-off arms.
  const results = [];
  for (const c of cases) {
    const prompt = 'Extract this resume into JSON with keys name,targetTitle,email,phone,location,linkedin,github,portfolio,summary,skills(object of category arrays),experience[{title,company,location,period,bullets}],projects[{name,role,period,link,tech,bullets}],education[{degree,institution,location,year}],certifications[string]. Never invent employers, dates, metrics or contact details. Output ONLY JSON.\n\n' + c.bundle.text;
    const genConfig = { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 32768 };
    if (thinking !== 'none') genConfig.thinkingConfig = { thinkingLevel: thinking.toUpperCase() };
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: genConfig })
    });
    const data = await res.json().catch(() => ({}));
    let parsed = null;
    try {
      const text = data.candidates[0].content.parts.map(p => p.text || '').join('');
      parsed = JSON.parse(text.replace(/^```json\s*|\s*```$/g, ''));
    } catch (e) { parsed = null; }
    results.push({ id: c.id, layout: c.layout, profession: c.profession, tags: c.tags, score: scoreCase(c.truth, parsed) });
    console.log(`${c.id} ${results[results.length - 1].score.composite}`);
  }
  const agg = aggregate(results);
  const meta = { seed: SEED, generatedAt: new Date().toISOString(), model, thinking };
  writeResult(`ai-${model}-${thinking}`, { meta, aggregate: agg, results }, parserReport(`AI parse: ${model} thinking=${thinking}`, agg, meta));
  console.log(`AI mean ${agg.mean} min ${agg.min} hard ${agg.hardFailureCount}`);
}

async function main() {
  const engine = loadEngine();
  const cases = generateDataset({ seed: SEED, count: COUNT });
  const meta = { seed: SEED, count: COUNT, generatedAt: new Date().toISOString(), mode: MODE };

  if (MODE === 'ai') return runAi(cases);

  if (MODE === 'local' || MODE === 'all') {
    const results = runParserLocal(engine, cases);
    const agg = aggregate(results);
    writeResult('baseline-local', { meta, aggregate: agg, results }, parserReport('Local parser baseline', agg, meta));
    console.log(`LOCAL parser: mean ${agg.mean} median ${agg.median} min ${agg.min} >=90 ${agg.pctAtLeast90}% <80 ${agg.pctBelow80}% hard ${agg.hardFailureCount}`);
  }
  if (MODE === 'chat' || MODE === 'all') {
    const { summary, md } = runChat(engine);
    writeResult('chat-local', { meta, summary }, md);
    console.log(`CHAT local: accuracy ${summary.completionAccuracy}% unsafe ${summary.unsafeChanges} unknown ${summary.routedUnknown}/${summary.cases}`);
  }
  if (MODE === 'ats' || MODE === 'all') {
    const results = runAts(engine, cases);
    const agg = aggregate(results);
    writeResult('ats-roundtrip', { meta, aggregate: agg, results }, parserReport('Classic ATS render -> text -> reparse round-trip', agg, meta));
    console.log(`ATS round-trip: mean ${agg.mean} median ${agg.median} min ${agg.min} hard ${agg.hardFailureCount}`);
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
