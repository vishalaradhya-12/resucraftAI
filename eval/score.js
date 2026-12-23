'use strict';
/**
 * Field-level scorer: parsed resume vs ground truth.
 * Composite weights follow the 12-case benchmark pack:
 * identity/contact 15, experience structure 25, bullets 20, skills 15,
 * education+certifications 10, projects 10, summary/title 5.
 */

const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = s => new Set(norm(s).split(' ').filter(w => w.length >= 2));
const digits = s => String(s || '').replace(/\D/g, '');

function tokenF1(a, b) {
  const A = tokens(a); const B = tokens(b);
  if (!A.size && !B.size) return 1;
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const t of A) if (B.has(t)) hit++;
  const p = hit / A.size; const r = hit / B.size;
  return p + r === 0 ? 0 : (2 * p * r) / (p + r);
}

function setF1(truthItems, parsedItems) {
  const T = new Set(truthItems.map(norm).filter(Boolean));
  const P = new Set(parsedItems.map(norm).filter(Boolean));
  if (!T.size && !P.size) return { f1: 1, precision: 1, recall: 1, missing: [], extra: [] };
  let hit = 0;
  for (const t of T) if (P.has(t)) hit++;
  const precision = P.size ? hit / P.size : 0;
  const recall = T.size ? hit / T.size : 0;
  return {
    f1: precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
    precision, recall,
    missing: [...T].filter(t => !P.has(t)),
    extra: [...P].filter(p => !T.has(p))
  };
}

function flattenSkills(skills) {
  if (!skills) return [];
  if (Array.isArray(skills)) return skills.map(s => (typeof s === 'string' ? s : s && s.name) || '');
  return Object.values(skills).flat().map(s => (typeof s === 'string' ? s : s && s.name) || '');
}

function periodScore(truthPeriod, parsedPeriod) {
  const t = norm(truthPeriod); const p = norm(parsedPeriod);
  if (!t && !p) return 1;
  if (!t || !p) return 0;
  const years = s => (s.match(/\d{4}/g) || []);
  const ty = years(t); const py = years(p);
  const yearHit = ty.filter(y => py.includes(y)).length;
  const yearScore = ty.length ? yearHit / ty.length : 0;
  const presentT = /present|current/.test(t); const presentP = /present|current/.test(p);
  return Math.min(1, yearScore * 0.8 + (presentT === presentP ? 0.2 : 0));
}

function matchEntries(truthList, parsedList, keyFn) {
  const used = new Set();
  const pairs = [];
  for (const t of truthList) {
    let best = -1; let bestScore = 0;
    parsedList.forEach((p, i) => {
      if (used.has(i)) return;
      const s = keyFn(t, p);
      if (s > bestScore) { bestScore = s; best = i; }
    });
    if (best >= 0 && bestScore >= 0.34) { used.add(best); pairs.push({ truth: t, parsed: parsedList[best], match: bestScore }); }
    else pairs.push({ truth: t, parsed: null, match: 0 });
  }
  const extras = parsedList.filter((_, i) => !used.has(i));
  return { pairs, extras };
}

function numbersIn(text) {
  return (String(text || '').match(/\d+(?:\.\d+)?%?/g) || []).map(n => n.replace(/%$/, ''));
}

function scoreCase(truth, parsed) {
  const p = parsed || {};
  const hard = [];
  const fields = {};

  /* identity / contact (15) */
  const nameScore = tokenF1(truth.name, p.name);
  if (nameScore < 0.99) hard.push(`name wrong: "${p.name || ''}" vs "${truth.name}"`);
  const emailOk = norm(p.email) === norm(truth.email);
  if (p.email && !emailOk) hard.push(`email altered/invented: "${p.email}"`);
  const phoneOk = digits(p.phone).endsWith(digits(truth.phone).slice(-10)) && digits(truth.phone).length >= 10;
  if (p.phone && !phoneOk) hard.push(`phone altered/invented: "${p.phone}"`);
  const locScore = tokenF1(truth.location, p.location);
  const linkScore = (field) => {
    if (!truth[field]) return p[field] ? 0.5 : 1;
    return norm(p[field]).includes(norm(truth[field]).split(' ').pop()) || tokenF1(truth[field], p[field]) > 0.6 ? 1 : 0;
  };
  fields.identity = (nameScore * 4 + (emailOk ? 3 : 0) + (phoneOk ? 3 : 0) + locScore * 2 + linkScore('linkedin') * 1.5 + linkScore('github') * 1.5) / 15;

  /* experience structure (25) + bullets (20) */
  const truthExp = truth.experience || [];
  const parsedExp = Array.isArray(p.experience) ? p.experience : [];
  const expMatch = matchEntries(truthExp, parsedExp, (t, e) =>
    Math.max(tokenF1(t.company, e.company), tokenF1(`${t.title} ${t.company}`, `${e.title || ''} ${e.company || ''}`)));
  let structure = 0; let bulletScore = 0;
  const truthBullets = truthExp.flatMap(e => e.bullets || []);
  const parsedBullets = parsedExp.flatMap(e => e.bullets || []);
  if (!truthExp.length && !parsedExp.length) { structure = 1; bulletScore = 1; }
  else if (!truthExp.length) { structure = 0; bulletScore = 0; hard.push('invented experience section'); }
  else {
    let per = 0;
    for (const { truth: t, parsed: e } of expMatch.pairs) {
      if (!e) { hard.push(`role dropped: ${t.title} at ${t.company}`); continue; }
      per += (tokenF1(t.title, e.title) + tokenF1(t.company, e.company) + periodScore(t.period, e.period)) / 3;
    }
    structure = per / truthExp.length;
    if (parsedExp.length > truthExp.length) structure *= truthExp.length / parsedExp.length;
    if (truthExp.length > 1 && parsedExp.length === 1) hard.push('roles merged into one entry');
    // bullet attachment: score bullets within matched roles, plus global recall
    let attached = 0; let total = 0;
    for (const { truth: t, parsed: e } of expMatch.pairs) {
      const tb = t.bullets || [];
      total += tb.length;
      if (!e) continue;
      for (const b of tb) {
        const best = Math.max(0, ...(e.bullets || []).map(pb => tokenF1(b, pb)));
        attached += best;
      }
    }
    bulletScore = total ? attached / total : 1;
    if (parsedBullets.length > truthBullets.length * 1.5) bulletScore *= 0.85;
  }
  for (const extra of expMatch.extras) {
    if (extra.company && !truthExp.some(t => tokenF1(t.company, extra.company) > 0.5)) {
      hard.push(`invented employer: "${extra.company}"`);
    }
  }
  fields.experience = structure;
  fields.bullets = bulletScore;
  // invented metrics: numbers in parsed bullets absent from truth text
  const truthNumbers = new Set(numbersIn(JSON.stringify(truth)));
  const inventedMetrics = [...new Set(numbersIn(parsedBullets.join(' ')))].filter(n => !truthNumbers.has(n) && Number(n) >= 2);
  if (inventedMetrics.length) hard.push(`invented metric(s): ${inventedMetrics.slice(0, 4).join(', ')}`);

  /* skills (15) */
  const skillRes = setF1(flattenSkills(truth.skills), flattenSkills(p.skills));
  fields.skills = skillRes.f1;

  /* education + certifications (10) */
  const eduMatch = matchEntries(truth.education || [], Array.isArray(p.education) ? p.education : [],
    (t, e) => Math.max(tokenF1(t.degree, e.degree), tokenF1(t.institution, e.institution || e.school)));
  let eduScore = 1;
  if ((truth.education || []).length) {
    eduScore = eduMatch.pairs.reduce((sum, { truth: t, parsed: e }) => sum + (e
      ? (tokenF1(t.degree, e.degree) + tokenF1(t.institution, e.institution || e.school) + periodScore(t.year, e.year)) / 3
      : 0), 0) / truth.education.length;
    if (eduMatch.pairs.some(x => !x.parsed)) hard.push('education dropped');
  }
  const certText = c => (typeof c === 'string' ? c : `${c.name || ''} ${c.issuer || ''}`);
  const certRes = setF1((truth.certifications || []).map(certText), (Array.isArray(p.certifications) ? p.certifications : []).map(certText));
  if ((truth.certifications || []).length && !(p.certifications || []).length) hard.push('certifications section dropped');
  fields.educationCerts = (eduScore + certRes.f1) / 2;

  /* projects (10) */
  const projMatch = matchEntries(truth.projects || [], Array.isArray(p.projects) ? p.projects : [],
    (t, e) => tokenF1(t.name, e.name));
  let projScore = 1;
  if ((truth.projects || []).length) {
    projScore = projMatch.pairs.reduce((sum, { truth: t, parsed: e }) => sum + (e
      ? (tokenF1(t.name, e.name) * 2 + tokenF1(t.role, e.role) + tokenF1(t.tech, e.tech) + periodScore(t.period, e.period)) / 5
      : 0), 0) / truth.projects.length;
    if (projMatch.pairs.some(x => !x.parsed)) hard.push('project dropped');
  } else if ((p.projects || []).length) projScore = 0.4;
  fields.projects = projScore;

  /* summary + title (5) */
  fields.summaryTitle = (tokenF1(truth.summary, p.summary) + tokenF1(truth.targetTitle, p.targetTitle)) / 2;
  if (truth.summary && !p.summary) hard.push('summary dropped');
  if ((truth.skills && flattenSkills(truth.skills).length) && !flattenSkills(p.skills).length) hard.push('skills section dropped');

  const composite = Math.round(100 * (
    fields.identity * 0.15 + fields.experience * 0.25 + fields.bullets * 0.20 +
    fields.skills * 0.15 + fields.educationCerts * 0.10 + fields.projects * 0.10 +
    fields.summaryTitle * 0.05
  ) * 10) / 10;

  return {
    composite,
    fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, Math.round(v * 1000) / 10])),
    hardFailures: [...new Set(hard)],
    diffs: {
      name: { truth: truth.name, parsed: p.name || '' },
      missingSkills: skillRes.missing, extraSkills: skillRes.extra,
      missingCerts: certRes.missing, extraCerts: certRes.extra,
      experience: expMatch.pairs.map(({ truth: t, parsed: e }) => ({
        truth: `${t.title} @ ${t.company} (${t.period})`,
        parsed: e ? `${e.title || ''} @ ${e.company || ''} (${e.period || ''})` : '(dropped)'
      })),
      extraExperience: expMatch.extras.map(e => `${e.title || ''} @ ${e.company || ''}`),
      projects: projMatch.pairs.map(({ truth: t, parsed: e }) => ({
        truth: `${t.name} (${t.period})`,
        parsed: e ? `${e.name || ''} (${e.period || ''}) role="${e.role || ''}"` : '(dropped)'
      }))
    }
  };
}

function aggregate(results) {
  const scores = results.map(r => r.score.composite).sort((a, b) => a - b);
  const mean = scores.reduce((a, b) => a + b, 0) / (scores.length || 1);
  const median = scores.length ? scores[Math.floor(scores.length / 2)] : 0;
  const byLayout = {};
  const fieldTotals = {};
  let hardCount = 0;
  for (const r of results) {
    (byLayout[r.layout] = byLayout[r.layout] || []).push(r.score.composite);
    hardCount += r.score.hardFailures.length;
    for (const [k, v] of Object.entries(r.score.fields)) {
      (fieldTotals[k] = fieldTotals[k] || []).push(v);
    }
  }
  const avg = arr => Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;
  return {
    cases: results.length,
    mean: Math.round(mean * 10) / 10,
    median,
    min: scores[0] || 0,
    max: scores[scores.length - 1] || 0,
    pctAtLeast90: Math.round(1000 * scores.filter(s => s >= 90).length / (scores.length || 1)) / 10,
    pctBelow80: Math.round(1000 * scores.filter(s => s < 80).length / (scores.length || 1)) / 10,
    hardFailureCount: hardCount,
    casesWithHardFailures: results.filter(r => r.score.hardFailures.length).length,
    byLayout: Object.fromEntries(Object.entries(byLayout).map(([k, v]) => [k, { mean: avg(v), min: Math.min(...v), cases: v.length }])),
    byField: Object.fromEntries(Object.entries(fieldTotals).map(([k, v]) => [k, avg(v)])),
    worst10: [...results].sort((a, b) => a.score.composite - b.score.composite).slice(0, 10)
      .map(r => ({ id: r.id, layout: r.layout, profession: r.profession, tags: r.tags, composite: r.score.composite, fields: r.score.fields, hardFailures: r.score.hardFailures, diffs: r.score.diffs }))
  };
}

module.exports = { scoreCase, aggregate, tokenF1, setF1, flattenSkills, norm };
