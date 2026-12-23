/*
 * ResuCraft correction chatbot — local deterministic command engine.
 * Pure logic, no DOM, no network: applyCommand(resumeData, message)
 *   -> { ok, reply, changed, data, intent? }
 * Input is never mutated; on failure/unknown/ambiguity the original
 * data is returned unchanged so the caller can safely keep it.
 */
(function (global) {
  'use strict';

  const clone = v => JSON.parse(JSON.stringify(v == null ? {} : v));
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanValue = (s, keepPeriod) => {
    let v = String(s == null ? '' : s).trim();
    v = v.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    if (!keepPeriod) v = v.replace(/\.+$/, '').trim();
    return v;
  };
  const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const EXAMPLES = [
    'my location is Bengaluru, India',
    'set my title to Senior Executive – Analytics',
    'add education M.Tech in Big Data Analytics from VIT, 2023',
    'remove RapidMiner from skills',
    'change company Altair to Altair Engineering',
    'Titan dates are November 2025 to Present',
    'add bullet to Amazon: Automated SQL validation checks, improving accuracy by 25%.',
    'rename project Engine to GenAI Retail Analytics Engine',
    'move Amazon to top',
    'remove duplicates',
    'undo'
  ];

  const helpReply = () =>
    'Tell me what differs from your real resume and I will fix it here — no re-upload needed. Examples:\n• ' +
    EXAMPLES.join('\n• ');

  function fail(data, reply) { return { ok: false, reply, changed: false, data }; }
  function done(data, reply) { return { ok: true, reply, changed: true, data }; }
  function info(data, reply, intent) { return { ok: true, reply, changed: false, data, intent }; }

  // Best-tier matching: exact > prefix > substring (all on normalized text).
  function matchEntries(list, query, getText) {
    const q = norm(query);
    if (!q || !Array.isArray(list)) return [];
    const scored = [];
    list.forEach((item, idx) => {
      const t = norm(getText(item));
      if (!t) return;
      let tier = 0;
      if (t === q) tier = 3;
      else if (t.startsWith(q) || q.startsWith(t)) tier = 2;
      else if (t.includes(q)) tier = 1;
      if (tier) scored.push({ item, idx, tier });
    });
    if (!scored.length) return [];
    const best = Math.max(...scored.map(s => s.tier));
    return scored.filter(s => s.tier === best);
  }

  function ambiguous(data, kind, query, matches, getText) {
    const labels = matches.map(m => getText(m));
    if (labels.every(l => norm(l) === norm(labels[0]))) {
      return fail(data, `I found ${matches.length} identical ${kind} named "${labels[0]}". Say "remove duplicates" and I will merge them into one, then try again.`);
    }
    const names = labels.map(l => `"${l}"`).join(', ');
    return fail(data, `I found ${matches.length} ${kind} matching "${query}": ${names}. Which one do you mean? Please use the full name.`);
  }

  const certText = c => (typeof c === 'string' ? c : [c && c.name, c && c.issuer, c && c.year].filter(Boolean).join(' — '));
  const eduText = e => [e && e.degree, e && e.institution, e && e.year].filter(Boolean).join(', ');

  function ensureArrays(data) {
    if (!Array.isArray(data.experience)) data.experience = [];
    if (!Array.isArray(data.projects)) data.projects = [];
    if (!Array.isArray(data.education)) data.education = [];
    if (!Array.isArray(data.certifications)) data.certifications = [];
    if (!data.skills || typeof data.skills !== 'object') data.skills = {};
    data.experience.forEach(e => { if (!Array.isArray(e.bullets)) e.bullets = []; });
    data.projects.forEach(p => { if (!Array.isArray(p.bullets)) p.bullets = []; });
    return data;
  }

  /* ---------- scalar fields ---------- */
  // Label-first synonyms, same idea as the parser: people say "number",
  // "contact", "mail id", "designation" — all of those must land in the
  // right field instead of being treated as text to search for.
  const FIELD_ALIASES = [
    ['targetTitle', 'title', /^(target title|job title|role title|headline|designation|position|title|role)$/i],
    ['name', 'name', /^(full name|candidate name|applicant name|name)$/i],
    ['location', 'location', /^(current location|present address|location|city|place|address|hometown)$/i],
    ['email', 'email', /^(e-?mail( id| address)?|mail( id| address)?|gmail( id)?)$/i],
    ['phone', 'phone', /^(phone( number| no\.?)?|mobile( number| no\.?)?|contact( number| no\.?)?|telephone( number)?|cell( number)?|whatsapp( number)?|number|phone|mobile|contact|telephone|cell|whatsapp|ph\.? no\.?|mob\.? no\.?)$/i],
    ['linkedin', 'LinkedIn', /^(linked ?in( profile| url| id| link)?)$/i],
    ['github', 'GitHub', /^(git ?hub( profile| url| id| link)?)$/i],
    ['portfolio', 'portfolio', /^(portfolio( website| url| link)?|personal website|website|site)$/i],
    ['summary', 'summary', /^(professional summary|profile summary|summary|objective|about me|about|profile)$/i]
  ];
  const FIELD_LABEL = '(full name|candidate name|applicant name|name|target title|job title|role title|headline|designation|position|title|role|current location|present address|location|city|place|address|hometown|e-?mail(?: id| address)?|mail(?: id| address)?|gmail(?: id)?|phone number|mobile number|contact number|telephone number|cell number|whatsapp number|phone no\\.?|mobile no\\.?|contact no\\.?|ph\\.? no\\.?|mob\\.? no\\.?|number|phone|mobile|contact|telephone|cell|whatsapp|linked ?in(?: profile| url| id| link)?|git ?hub(?: profile| url| id| link)?|portfolio(?: website| url| link)?|personal website|website|site|professional summary|profile summary|summary|objective|about me|about|profile)';
  function fieldFor(label) {
    const l = cleanValue(label).toLowerCase();
    for (const [prop, display, re] of FIELD_ALIASES) if (re.test(l)) return { prop, display };
    return null;
  }
  function setField(orig, data, field, rawValue) {
    const value = cleanValue(rawValue, field.prop === 'summary');
    if (!value) return fail(orig, `What should your ${field.display} be? Example: "my ${field.display} is ..."`);
    const old = data[field.prop] || '';
    if (norm(old) === norm(value)) return info(orig, `Your ${field.display} is already "${old}". Nothing changed.`);
    data[field.prop] = value;
    return done(data, old
      ? `Done — ${field.display} changed from "${old}" to "${value}".`
      : `Done — ${field.display} set to "${value}" (it was blank).`);
  }

  /* ---------- replace text anywhere ---------- */
  function replaceEverywhere(orig, data, oldText, newText) {
    const from = cleanValue(oldText), to = cleanValue(newText);
    if (!from || !to) return fail(orig, 'Tell me both sides, e.g. "replace RapidMiner with Python".');
    if (norm(from) === norm(to)) return info(orig, `"${from}" and "${to}" are the same. Nothing changed.`);
    const re = new RegExp(escapeRe(from), 'gi');
    let count = 0;
    const sub = v => {
      if (typeof v !== 'string') return v;
      const hits = v.match(re);
      if (!hits) return v;
      count += hits.length;
      return v.replace(re, to);
    };
    ['name', 'targetTitle', 'location', 'email', 'phone', 'linkedin', 'github', 'portfolio', 'summary']
      .forEach(k => { data[k] = sub(data[k]); });
    if (Array.isArray(data.skills)) data.skills = data.skills.map(sub);
    else Object.keys(data.skills).forEach(cat => {
      const list = (data.skills[cat] || []).map(sub);
      const newCat = sub(cat);
      if (newCat !== cat) delete data.skills[cat];
      data.skills[newCat] = list;
    });
    data.experience.forEach(e => {
      ['title', 'company', 'location', 'period'].forEach(k => { e[k] = sub(e[k]); });
      e.bullets = e.bullets.map(sub);
    });
    data.projects.forEach(p => {
      ['name', 'role', 'tech', 'link'].forEach(k => { p[k] = sub(p[k]); });
      p.bullets = p.bullets.map(sub);
    });
    data.education.forEach(e => ['degree', 'institution', 'location', 'year', 'details'].forEach(k => { e[k] = sub(e[k]); }));
    data.certifications = data.certifications.map(c => {
      if (typeof c === 'string') return sub(c);
      const out = { ...c };
      ['name', 'issuer', 'year'].forEach(k => { out[k] = sub(out[k]); });
      return out;
    });
    if (!count) return fail(orig, `I could not find "${from}" anywhere in the resume, so nothing changed. Check the spelling, or try "help".`);
    return done(data, `Done — replaced "${from}" with "${to}" in ${count} place${count === 1 ? '' : 's'}.`);
  }

  /* ---------- skills ---------- */
  function skillLocations(data) {
    const out = [];
    if (Array.isArray(data.skills)) {
      data.skills.forEach((s, idx) => out.push({ skill: s, cat: null, idx }));
    } else {
      Object.entries(data.skills).forEach(([cat, list]) =>
        (Array.isArray(list) ? list : []).forEach((s, idx) => out.push({ skill: s, cat, idx })));
    }
    return out;
  }
  function pickSkillCategory(data, skill) {
    const cats = Object.keys(data.skills);
    if (!cats.length) return 'Skills';
    const s = norm(skill);
    const hints = [
      [/^(python|sql|java|javascript|typescript|r|scala|go|rust|c\+\+|dax|vba|pandas|numpy|excel macros?)$/, /programming|querying|languages/i],
      [/^(kubernetes|docker|aws|azure|gcp|terraform|jenkins|airflow|spark|kafka|redshift|s3|etl|data modeling|mysql|postgres|mongodb|snowflake)$/, /infrastructure|engineering|cloud/i],
      [/^(power bi|tableau|quicksight|looker|excel|advanced excel|google sheets)$/, /visual|tools|reporting/i],
      [/^(machine learning|deep learning|nlp|xgboost|scikit|tensorflow|pytorch|statistics|predictive)/, /analytics|ml|machine/i]
    ];
    for (const [skillRe, catRe] of hints) {
      if (skillRe.test(s)) {
        const hit = cats.find(c => catRe.test(c));
        if (hit) return hit;
      }
    }
    return cats.find(c => /additional|other/i.test(c)) || 'Additional Skills';
  }
  function addSkill(orig, data, rawSkill, rawCategory) {
    const skill = cleanValue(rawSkill);
    if (!skill) return fail(orig, 'Which skill should I add? Example: "add skill Kubernetes".');
    const existing = skillLocations(data).find(l => norm(l.skill) === norm(skill));
    if (existing) return info(orig, `"${existing.skill}" is already in your skills${existing.cat ? ` under ${existing.cat}` : ''}. Nothing changed.`);
    if (Array.isArray(data.skills)) {
      data.skills.push(skill);
      return done(data, `Done — added skill "${skill}".`);
    }
    let cat = rawCategory ? cleanValue(rawCategory) : pickSkillCategory(data, skill);
    const existingCat = Object.keys(data.skills).find(c => norm(c) === norm(cat));
    if (existingCat) cat = existingCat;
    if (!Array.isArray(data.skills[cat])) data.skills[cat] = [];
    data.skills[cat].push(skill);
    return done(data, `Done — added skill "${skill}" under ${cat}.`);
  }
  function removeSkill(orig, data, rawSkill) {
    const skill = cleanValue(rawSkill);
    const hits = skillLocations(data).filter(l => norm(l.skill).includes(norm(skill)) && norm(skill));
    const exact = hits.filter(l => norm(l.skill) === norm(skill));
    const targets = exact.length ? exact : hits;
    if (!targets.length) return fail(orig, `I could not find "${skill}" in your skills, so nothing changed.`);
    const removedNames = [...new Set(targets.map(t => t.skill))];
    if (Array.isArray(data.skills)) {
      const drop = new Set(targets.map(t => t.idx));
      data.skills = data.skills.filter((_, i) => !drop.has(i));
    } else {
      targets.forEach(t => { data.skills[t.cat][t.idx] = null; });
      Object.keys(data.skills).forEach(cat => {
        data.skills[cat] = data.skills[cat].filter(Boolean);
        if (!data.skills[cat].length) delete data.skills[cat];
      });
    }
    return done(data, `Done — removed skill${removedNames.length > 1 ? 's' : ''} ${removedNames.map(n => `"${n}"`).join(', ')} from skills.`);
  }

  /* ---------- certifications / education / projects ---------- */
  function addCert(orig, data, raw) {
    const cert = cleanValue(raw);
    if (!cert) return fail(orig, 'Which certification should I add? Example: "add certification AWS Cloud Practitioner".');
    const existing = data.certifications.find(c => norm(certText(c)) === norm(cert));
    if (existing) return info(orig, `"${certText(existing)}" is already in your certifications. Nothing changed.`);
    data.certifications.push(cert);
    return done(data, `Done — added certification "${cert}".`);
  }
  function removeCert(orig, data, raw) {
    const query = cleanValue(raw);
    const matches = matchEntries(data.certifications, query, certText);
    if (!matches.length) return fail(orig, `I could not find a certification matching "${query}", so nothing changed.`);
    if (matches.length > 1) return ambiguous(orig, 'certifications', query, matches, m => certText(m.item));
    const removed = certText(matches[0].item);
    data.certifications.splice(matches[0].idx, 1);
    return done(data, `Done — removed certification "${removed}".`);
  }
  function parseEducation(raw) {
    let text = cleanValue(raw);
    let year = '';
    const yearMatch = text.match(/,?\s*((?:19|20)\d{2}(?:\s*[-–]\s*(?:(?:19|20)\d{2}|present))?)\s*$/i);
    if (yearMatch) { year = yearMatch[1].replace(/\s*[-–]\s*/, ' - '); text = text.slice(0, yearMatch.index).replace(/,\s*$/, '').trim(); }
    let degree = text, institution = '';
    const split = text.match(/^(.+?)\s+(?:from|at)\s+(.+)$/i);
    if (split) { degree = split[1].trim(); institution = split[2].trim(); }
    return { degree, institution, year };
  }
  function addEducation(orig, data, raw) {
    const { degree, institution, year } = parseEducation(raw);
    if (!degree) return fail(orig, 'Tell me the degree, e.g. "add education M.Tech in Big Data Analytics from VIT, 2023".');
    const existing = data.education.find(e => norm(e.degree) === norm(degree) && norm(e.institution) === norm(institution));
    if (existing) return info(orig, `"${eduText(existing)}" is already in your education. Nothing changed.`);
    const entry = { id: `edu-${Date.now()}`, degree, institution, location: '', year, details: '' };
    data.education.push(entry);
    return done(data, `Done — added education "${eduText(entry)}".`);
  }
  function removeEducation(orig, data, raw) {
    const query = cleanValue(raw);
    const matches = matchEntries(data.education, query, eduText);
    if (!matches.length) return fail(orig, `I could not find an education entry matching "${query}", so nothing changed.`);
    if (matches.length > 1) return ambiguous(orig, 'education entries', query, matches, m => eduText(m.item));
    const removed = eduText(matches[0].item);
    data.education.splice(matches[0].idx, 1);
    return done(data, `Done — removed education "${removed}".`);
  }
  function addProject(orig, data, raw) {
    const name = cleanValue(raw);
    if (!name) return fail(orig, 'What is the project name? Example: "add project Sales Forecasting Dashboard".');
    const existing = data.projects.find(p => norm(p.name) === norm(name));
    if (existing) return info(orig, `Project "${existing.name}" already exists. Nothing changed.`);
    data.projects.push({ id: `proj-${Date.now()}`, name, role: '', tech: '', link: '', bullets: [] });
    return done(data, `Done — added project "${name}". You can add details with "add bullet to ${name}: ...".`);
  }
  function removeProject(orig, data, raw) {
    const query = cleanValue(raw);
    const matches = matchEntries(data.projects, query, p => p.name);
    if (!matches.length) return fail(orig, `I could not find a project matching "${query}", so nothing changed.`);
    if (matches.length > 1) return ambiguous(orig, 'projects', query, matches, m => m.item.name);
    const removed = matches[0].item.name;
    data.projects.splice(matches[0].idx, 1);
    return done(data, `Done — removed project "${removed}".`);
  }

  /* ---------- experience / project targeting ---------- */
  function findExperience(orig, data, query) {
    const matches = matchEntries(data.experience, cleanValue(query), e => e.company);
    const byTitle = matches.length ? [] : matchEntries(data.experience, cleanValue(query), e => e.title);
    const all = matches.length ? matches : byTitle;
    if (!all.length) return { error: fail(orig, `I could not find a company matching "${cleanValue(query)}" in your experience, so nothing changed.`) };
    if (all.length > 1) return { error: ambiguous(orig, 'companies', cleanValue(query), all, m => m.item.company || m.item.title) };
    return { entry: all[0].item, idx: all[0].idx };
  }
  function findProject(orig, data, query) {
    const matches = matchEntries(data.projects, cleanValue(query), p => p.name);
    if (!matches.length) return { error: fail(orig, `I could not find a project matching "${cleanValue(query)}", so nothing changed.`) };
    if (matches.length > 1) return { error: ambiguous(orig, 'projects', cleanValue(query), matches, m => m.item.name) };
    return { entry: matches[0].item, idx: matches[0].idx };
  }

  /* ---------- duplicates ---------- */
  function dedupeList(list, keyFn, onDup) {
    const seen = new Map(); const kept = []; let removed = 0;
    (list || []).forEach(item => {
      const key = keyFn(item);
      if (key && seen.has(key)) { removed++; if (onDup) onDup(seen.get(key), item); return; }
      if (key) seen.set(key, item);
      kept.push(item);
    });
    return { kept, removed };
  }
  function removeDuplicates(orig, data, scope) {
    const parts = [];
    const want = s => !scope || scope === s;
    if (want('projects')) {
      const r = dedupeList(data.projects, p => norm(p.name), (keep, dup) => {
        ['role', 'tech', 'link'].forEach(k => { if (!keep[k] && dup[k]) keep[k] = dup[k]; });
        (dup.bullets || []).forEach(b => { if (!keep.bullets.some(x => norm(x) === norm(b))) keep.bullets.push(b); });
      });
      data.projects = r.kept;
      if (r.removed) parts.push(`${r.removed} duplicate project${r.removed === 1 ? '' : 's'} (bullets merged into the kept copy)`);
    }
    if (want('skills')) {
      let removed = 0;
      if (Array.isArray(data.skills)) {
        const r = dedupeList(data.skills, s => norm(s)); data.skills = r.kept; removed = r.removed;
      } else {
        const seen = new Set();
        Object.keys(data.skills).forEach(cat => {
          data.skills[cat] = (data.skills[cat] || []).filter(s => {
            const k = norm(s); if (!k || seen.has(k)) { removed++; return false; } seen.add(k); return true;
          });
          if (!data.skills[cat].length) delete data.skills[cat];
        });
      }
      if (removed) parts.push(`${removed} duplicate skill${removed === 1 ? '' : 's'}`);
    }
    if (want('certifications')) {
      const r = dedupeList(data.certifications, c => norm(certText(c)));
      data.certifications = r.kept;
      if (r.removed) parts.push(`${r.removed} duplicate certification${r.removed === 1 ? '' : 's'}`);
    }
    if (want('education')) {
      const r = dedupeList(data.education, e => `${norm(e.degree)}|${norm(e.institution)}`);
      data.education = r.kept;
      if (r.removed) parts.push(`${r.removed} duplicate education entr${r.removed === 1 ? 'y' : 'ies'}`);
    }
    if (want('experience')) {
      const r = dedupeList(data.experience, e => `${norm(e.title)}|${norm(e.company)}|${norm(e.period)}`);
      data.experience = r.kept;
      if (r.removed) parts.push(`${r.removed} duplicate experience entr${r.removed === 1 ? 'y' : 'ies'}`);
    }
    if (!scope) {
      let bulletRemoved = 0;
      [...data.experience, ...data.projects].forEach(entry => {
        const r = dedupeList(entry.bullets, b => norm(b));
        entry.bullets = r.kept; bulletRemoved += r.removed;
      });
      if (bulletRemoved) parts.push(`${bulletRemoved} duplicate bullet${bulletRemoved === 1 ? '' : 's'}`);
    }
    if (!parts.length) return info(orig, `I checked${scope ? ` your ${scope}` : ''} and found no duplicates. Nothing changed.`);
    return done(data, `Done — removed ${parts.join(', ')}.`);
  }

  /* ---------- main dispatch ---------- */
  function applyCommand(resumeData, message) {
    const orig = resumeData || {};
    let msg = String(message == null ? '' : message).trim();
    if (!msg) return fail(orig, 'Tell me what to fix, or type "help" for examples.');
    msg = msg.replace(/^(please|can you|could you|hey|hi)[,\s]+/i, '').replace(/,?\s*please\.?$/i, '').trim();
    const lower = msg.toLowerCase().replace(/\.+$/, '');
    const data = ensureArrays(clone(orig));
    let m;

    if (/^(help|what can you do|commands|examples|options)\??$/.test(lower)) return info(orig, helpReply());
    if (/^(undo|undo that|undo last( change)?|revert|go back)$/.test(lower)) {
      return info(orig, 'Undoing the last chat change…', 'undo');
    }

    // Remove duplicates (optionally scoped)
    if ((m = lower.match(/^remove (?:all )?duplicate(?:s| (projects?|skills?|certifications?|certs?|education|experience|entries))?$/)) ||
        (m = lower.match(/^(?:dedupe|de-duplicate)(?: (projects?|skills?|certifications?|certs?|education|experience))?$/))) {
      const scopeMap = { project: 'projects', projects: 'projects', skill: 'skills', skills: 'skills', certification: 'certifications', certifications: 'certifications', cert: 'certifications', certs: 'certifications', education: 'education', experience: 'experience', entries: null };
      return removeDuplicates(orig, data, m[1] ? scopeMap[m[1]] : null);
    }

    if ((m = msg.match(/^add (?:a )?bullet to (company|project) (.+?)[:\-–]\s*(.+)$/i))) {
      const hit = m[1].toLowerCase() === 'company' ? findExperience(orig, data, m[2]) : findProject(orig, data, m[2]);
      if (hit.error) return hit.error;
      const bullet = cleanValue(m[3], true);
      hit.entry.bullets.push(bullet);
      return done(data, `Done — added bullet to "${hit.entry.company || hit.entry.name}": "${bullet}"`);
    }


    // Add bullet to a company or project: "add bullet to Amazon: text"
    if ((m = msg.match(/^add (?:a )?bullet (?:to|under|in) (.+?)[:\-–]\s*(.+)$/i)) ||
        (m = msg.match(/^add (?:a )?bullet[:\-–]\s*(.+?) (?:to|under|in) ([^:]+)$/i) && [m[0], m[2], m[1]])) {
      const target = cleanValue(m[1]);
      const bullet = cleanValue(m[2], true);
      const exp = findExperience(orig, data, target);
      const proj = findProject(orig, data, target);
      if (!exp.error && !proj.error) {
        return fail(orig, `"${target}" matches both a company ("${exp.entry.company}") and a project ("${proj.entry.name}"). Say "add bullet to company ${target}: ..." or "add bullet to project ${target}: ..."`);
      }
      const hit = !exp.error ? { ...exp, kind: 'company' } : !proj.error ? { ...proj, kind: 'project' } : null;
      if (!hit) {
        const ambiguousErr = [exp, proj].find(x => x.error && /^I found/.test(x.error.reply));
        if (ambiguousErr) return ambiguousErr.error;
        return fail(orig, `I could not find a company or project matching "${target}", so the bullet was not added.`);
      }
      if (hit.entry.bullets.some(b => norm(b) === norm(bullet))) {
        return info(orig, `That bullet is already under ${hit.kind === 'company' ? hit.entry.company : hit.entry.name}. Nothing changed.`);
      }
      hit.entry.bullets.push(bullet);
      return done(data, `Done — added bullet to ${hit.kind === 'company' ? hit.entry.company : `project "${hit.entry.name}"`}: "${bullet}"`);
    }
    // Remove bullet containing text (optionally scoped to a company/project)
    if ((m = msg.match(/^(?:remove|delete) (?:the )?bullet (?:containing|with|about) (.+?)(?: (?:from|under|in) (.+))?$/i))) {
      const needle = norm(cleanValue(m[1]));
      const scopes = [];
      const collect = (entry, label) => entry.bullets.forEach((b, idx) => {
        if (norm(b).includes(needle)) scopes.push({ entry, label, idx, text: b });
      });
      if (m[2]) {
        const exp = findExperience(orig, data, m[2]);
        const proj = exp.error ? findProject(orig, data, m[2]) : null;
        if (exp.error && proj.error) return fail(orig, `I could not find "${cleanValue(m[2])}" in your experience or projects, so nothing changed.`);
        const hit = exp.error ? proj : exp;
        collect(hit.entry, hit.entry.company || hit.entry.name);
      } else {
        data.experience.forEach(e => collect(e, e.company));
        data.projects.forEach(p => collect(p, p.name));
      }
      if (!scopes.length) return fail(orig, `I could not find a bullet containing "${cleanValue(m[1])}", so nothing changed.`);
      const groups = new Map();
      scopes.forEach(s => {
        const key = `${s.label}|${norm(s.text)}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(s);
      });
      if (groups.size > 1) return fail(orig, `${scopes.length} bullets contain "${cleanValue(m[1])}" (${[...new Set(scopes.map(s => s.label))].join(', ')}). Tell me which company/project, e.g. "remove bullet containing ${cleanValue(m[1])} from ${scopes[0].label}".`);
      const group = [...groups.values()][0];
      group.map(s => s.idx).sort((a, b) => b - a).forEach(idx => group[0].entry.bullets.splice(idx, 1));
      return done(data, `Done — removed ${group.length > 1 ? `${group.length} identical bullets` : 'bullet'} from ${group[0].label}: "${group[0].text}"`);
    }

    // Move company/project
    if ((m = msg.match(/^move (.+?) (?:experience |entry |role )?(to (?:the )?(top|bottom)|up|down)$/i))) {
      const where = (m[3] || m[2]).toLowerCase();
      const exp = findExperience(orig, data, m[1]);
      const proj = exp.error ? findProject(orig, data, m[1]) : null;
      if (exp.error && proj.error) return fail(orig, `I could not find "${cleanValue(m[1])}" in your experience or projects, so nothing changed.`);
      const hit = exp.error ? proj : exp;
      const list = exp.error ? data.projects : data.experience;
      const label = hit.entry.company || hit.entry.name;
      const from = hit.idx;
      let to = where === 'top' ? 0 : where === 'bottom' ? list.length - 1 : where === 'up' ? from - 1 : from + 1;
      if (to < 0 || to >= list.length || to === from) return info(orig, `"${label}" is already ${where === 'up' || where === 'top' ? 'at the top' : 'at the bottom'}. Nothing changed.`);
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      const order = list.map(x => x.company || x.name).join(' → ');
      return done(data, `Done — moved "${label}" ${where}. New order: ${order}.`);
    }

    // Rename company / project
    if ((m = msg.match(/^(?:rename|change) (?:the )?company (?:name )?(?:from )?(.+?) to (.+)$/i)) ||
        (m = msg.match(/^company name (?:is|should be) (.+?) (?:not|instead of) (.+)$/i) && [m[0], m[2], m[1]])) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const old = hit.entry.company, value = cleanValue(m[2]);
      hit.entry.company = value;
      return done(data, `Done — company renamed from "${old}" to "${value}".`);
    }
    if ((m = msg.match(/^(?:rename|change) (?:the )?project (?:name )?(?:from )?(.+?) to (.+)$/i))) {
      const hit = findProject(orig, data, m[1]);
      if (hit.error) return hit.error;
      const old = hit.entry.name, value = cleanValue(m[2]);
      hit.entry.name = value;
      return done(data, `Done — project renamed from "${old}" to "${value}".`);
    }

    // Title at a company
    if ((m = msg.match(/^(?:my )?(?:title|role|job title|position) at (.+?) (?:is|was|should be) (.+)$/i)) ||
        (m = msg.match(/^(?:change|set|update|fix) (?:my )?(?:title|role|job title|position) at (.+?) (?:to|as) (.+)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const old = hit.entry.title, value = cleanValue(m[2]);
      hit.entry.title = value;
      return done(data, `Done — your title at ${hit.entry.company} changed from "${old}" to "${value}".`);
    }

    // Dates at a company
    if ((m = msg.match(/^(.+?) (?:dates?|period|duration|tenure) (?:are|is|was|were) (.+)$/i)) ||
        (m = msg.match(/^(?:change|set|update|fix) (?:the )?(?:dates?|period) (?:at|for|of) (.+?) (?:to|as) (.+)$/i)) ||
        (m = msg.match(/^(?:my )?(?:dates?|period) at (.+?) (?:are|is) (.+)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const old = hit.entry.period || '';
      const value = cleanValue(m[2]).replace(/\s+to\s+/i, ' - ');
      hit.entry.period = value;
      return done(data, `Done — dates for ${hit.entry.company} changed from "${old || '(blank)'}" to "${value}".`);
    }

    // Skills / certifications / education / projects add-remove
    if ((m = msg.match(/^add (?:a |the )?skill[:\s]+(.+?)(?: (?:to|under|in) (.+))?$/i))) return addSkill(orig, data, m[1], m[2]);
    if ((m = msg.match(/^(?:remove|delete) (.+?) from (?:my )?skills?$/i)) ||
        (m = msg.match(/^(?:remove|delete) (?:the )?skill[:\s]+(.+)$/i))) return removeSkill(orig, data, m[1]);
    if ((m = msg.match(/^add (?:a |the )?(?:certification|certificate|cert)[:\s]+(.+)$/i))) return addCert(orig, data, m[1]);
    if ((m = msg.match(/^(?:remove|delete) (?:the )?(?:certification|certificate|cert)[:\s]+(.+)$/i)) ||
        (m = msg.match(/^(?:remove|delete) (.+?) (?:certification|certificate|cert)$/i))) return removeCert(orig, data, m[1]);
    if ((m = msg.match(/^add (?:my )?education[:\s]+(.+)$/i)) ||
        (m = msg.match(/^my education is (.+)$/i)) ||
        (m = msg.match(/^add (?:a )?degree[:\s]+(.+)$/i))) return addEducation(orig, data, m[1]);
    if ((m = msg.match(/^(?:remove|delete) (?:the )?education(?: entry)?[:\s]+(.+)$/i))) return removeEducation(orig, data, m[1]);
    if ((m = msg.match(/^add (?:a |the )?project[:\s]+(.+)$/i))) return addProject(orig, data, m[1]);
    if ((m = msg.match(/^(?:remove|delete) (?:the )?project[:\s]+(.+)$/i))) return removeProject(orig, data, m[1]);

    // Remove experience entry
    if ((m = msg.match(/^(?:remove|delete) (?:the )?(?:experience|role|entry|job)(?: at| with| from)? (.+)$/i)) ||
        (m = msg.match(/^(?:remove|delete) (?:the )?company (.+)$/i)) ||
        (m = msg.match(/^(?:remove|delete) (.+?) (?:experience|entry|role)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const label = `${hit.entry.title || 'Role'} at ${hit.entry.company}`;
      data.experience.splice(hit.idx, 1);
      return done(data, `Done — removed experience "${label}". Say "undo" if that was a mistake.`);
    }

    // Scalar fields: "my location is X", "set title to X", "change my
    // number to X", "add location X", "phone: X", "I am based in X".
    // This must run before replace-anywhere, or "change my number to ..."
    // gets misread as searching the resume for the text "my number".
    if ((m = msg.match(new RegExp('^(?:change|set|update|fix|correct|edit) (?:my |the )?' + FIELD_LABEL + '(?:\\s+(?:to|as|is)|\\s*[:=])\\s*(.+)$', 'i'))) ||
        (m = msg.match(new RegExp('^my ' + FIELD_LABEL + '(?:\\s+is|\\s*[:=])\\s*(.+)$', 'i'))) ||
        (m = msg.match(new RegExp('^' + FIELD_LABEL + '\\s*[:=]\\s*(.+)$', 'i'))) ||
        (m = msg.match(new RegExp('^add (?:my )?' + FIELD_LABEL + '[:\\s]+(?:is |as )?(.+)$', 'i')))) {
      const field = fieldFor(m[1]);
      if (field) return setField(orig, data, field, m[2]);
    }
    if ((m = msg.match(/^(?:i am|i'm) (?:based|located|living) in (.+)$/i)) ||
        (m = msg.match(/^i live in (.+)$/i))) {
      return setField(orig, data, fieldFor('location'), m[1]);
    }

    // Replace text anywhere
    if ((m = msg.match(/^replace (.+?) with (.+)$/i)) ||
        (m = msg.match(/^(?:change|rename|correct|fix) (.+?) to (.+)$/i))) {
      return replaceEverywhere(orig, data, m[1], m[2]);
    }

    // Generic remove: skill, certification, project or company — only if unambiguous
    if ((m = msg.match(/^(?:remove|delete) (.+)$/i))) {
      const query = cleanValue(m[1]);
      const skillHit = skillLocations(data).some(l => norm(l.skill) === norm(query));
      const certMatches = matchEntries(data.certifications, query, certText);
      const projMatches = matchEntries(data.projects, query, p => p.name);
      const expMatches = matchEntries(data.experience, query, e => e.company);
      const kinds = [skillHit && 'skill', certMatches.length && 'certification', projMatches.length && 'project', expMatches.length && 'company'].filter(Boolean);
      if (kinds.length === 1) {
        if (kinds[0] === 'skill') return removeSkill(orig, data, query);
        if (kinds[0] === 'certification') return removeCert(orig, data, query);
        if (kinds[0] === 'project') return removeProject(orig, data, query);
        const hit = findExperience(orig, data, query);
        if (hit.error) return hit.error;
        const label = `${hit.entry.title || 'Role'} at ${hit.entry.company}`;
        data.experience.splice(hit.idx, 1);
        return done(data, `Done — removed experience "${label}". Say "undo" if that was a mistake.`);
      }
      if (kinds.length > 1) {
        return fail(orig, `"${query}" appears as a ${kinds.join(' and a ')}. Which should I remove? Try "remove ${query} from skills" or "remove project ${query}".`);
      }
      return fail(orig, `I could not find "${query}" in your skills, certifications, projects or companies, so nothing changed.`);
    }

    return fail(orig, `I did not understand that yet, so nothing changed. Try one of these:\n• ${EXAMPLES.slice(0, 4).join('\n• ')}\nType "help" for more examples.`);
  }

  const api = { applyCommand, EXAMPLES, helpReply };
  global.ResuCraftChat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
