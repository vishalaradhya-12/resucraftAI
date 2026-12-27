/*
 * ResuCraft correction chatbot — hybrid engine, local half.
 * Pure logic, no DOM, no network:
 *   applyCommand(resumeData, message, context)
 *     -> { ok, reply, changed, data, intent?, unknown?, context }
 *   applyOperations(resumeData, operations)  // validated AI operations
 *     -> { ok, reply, changed, data, summary }
 * Local handles clear commands instantly and privately, tolerating
 * typos, filler words, follow-ups ("add country code +91 man") and
 * compound instructions. Anything it genuinely cannot parse returns
 * unknown:true so the app can offer the consent-gated Gemini fallback,
 * whose operations are validated here before anything changes.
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
    'change my number to 8792697704',
    'add country code +91',
    'add skill dbt and remove Excel from skills',
    'add education M.Tech in Big Data Analytics',
    'change company Altair to Altair Engineering',
    'Titan dates are November 2025 to Present',
    'Superstore project date is 07/2026',
    'which companies are listed?',
    'remove duplicates',
    'undo'
  ];

  const helpReply = () =>
    'Just type like you talk — typos and short follow-ups are fine. I can fix fields, skills, companies, projects, dates and duplicates, and answer questions about what is in here. Examples:\n• ' +
    EXAMPLES.join('\n• ') +
    '\nAnything I cannot work out locally, I will ask before using Gemini AI (only with your consent).';

  function fail(data, reply, extra) { return { ok: false, reply, changed: false, data, ...(extra || {}) }; }
  function done(data, reply, meta) { return { ok: true, reply, changed: true, data, ...(meta ? { meta } : {}) }; }
  function info(data, reply, intent, meta) { return { ok: true, reply, changed: false, data, intent, ...(meta ? { meta } : {}) }; }

  /* ---------- human-message preprocessing ---------- */
  const FILLER = new Set(['man', 'dude', 'bro', 'bhai', 'yaar', 'na', 'pls', 'plz', 'please', 'kindly', 'just', 'actually', 'basically', 'literally', 'hey', 'hi', 'hello', 'yo']);
  const TYPO_MAP = {
    counttry: 'country', contry: 'country', counrty: 'country', numbr: 'number', numer: 'number',
    numbe: 'number', emial: 'email', emai: 'email', eamil: 'email', locaton: 'location',
    loction: 'location', skils: 'skills', skillz: 'skills', skil: 'skill', certifcate: 'certificate',
    certifcation: 'certification', experince: 'experience', experiance: 'experience',
    educaton: 'education', summery: 'summary', titel: 'title', adress: 'address',
    moblie: 'mobile', contct: 'contact', compnay: 'company', projct: 'project',
    duplcate: 'duplicate', duplicats: 'duplicates', remov: 'remove', chnage: 'change',
    updat: 'update', renam: 'rename', capatalize: 'capitalize', capitalise: 'capitalize',
    formatt: 'format', prefixx: 'prefix', phne: 'phone', titel: 'title'
  };
  const KEYWORDS = ['country', 'code', 'number', 'phone', 'mobile', 'contact', 'email', 'mail',
    'location', 'address', 'city', 'title', 'name', 'skill', 'skills', 'certification',
    'certificate', 'education', 'experience', 'company', 'project', 'summary', 'remove',
    'delete', 'add', 'change', 'update', 'replace', 'rename', 'move', 'duplicate',
    'duplicates', 'bullet', 'dates', 'date', 'period', 'format', 'capitalize', 'uppercase',
    'lowercase', 'prefix', 'append', 'prepend', 'undo', 'help', 'degree', 'institution',
    'linkedin', 'github', 'portfolio', 'website', 'designation', 'headline', 'objective',
    'resume', 'current', 'promoted', 'moved', 'based', 'username', 'properly', 'certified', 'called', 'showing', 'template', 'spacing', 'font', 'cramped', 'aligned'];
  function editDistance(a, b) {
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 99;
    const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1, dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1); // transposition
        }
      }
    }
    return dp[m][n];
  }
  function protectedTokens(data) {
    const words = new Set();
    const collect = v => String(v || '').toLowerCase().split(/[^a-z0-9+#]+/)
      .forEach(w => { if (w) words.add(w); });
    ['name', 'targetTitle', 'location'].forEach(k => collect(data && data[k]));
    (data && data.experience || []).forEach(e => { collect(e.company); collect(e.title); });
    (data && data.projects || []).forEach(p => collect(p.name));
    const skills = data && data.skills;
    if (Array.isArray(skills)) skills.forEach(collect);
    else if (skills) Object.values(skills).flat().forEach(collect);
    return words;
  }
  // Strip filler + fix command-keyword typos. Values are protected:
  // quoted text, bullet payloads after a colon, and words that appear
  // in the resume itself (company/skill/name tokens) are never mangled.
  function preprocess(raw, data) {
    let msg = String(raw == null ? '' : raw).trim()
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^(ok|okay|so|well|arre|arey)[,\s]+/i, '')
      .replace(/,?\s*(thanks|thank you|thx|dhanyavaad)[.!]*$/i, '')
      .trim();
    const bulletSplit = msg.match(/^(add (?:a )?bullet[^:]*:)\s*([\s\S]+)$/i);
    const head = bulletSplit ? bulletSplit[1] : msg;
    const tail = bulletSplit ? ` ${bulletSplit[2]}` : '';
    const prot = protectedTokens(data);
    const tokens = head.split(' ').map((tok, tokIdx) => {
      const bare = tok.replace(/^[("']+|[)"',.!?]+$/g, '');
      const low = bare.toLowerCase();
      if (!low || /^["']/.test(tok)) return tok;
      if (FILLER.has(low)) return '';
      if (prot.has(low) || KEYWORDS.includes(low)) return tok;
      let fixed = TYPO_MAP[low];
      const isProperNoun = tokIdx > 0 && /^[A-Z]/.test(bare);
      if (!fixed && !isProperNoun && low.length >= 4 && /^[a-z]+$/.test(low) &&
          !/^(january|february|march|april|may|june|july|august|september|october|november|december|present|current)$/.test(low)) {
        let best = null, bestDist = 99;
        for (const kw of KEYWORDS) {
          if (kw[0] !== low[0]) continue;
          const d = editDistance(low, kw);
          if (d < bestDist) { bestDist = d; best = kw; }
        }
        const limit = low.length <= 5 ? 1 : 2;
        if (best && bestDist <= limit) fixed = best;
      }
      return fixed ? tok.replace(new RegExp(escapeRe(bare), 'i'), fixed) : tok;
    }).filter(Boolean);
    return (tokens.join(' ') + tail).replace(/\s+/g, ' ').trim();
  }
  // Light Hinglish -> English command templates (Vishal's register).
  function translateHinglish(msg) {
    let m;
    if ((m = msg.match(/^(?:mera|meri|my) (.+?) change (?:karke|kar ke|karke) (.+?) (?:kar do|kardo|karna)$/i)) && fieldFor(m[1])) return `set my ${m[1]} to ${m[2]}`;
    if ((m = msg.match(/^(.+?) change (?:karke|kar ke) (.+?) (?:kar do|kardo|karna)$/i)) && fieldFor(m[1])) return `set my ${m[1]} to ${m[2]}`;
    if ((m = msg.match(/^skills? (?:mein|me) (.+?) add (?:karo|kar do|kardo)$/i))) return `add skill ${m[1]}`;
    if ((m = msg.match(/^(.+?) skills? (?:mein|me) add (?:karo|kar do|kardo)$/i))) return `add skill ${m[1]}`;
    if ((m = msg.match(/^(.+?) galat hai[,\s]+(?:use |isko |ye )?(.+?) (?:kar do|kardo|karna)$/i))) {
      const subj = m[1].replace(/^my /i, '');
      return fieldFor(subj) ? `set my ${subj} to ${m[2]}` : `replace ${m[1]} with ${m[2]}`;
    }
    if ((m = msg.match(/^(.+?) hata do$/i))) return `remove ${m[1]}`;
    if ((m = msg.match(/^(.+?) badal (?:do|ke) (.+)$/i))) {
      const subj = m[1].replace(/^my /i, '');
      return fieldFor(subj) ? `set my ${subj} to ${m[2]}` : `replace ${m[1]} with ${m[2]}`;
    }
    if ((m = msg.match(/^(.+?) (.+?) kar do$/i)) && fieldFor(m[1])) return `set my ${m[1]} to ${m[2]}`;
    if ((m = msg.match(/^(.+?) add (?:karo|kar do|kardo)$/i)) && !/\s/.test(m[1].trim())) return `add skill ${m[1]}`;
    return msg;
  }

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
    if (norm(old) === norm(value)) return info(orig, `Your ${field.display} is already "${old}". Nothing changed.`, null,
      { type: 'set_field', field: field.prop, display: field.display, oldValue: old, newValue: value });
    data[field.prop] = value;
    return done(data, old
      ? `Done — ${field.display} changed from "${old}" to "${value}".`
      : `Done — ${field.display} set to "${value}" (it was blank).`,
      { type: 'set_field', field: field.prop, display: field.display, oldValue: old, newValue: value });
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
      ['name', 'role', 'period', 'tech', 'link'].forEach(k => { p[k] = sub(p[k]); });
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
      return done(data, `Done — added skill "${skill}".`, { type: 'add_skill', value: skill });
    }
    let cat = rawCategory ? cleanValue(rawCategory) : pickSkillCategory(data, skill);
    const existingCat = Object.keys(data.skills).find(c => norm(c) === norm(cat));
    if (existingCat) cat = existingCat;
    if (!Array.isArray(data.skills[cat])) data.skills[cat] = [];
    data.skills[cat].push(skill);
    return done(data, `Done — added skill "${skill}" under ${cat}.`, { type: 'add_skill', value: skill });
  }
  function addSkills(orig, data, rawSkills, rawCategory) {
    const skills = String(rawSkills || '').split(/\s*,\s*|\s+and\s+/i).map(cleanValue).filter(Boolean);
    if (skills.length <= 1) return addSkill(orig, data, rawSkills, rawCategory);
    const replies = [];
    for (const skill of skills) {
      const r = addSkill(orig, data, skill, rawCategory);
      if (!r.ok) return r;
      replies.push(r.reply.replace(/^Done — /, ''));
    }
    return done(data, `Done — ${replies.join(' ')}`, { type: 'add_skill', value: skills[skills.length - 1] });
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
    return done(data, `Done — added certification "${cert}".`, { type: 'add_certification', value: cert });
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
    return done(data, `Done — added education "${eduText(entry)}".`, { type: 'add_education', value: eduText(entry) });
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
    data.projects.push({ id: `proj-${Date.now()}`, name, role: '', period: '', tech: '', link: '', bullets: [] });
    return done(data, `Done — added project "${name}". You can add details with "add bullet to ${name}: ...".`, { type: 'add_project', value: name });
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

  /* ---------- project period / layout complaints ---------- */
  const DATE_TOKEN = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?[\\s.,/-]+\\d{4}|\\d{1,2}[/-]\\d{4}|\\d{4})';
  const DATE_ONLY_RE = new RegExp(`^\\(?\\s*(${DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*(?:${DATE_TOKEN}|present|current))?)\\s*\\)?$`, 'i');
  const dateOnlyValue = s => { const m = String(s || '').trim().match(DATE_ONLY_RE); return m ? m[1].trim() : ''; };
  const looksLikeDateValue = s => !!dateOnlyValue(s) ||
    new RegExp(`\\b${DATE_TOKEN}\\b`, 'i').test(String(s || ''));
  function projectPeriodOf(p) {
    if (!p) return '';
    return String(p.period || p.date || p.duration || '').trim() ||
      dateOnlyValue(p.role) || dateOnlyValue(p.tech) || '';
  }
  // Repair already-parsed projects in place; returns how many changed.
  function repairProjectPeriods(data) {
    let changed = 0;
    (data.projects || []).forEach(p => {
      const period = projectPeriodOf(p);
      if (period && p.period !== period) { p.period = period; changed++; }
      if (dateOnlyValue(p.role)) { p.role = ''; changed++; }
      if (dateOnlyValue(p.tech)) { p.tech = ''; changed++; }
      delete p.date; delete p.duration;
    });
    return changed;
  }
  function setProjectDates(orig, data, rawQuery, rawValue) {
    const value = cleanValue(rawValue).replace(/\s+to\s+/i, ' - ');
    if (!looksLikeDateValue(value)) {
      return fail(orig, `"${value}" does not look like a date. Try "project date is 07/2026" or "Superstore project date is July 2026".`);
    }
    let hit = null;
    const query = cleanValue(rawQuery || '').replace(/^(?:the|my)\s+/i, '').replace(/\s+project$/i, '');
    if (query) {
      hit = findProject(orig, data, query);
      if (hit.error) return hit.error;
    } else if (data.projects.length === 1) {
      hit = { entry: data.projects[0], idx: 0 };
    } else if (!data.projects.length) {
      return fail(orig, 'There are no projects in here yet. Add one first, e.g. "add project Sales Dashboard".');
    } else {
      return fail(orig, `Which project? You have: ${data.projects.map(p => p.name).join(', ')}. Try "${data.projects[0].name} project date is ${value}".`);
    }
    const old = projectPeriodOf(hit.entry);
    repairProjectPeriods(data);
    if (norm(old) === norm(value)) {
      return info(orig, `Project "${hit.entry.name}" date is already "${old}", shown beside the title. Nothing changed.`);
    }
    hit.entry.period = value;
    return done(data, `Done — project "${hit.entry.name}" date changed from "${old || '(blank)'}" to "${value}", shown beside the project title.`,
      { type: 'project_dates', value: hit.entry.name });
  }
  // Layout complaints ("why project date is down of project title",
  // "date is coming down man", "put date beside project name") are
  // about template placement, not data commands. Answer specifically;
  // never misroute them into company/date matching.
  function layoutComplaint(orig, data, msg, lower) {
    const text = lower.replace(/\?+$/, '');
    const mentionsDate = /\b(date|dates|period|duration)\b/.test(text);
    const placement = /\b(below|down|under|beneath|next to|beside|same line|same row|right side|right-aligned|above|up|top|coming|showing|appearing)\b/.test(text);
    const isWhy = /^(why|how come)\b/.test(text);
    const moveDate = /^(?:please )?(?:move|put|place|shift|bring|keep|show) (?:the )?(?:project |company )?(?:date|period)\b/.test(text) ||
      /^(?:project |company )?(?:date|period) (?:should be|must be|needs to be) (?:next to|beside|on the same line|right)/.test(text);
    if (mentionsDate && (placement || moveDate) && !looksLikeDateValue(text.replace(/^(why|how come)\b/, ''))) {
      const repaired = repairProjectPeriods(data);
      const dated = data.projects.filter(p => projectPeriodOf(p));
      if (/\b(company|experience|job|employer)\b/.test(text) && !/\bproject\b/.test(text)) {
        const top = data.experience[0];
        return info(orig, top && top.period
          ? `Company dates sit on the right of the company line, not below the title — e.g. ${top.company} (${top.period}). If a date looks wrong, tell me "Titan dates are November 2025 to Present" style and I will fix the value.`
          : 'Company dates sit on the right of the company line. No experience dates are stored in here yet — tell me e.g. "Titan dates are November 2025 to Present" and I will add them.');
      }
      if (dated.length) {
        const list = dated.map(p => `"${p.name}" (${projectPeriodOf(p)})`).join(', ');
        const reply = repaired
          ? `Fixed — that date was stored in the wrong field, so it rendered as a line under the title. It is now the project period and sits on the same row as the title, right-aligned: ${list}.`
          : `Project dates sit on the same row as the project title, right-aligned — not below it: ${list}. If yours still shows below, hard-refresh the page (old cached layout). To change a date, say "${dated[0].name} project date is 07/2026".`;
        return repaired ? done(data, reply, { type: 'project_dates', value: dated[0].name }) : info(orig, reply);
      }
      return info(orig, data.projects.length
        ? `No project date is stored in here, so nothing can sit beside the title yet. Tell me the date, e.g. "${data.projects[0].name} project date is 07/2026", and it will show on the title row, right-aligned.`
        : 'There are no projects in here yet, so there is no project date to place. Add a project first, then tell me its date.');
    }
    if (/location/.test(text) && /(not showing|missing|blank|header|not there)/.test(text)) {
      return info(orig, data.location
        ? `Your location is stored as "${data.location}" and Classic ATS shows it in the header contact line. If the preview header does not show it, hard-refresh; if another template hides it, switch to Classic ATS or tell me the correct city with "my location is ...".`
        : 'Your location is blank, so the header has nothing to show. Tell me "my location is Bengaluru, India" and I will add it to the header.');
    }
    if (/skills?/.test(text) && /(cramped|tight|crowded|spacing|too much|looks)/.test(text)) {
      return info(orig, 'That is template density, not your data. Open Design in the preview toolbar and try Comfortable density or a different template; Classic ATS is the most compact. I have not changed your skills.');
    }
    if (/bullets?/.test(text) && /(align|alignment|indent|spacing|not straight)/.test(text)) {
      return info(orig, 'Bullet alignment is controlled by the template. Classic ATS uses a fixed hanging indent so wrapped lines align under the text, not the bullet. If yours still looks uneven, hard-refresh or switch template in the preview toolbar; your bullet text is unchanged.');
    }
    if (/company name/.test(text) && /(above|before|top|bullets)/.test(text)) {
      const top = data.experience[0];
      return info(orig, top
        ? `In Classic ATS the order is title, then company with dates, then bullets — e.g. ${top.title}, ${top.company}${top.period ? ` (${top.period})` : ''}, then its bullets. If a company is showing below bullets, that entry was parsed as a separate stub; say "remove duplicates" or tell me the company name and I will check the entry.`
        : 'There are no experience entries yet, so there is no company line to place above bullets.');
    }
    if (/(one page|1 page|single page)/.test(text)) {
      return info(orig, 'Use the page-fit pill in the preview toolbar to see the current length, then Design → Compact density. If it still runs over, shorten bullets or remove older detail; I will not silently delete content to force one page.');
    }
    if (/spacing/.test(text) && /(section|sections|too much|too little|gap)/.test(text)) {
      return info(orig, 'Section spacing is template density. Open Design in the preview toolbar: Compact reduces gaps, Comfortable increases them. Your resume content is unchanged.');
    }
    if (/font/.test(text) && /(small|big|large|read|size)/.test(text)) {
      return info(orig, 'Open Design in the preview toolbar to change font and density. For ATS submissions keep Classic ATS at the default size; larger fonts can push the resume to another page.');
    }
    if (/template/.test(text) && /(old|dated|fashioned|boring|ugly|bad)/.test(text)) {
      return info(orig, 'Try Tech, Executive or Nordic in the preview toolbar for a more modern look. Keep Classic ATS for strict ATS portals, where plain structure beats decoration.');
    }
    // Section-order complaints: templates own section order.
    if ((isWhy || /^(move|put|shift|bring)\b/.test(text) || /\bmove it (?:up|down)\b/.test(text)) &&
        /\b(education|projects?|skills?|experience|certifications?|summary)\b/.test(text) &&
        /\b(below|down|under|above|before|after|first|last|top|bottom)\b/.test(text)) {
      return info(orig, 'Section order comes from the template, not the data, so I cannot reorder sections by chat yet. Classic ATS runs Summary → Skills → Experience → Projects → Certifications → Education; try another template (Tech Modern / Executive / Harvard Minimal / Nordic) if you want a different order.');
    }
    if (isWhy) {
      const blank = text.match(/^why (?:is )?(?:my )?(.+?) (?:blank|missing|empty|not showing|not there)$/);
      if (blank) {
        const field = fieldFor(blank[1]);
        if (field) return info(orig, data[field.prop]
          ? `Your ${field.display} is not blank in here — it is "${data[field.prop]}". If the preview differs, hard-refresh.`
          : `Your ${field.display} is blank because it was not in the parsed resume. Tell me the value, e.g. "my ${field.display} is ...", and I will add it.`);
      }
      // Any other why-question: unknown -> Gemini/consent flow, never
      // a bogus specific error from command matching.
      return fail(orig, 'I could not work that one out locally, so nothing changed yet.', { unknown: true });
    }
    return null;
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
        ['role', 'period', 'tech', 'link'].forEach(k => { if (!keep[k] && dup[k]) keep[k] = dup[k]; });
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

  /* ---------- contextual / transform / question handlers ---------- */
  const FIELD_DISPLAY = { name: 'name', targetTitle: 'title', location: 'location', email: 'email', phone: 'phone', linkedin: 'LinkedIn', github: 'GitHub', portfolio: 'portfolio', summary: 'summary' };
  function formatPhone(raw, forceCode) {
    const v = String(raw || '').trim();
    const digits = v.replace(/\D/g, '');
    if (!digits) return v;
    if (forceCode) {
      const code = String(forceCode).replace(/\D/g, '');
      let national = digits;
      if (national.startsWith(code) && national.length > 10) national = national.slice(code.length);
      national = national.replace(/^0+/, '');
      return `+${code} ${national}`;
    }
    if (digits.length === 10) return `+91 ${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2)}`;
    if (v.startsWith('+')) {
      const m = v.match(/^\+(\d{1,3})[\s-]?(.+)$/);
      if (m) return `+${m[1]} ${m[2].replace(/\D/g, '')}`;
    }
    return v;
  }
  function setPhone(orig, data, value, verb) {
    const old = data.phone || '';
    if (!old) return fail(orig, 'Your phone is blank in here — tell me the full number first, e.g. "my number is 8792697704".');
    if (norm(old) === norm(value)) return info(orig, `Your phone is already "${old}". Nothing changed.`);
    data.phone = value;
    return done(data, `Done — phone ${verb} "${old}" to "${value}". Say "undo" to revert.`,
      { type: 'set_field', field: 'phone', display: 'phone', oldValue: old, newValue: value, transform: 'phone-format' });
  }
  function titleCase(s) {
    return String(s || '').split(/(\s+)/).map(word => {
      if (/^[A-Z]{2,3}$/.test(word)) return word; // keep initials/acronyms: JC, SQL
      return word.toLowerCase().replace(/(^|[\-/])([a-z])/g, (m, p, c) => p + c.toUpperCase());
    }).join('');
  }
  function applyTransform(orig, data, field, kind) {
    const old = data[field.prop] || '';
    if (!old) return fail(orig, `Your ${field.display} is blank, so there is nothing to ${kind}. Tell me the value first.`);
    let value = old;
    if (kind === 'capitalize') value = field.prop === 'email' ? old.toLowerCase() : titleCase(old);
    else if (kind === 'uppercase') value = old.toUpperCase();
    else if (kind === 'lowercase') value = old.toLowerCase();
    else if (kind === 'phone-format') value = formatPhone(old);
    if (value === old) return info(orig, `Your ${field.display} is already "${old}". Nothing changed.`, null,
      { type: 'set_field', field: field.prop, display: field.display, oldValue: old, newValue: value, transform: kind });
    data[field.prop] = value;
    return done(data, `Done — ${field.display} changed from "${old}" to "${value}".`,
      { type: 'set_field', field: field.prop, display: field.display, oldValue: old, newValue: value, transform: kind });
  }

  // Returns a result or null (not a contextual/transform/question command).
  function contextualCommand(orig, data, msg, lower, context) {
    const ctx = context || {};
    let m;

    // Country code / phone formatting — the follow-up Vishal actually typed.
    if ((m = lower.match(/^(?:add|prefix|put|append) (?:the )?country code \+?(\d{1,3})(?: (?:to|before|in front of) (?:my )?(?:number|phone|mobile|contact|it))?$/)) ||
        (m = lower.match(/^(?:add|prefix|put) \+(\d{1,3})(?: (?:to|before|in front of) (?:my )?(?:number|phone|mobile|contact|it))?$/)) ||
        (m = lower.match(/^(?:add|prefix) (?:the )?country code(?: (?:to|before) (?:my )?(?:number|phone|mobile|contact|it))?$/))) {
      const code = m[1] || '91';
      const old = data.phone || '';
      if (old.trim().startsWith(`+${code}`)) return info(orig, `Your phone already starts with +${code}: "${old}". Nothing changed.`);
      return setPhone(orig, data, formatPhone(old, code), 'updated from');
    }
    if (/^(?:remove|strip|drop) (?:the )?country code(?: from (?:my )?(?:number|phone|mobile|contact|it))?$/.test(lower)) {
      const old = data.phone || '';
      const stripped = old.replace(/^\+\d{1,3}[\s-]?/, '');
      if (stripped === old) return info(orig, `Your phone "${old}" has no country code to remove. Nothing changed.`);
      return setPhone(orig, data, stripped, 'updated from');
    }
    if (/^(?:make (?:it|my number|the number) (?:in )?international(?: format)?|format (?:my )?(?:phone number|mobile number|number|phone|mobile)(?: properly| nicely| correctly)?|fix (?:my )?(?:number|phone) format(?:ting)?)$/.test(lower)) {
      return setPhone(orig, data, formatPhone(data.phone || ''), 'formatted from');
    }

    // "no, make it X instead" / "make it X" — refers to last field touched.
    if ((m = msg.match(/^(?:no[,\s]+(?:make it|change it to|use)|change it to|set it to|it should be|instead[,\s]+(?:make it|use)) (.+?)(?: instead)?$/i)) ||
        (m = msg.match(/^make it (.+?) instead$/i))) {
      const field = ctx.lastField ? { prop: ctx.lastField, display: FIELD_DISPLAY[ctx.lastField] || ctx.lastField } : null;
      if (field) return setField(orig, data, field, m[1]);
      return fail(orig, `Make what "${cleanValue(m[1])}" — your title, location, number? Tell me the field, e.g. "my title is ${cleanValue(m[1])}".`);
    }
    if (/^(?:change it back|revert that|undo that change)$/.test(lower)) {
      return info(orig, 'Undoing the last chat change…', 'undo');
    }
    // "remove it / delete that" — refers to last thing added/set.
    if (/^(?:remove|delete) (?:it|that)$/.test(lower)) {
      const last = ctx.lastChange || {};
      if (last.type === 'add_skill') return removeSkill(orig, data, last.value);
      if (last.type === 'add_certification') return removeCert(orig, data, last.value);
      if (last.type === 'add_education') return removeEducation(orig, data, last.value);
      if (last.type === 'add_project') return removeProject(orig, data, last.value);
      if (last.type === 'set_field' && last.field) {
        const old = data[last.field] || '';
        data[last.field] = '';
        return done(data, `Done — cleared your ${last.display || last.field} (was "${old}"). Say "undo" to bring it back.`,
          { type: 'set_field', field: last.field, display: last.display, oldValue: old, newValue: '' });
      }
      return fail(orig, 'Remove what — a skill, project, company? Name it and I will remove it.');
    }
    // "same for email" — repeat last transform on another field.
    if ((m = lower.match(/^same for (?:my )?(.+)$/))) {
      const field = fieldFor(m[1]);
      const kind = (ctx.lastChange && ctx.lastChange.transform) || 'capitalize';
      if (field) return applyTransform(orig, data, field, kind);
      return fail(orig, `Same for which field? Try "same for email" or "same for title".`);
    }
    // Capitalize / case transforms.
    if ((m = lower.match(/^(?:capitalize|capitalise) (?:my )?(.+?)(?: properly| nicely| correctly)?$/)) ||
        (m = lower.match(/^make (?:my )?(.+?) (?:capitalized|title case|proper case)$/))) {
      const field = fieldFor(m[1]) || (ctx.lastField ? { prop: ctx.lastField, display: FIELD_DISPLAY[ctx.lastField] } : null);
      if (field) return applyTransform(orig, data, field, 'capitalize');
    }
    if ((m = lower.match(/^make (?:my )?(.+?) (?:all )?(uppercase|upper case|caps|lowercase|lower case|small)$/)) ||
        (m = lower.match(/^(uppercase|lowercase) (?:my )?(.+)$/)) && [m[0], m[2], m[1]]) {
      const field = fieldFor(m[1]);
      if (field) return applyTransform(orig, data, field, /upper|caps/.test(m[2]) ? 'uppercase' : 'lowercase');
    }
    // Append/prepend: "add India after Bengaluru", "add India to my location".
    if ((m = msg.match(/^add (.+?) (after|before) (.+)$/i))) {
      const addition = cleanValue(m[1]), anchor = cleanValue(m[3]);
      const scalarKeys = ['location', 'name', 'targetTitle', 'summary', 'email', 'phone'];
      const key = scalarKeys.find(k => data[k] && norm(data[k]).includes(norm(anchor)));
      if (key) {
        if (norm(data[key]).includes(norm(addition))) return info(orig, `"${addition}" is already in your ${FIELD_DISPLAY[key]} ("${data[key]}"). Nothing changed.`);
        const sep = key === 'location' ? ', ' : ' ';
        const value = m[2].toLowerCase() === 'after' ? `${data[key]}${sep}${addition}` : `${addition}${sep}${data[key]}`;
        return setField(orig, data, { prop: key, display: FIELD_DISPLAY[key] }, value);
      }
      return fail(orig, `I could not find "${anchor}" in your name, title, location or summary to add "${addition}" ${m[2]} it.`);
    }
    if ((m = msg.match(/^(?:add|append) (.+?) to (?:my )?(location|title|name|summary)$/i))) {
      const field = fieldFor(m[2]);
      const old = data[field.prop] || '';
      if (old && norm(old).includes(norm(m[1]))) return info(orig, `"${cleanValue(m[1])}" is already in your ${field.display}. Nothing changed.`);
      const sep = field.prop === 'location' && old ? ', ' : (old ? ' ' : '');
      return setField(orig, data, field, `${old}${sep}${cleanValue(m[1])}`);
    }

    if ((m = msg.match(/^i (?:have )?(?:moved|relocated|shifted) to (.+?)(?:,?\s*(?:update|change|set) (?:my )?(?:city|location))?$/i)) ||
        (m = msg.match(/^(?:i am|i'm)? ?(?:based|located|living) in (.+?)(?: now)?$/i)) ||
        (m = msg.match(/^based in (.+?)(?: now)?$/i))) {
      return setField(orig, data, fieldFor('location'), m[1]);
    }
    // Natural statements about work.
    if ((m = msg.match(/^i (?:currently )?work(?:ing)? at (.+?) as (?:a |an )?(.+)$/i)) ||
        (m = msg.match(/^i (?:am|'m) (?:a |an )?(.+?) at (.+)$/i)) && [m[0], m[2], m[1]]) {
      const company = cleanValue(m[1]), title = cleanValue(m[2]);
      const hit = findExperience(orig, data, company);
      if (!hit.error) {
        const old = hit.entry.title;
        hit.entry.title = title;
        return done(data, `Done — your title at ${hit.entry.company} changed from "${old}" to "${title}".`,
          { type: 'experience_title', value: hit.entry.company });
      }
      data.experience.unshift({ id: `exp-${Date.now()}`, title, company, location: '', period: '', bullets: [] });
      return done(data, `Done — added ${title} at ${company} at the top of your experience. Tell me the dates, e.g. "I joined ${company} in November 2025".`,
        { type: 'add_experience', value: company });
    }
    if ((m = msg.match(/^(.+?) is my current (?:company|employer|job)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const [entry] = data.experience.splice(hit.idx, 1);
      let periodNote = '';
      if (entry.period && !/present|current/i.test(entry.period)) {
        entry.period = entry.period.replace(/[-–]\s*[^-–]+$/, '- Present');
        periodNote = ` and marked the dates as "${entry.period}"`;
      }
      data.experience.unshift(entry);
      return done(data, `Done — moved ${entry.company} to the top${periodNote}.`, { type: 'move_experience', value: entry.company });
    }
    if ((m = msg.match(/^i joined (.+?) in (.+)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const start = cleanValue(m[2]);
      const end = (String(hit.entry.period || '').split(/[-–]/)[1] || 'Present').trim() || 'Present';
      const old = hit.entry.period || '';
      if (norm(old) === norm(`${start} - ${end}`)) return info(orig, `Dates for ${hit.entry.company} are already "${old}". Nothing changed.`);
      hit.entry.period = `${start} - ${end}`;
      return done(data, `Done — dates for ${hit.entry.company} changed from "${old || '(blank)'}" to "${hit.entry.period}".`,
        { type: 'experience_dates', value: hit.entry.company });
    }
    if ((m = msg.match(/^i (?:left|quit) (.+?) in (.+)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const start = (String(hit.entry.period || '').split(/[-–]/)[0] || '').trim();
      const old = hit.entry.period || '';
      hit.entry.period = start ? `${start} - ${cleanValue(m[2])}` : cleanValue(m[2]);
      return done(data, `Done — dates for ${hit.entry.company} changed from "${old || '(blank)'}" to "${hit.entry.period}".`,
        { type: 'experience_dates', value: hit.entry.company });
    }
    // "the company name is wrong, it should be X" / "X is wrong, it should be Y"
    if ((m = msg.match(/^(?:the )?(.+?) (?:name )?is wrong[,\s]+(?:it should be|it is|should be|correct (?:one )?is) (.+)$/i))) {
      const subject = cleanValue(m[1]), value = cleanValue(m[2]);
      const field = fieldFor(subject.replace(/^my /, ''));
      if (field) return setField(orig, data, field, value);
      if (/company|employer/.test(norm(subject))) {
        const tokens = norm(value).split(' ').filter(w => w.length > 2);
        const candidates = data.experience.filter(e => tokens.some(t => norm(e.company).includes(t)));
        if (candidates.length === 1) {
          const old = candidates[0].company;
          candidates[0].company = value;
          return done(data, `Done — company renamed from "${old}" to "${value}".`, { type: 'rename_company', value });
        }
        return fail(orig, `Which company should become "${value}"? Your companies are: ${data.experience.map(e => e.company).join(', ')}.`);
      }
      return replaceEverywhere(orig, data, subject, value);
    }
    // "my number should be X" and friends.
    if ((m = msg.match(new RegExp('^(?:my )?' + FIELD_LABEL + ' should be (.+)$', 'i')))) {
      const field = fieldFor(m[1]);
      if (field) return setField(orig, data, field, m[2]);
    }

    // Questions about the resume — answer, never change.
    const q = lower.replace(/\?+$/, '');
    if ((m = q.match(/^(?:what is|what's|show(?: me)?|tell me) (?:my )?(.+?)(?: in (?:this|the resume|here))?$/))) {
      const field = fieldFor(m[1]);
      if (field) {
        const v = data[field.prop];
        return info(orig, v ? `Your ${field.display} in here is "${v}".` : `Your ${field.display} is blank in here. Tell me the value and I will add it.`);
      }
      if (/current (company|employer|job)/.test(m[1])) {
        const top = data.experience[0];
        return info(orig, top ? `Your current/top role is ${top.title} at ${top.company}${top.period ? ` (${top.period})` : ''}.` : 'No experience entries in here yet.');
      }
    }
    if (/^(?:which|what) companies (?:are )?(?:listed|in (?:this|here))?$/.test(q) || q === 'list companies' || q === 'show companies') {
      return info(orig, data.experience.length
        ? `Companies listed, in order:\n• ${data.experience.map(e => `${e.company} — ${e.title}${e.period ? ` (${e.period})` : ''}`).join('\n• ')}`
        : 'No companies listed yet.');
    }
    if (/^(?:which|what) projects (?:are )?(?:listed|in (?:this|here))?$/.test(q) || q === 'list projects') {
      return info(orig, data.projects.length
        ? `Projects listed:\n• ${data.projects.map(p => p.name).join('\n• ')}`
        : 'No projects listed yet.');
    }
    if ((m = q.match(/^how many (skills|companies|roles|jobs|projects|certifications|certs|education entries|bullets)(?: do i have| are (?:there|listed))?$/))) {
      const counts = {
        skills: skillLocations(data).length, companies: data.experience.length,
        roles: data.experience.length, jobs: data.experience.length,
        projects: data.projects.length, certifications: data.certifications.length,
        certs: data.certifications.length, 'education entries': data.education.length,
        bullets: [...data.experience, ...data.projects].reduce((n, e) => n + (e.bullets || []).length, 0)
      };
      return info(orig, `You have ${counts[m[1]]} ${m[1]} in here.`);
    }
    if ((m = q.match(/^is (?:my )?(.+?) (?:present|added|there|filled)(?: in (?:this|here))?$/))) {
      const field = fieldFor(m[1]);
      if (field) return info(orig, data[field.prop]
        ? `Yes — your ${field.display} is "${data[field.prop]}".`
        : `No — your ${field.display} is blank. Tell me the value and I will add it.`);
      const section = { education: data.education, skills: skillLocations(data), projects: data.projects, certifications: data.certifications, experience: data.experience }[norm(m[1])];
      if (section) return info(orig, section.length ? `Yes — ${section.length} ${norm(m[1])} entr${section.length === 1 ? 'y' : 'ies'} in here.` : `No — no ${norm(m[1])} in here yet. Tell me what to add.`);
    }
    if ((m = q.match(/^what (?:is )?(?:my )?(email|phone|number|location|title|name|linkedin|github)(?: is)?(?: on (?:the|my) resume| in (?:this|here))?$/))) {
      const field = fieldFor(m[1]);
      if (field) return info(orig, data[field.prop] ? `Your ${field.display} in here is "${data[field.prop]}".` : `Your ${field.display} is blank in here.`);
    }
    if (/^what is my current title(?: here)?$/.test(q) || /^current title$/.test(q)) {
      const top = data.experience[0];
      return info(orig, data.targetTitle
        ? `Your headline title is "${data.targetTitle}"${top ? `, and your top role is ${top.title} at ${top.company}` : ''}.`
        : top ? `Your top role is ${top.title} at ${top.company}. No separate headline title is set.` : 'No title is set yet.');
    }
    if (/^how many years(?: of)? experience does (?:it|this) show$/.test(q) || /^how many years experience do i have$/.test(q)) {
      const stated = String(data.summary || '').match(/(\d+(?:\.\d+)?)\+?\s*years?/i);
      if (stated) return info(orig, `Your summary says ${stated[1]}+ years of experience.`);
      const years = data.experience.flatMap(e => (String(e.period || '').match(/\d{4}/g) || []).map(Number));
      if (years.length) return info(orig, `No years-of-experience claim is in your summary. Your listed roles span ${Math.min(...years)} to ${Math.max(...years)}${/present|current/i.test(data.experience.map(e=>e.period).join(' ')) ? ' and Present' : ''}.`);
      return info(orig, 'No years-of-experience claim or dated roles are in here yet.');
    }
    if (/^(?:which|what) project is (?:listed|in (?:this|here))$/.test(q)) {
      return info(orig, data.projects.length ? `Projects listed:\n• ${data.projects.map(p => p.name).join('\n• ')}` : 'No projects listed yet.');
    }
    if ((m = q.match(/^do i have (?:the )?skill (.+)$/)) || (m = q.match(/^is (.+?) in (?:my )?skills?$/))) {
      const hit = skillLocations(data).find(l => norm(l.skill) === norm(m[1]));
      return info(orig, hit ? `Yes — "${hit.skill}" is in your skills${hit.cat ? ` under ${hit.cat}` : ''}.`
        : `No — "${cleanValue(m[1])}" is not in your skills. Say "add skill ${cleanValue(m[1])}" and I will add it.`);
    }
    return null;
  }

  /* ---------- validated AI operations ---------- */
  const OP_FIELDS = { name: 'name', targetTitle: 'targetTitle', title: 'targetTitle', location: 'location', email: 'email', phone: 'phone', linkedin: 'linkedin', github: 'github', portfolio: 'portfolio', summary: 'summary' };
  function opString(op, key, max, required) {
    const v = op[key];
    if (v === undefined || v === null || v === '') {
      if (required) throw new Error(`operation "${op.op}" is missing "${key}"`);
      return '';
    }
    if (typeof v !== 'string') throw new Error(`operation "${op.op}" field "${key}" must be text`);
    if (v.length > (max || 300)) throw new Error(`operation "${op.op}" field "${key}" is too long`);
    return v.trim();
  }
  function applyOperations(resumeData, operations) {
    const orig = resumeData || {};
    if (!Array.isArray(operations)) {
      return { ok: false, changed: false, data: orig, reply: 'AI returned no valid operations, so nothing changed.', summary: '' };
    }
    if (operations.length > 20) {
      return { ok: false, changed: false, data: orig, reply: 'AI returned too many operations at once, so nothing changed.', summary: '' };
    }
    if (!operations.length) return { ok: true, changed: false, data: orig, reply: '', summary: '' };
    const data = ensureArrays(clone(orig));
    const summaries = [];
    try {
      for (const op of operations) {
        if (!op || typeof op !== 'object' || typeof op.op !== 'string') throw new Error('malformed operation');
        let r = null;
        switch (op.op) {
          case 'set_field': {
            const prop = OP_FIELDS[op.field];
            if (!prop) throw new Error(`unknown field "${op.field}"`);
            r = setField(orig, data, { prop, display: FIELD_DISPLAY[prop] }, opString(op, 'value', prop === 'summary' ? 2000 : 300, true));
            break;
          }
          case 'rewrite_summary':
            r = setField(orig, data, { prop: 'summary', display: 'summary' }, opString(op, 'text', 2000, true));
            break;
          case 'replace_text':
            r = replaceEverywhere(orig, data, opString(op, 'from', 300, true), opString(op, 'to', 300, true));
            break;
          case 'add_skill': r = addSkill(orig, data, opString(op, 'skill', 80, true), opString(op, 'category', 80)); break;
          case 'remove_skill': r = removeSkill(orig, data, opString(op, 'skill', 80, true)); break;
          case 'add_certification': r = addCert(orig, data, opString(op, 'name', 200, true)); break;
          case 'remove_certification': r = removeCert(orig, data, opString(op, 'match', 200, true)); break;
          case 'add_education': {
            const degree = opString(op, 'degree', 200, true);
            const institution = opString(op, 'institution', 200);
            const year = opString(op, 'year', 40);
            r = addEducation(orig, data, [degree, institution ? `from ${institution}` : '', year ? `, ${year}` : ''].join(' '));
            break;
          }
          case 'remove_education': r = removeEducation(orig, data, opString(op, 'match', 200, true)); break;
          case 'rename_company': {
            const hit = findExperience(orig, data, opString(op, 'from', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const old = hit.entry.company;
            hit.entry.company = opString(op, 'to', 200, true);
            r = done(data, `Done — company renamed from "${old}" to "${hit.entry.company}".`);
            break;
          }
          case 'set_experience_title': {
            const hit = findExperience(orig, data, opString(op, 'company', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const old = hit.entry.title;
            hit.entry.title = opString(op, 'title', 200, true);
            r = done(data, `Done — your title at ${hit.entry.company} changed from "${old}" to "${hit.entry.title}".`);
            break;
          }
          case 'set_experience_dates': {
            const hit = findExperience(orig, data, opString(op, 'company', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const old = hit.entry.period || '';
            hit.entry.period = opString(op, 'period', 80, true);
            r = done(data, `Done — dates for ${hit.entry.company} changed from "${old || '(blank)'}" to "${hit.entry.period}".`);
            break;
          }
          case 'add_bullet': {
            const target = opString(op, 'target', 200, true);
            const text = opString(op, 'text', 2000, true);
            const hit = op.targetType === 'project' ? findProject(orig, data, target) : findExperience(orig, data, target);
            if (hit.error) throw new Error(hit.error.reply);
            hit.entry.bullets.push(text);
            r = done(data, `Done — added bullet to "${hit.entry.company || hit.entry.name}": "${text}"`);
            break;
          }
          case 'remove_bullet': {
            const target = opString(op, 'target', 200);
            const contains = norm(opString(op, 'contains', 300, true));
            const entries = target
              ? [findExperience(orig, data, target), findProject(orig, data, target)].filter(h => !h.error).map(h => h.entry)
              : [...data.experience, ...data.projects];
            if (target && !entries.length) throw new Error(`could not find "${target}"`);
            let removed = null;
            for (const entry of entries) {
              const idx = entry.bullets.findIndex(b => norm(b).includes(contains));
              if (idx > -1) { removed = entry.bullets.splice(idx, 1)[0]; break; }
            }
            if (!removed) throw new Error('could not find a matching bullet');
            r = done(data, `Done — removed bullet: "${removed}"`);
            break;
          }
          case 'rewrite_bullet': {
            const hit = findExperience(orig, data, opString(op, 'company', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const text = opString(op, 'text', 2000, true);
            let idx = Number.isInteger(op.index) ? op.index : -1;
            if (idx < 0 && op.contains) idx = hit.entry.bullets.findIndex(b => norm(b).includes(norm(opString(op, 'contains', 300))));
            if (idx < 0 || idx >= hit.entry.bullets.length) throw new Error('could not find the bullet to rewrite');
            const old = hit.entry.bullets[idx];
            hit.entry.bullets[idx] = text;
            r = done(data, `Done — bullet at ${hit.entry.company} changed from "${old}" to "${text}".`);
            break;
          }
          case 'set_project_dates': {
            r = setProjectDates(orig, data,
              opString(op, 'project', 200) || opString(op, 'name', 200),
              opString(op, 'period', 80) || opString(op, 'date', 80, true));
            break;
          }
          case 'rename_project': {
            const hit = findProject(orig, data, opString(op, 'from', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const old = hit.entry.name;
            hit.entry.name = opString(op, 'to', 200, true);
            r = done(data, `Done — project renamed from "${old}" to "${hit.entry.name}".`);
            break;
          }
          case 'add_project': r = addProject(orig, data, opString(op, 'name', 200, true)); break;
          case 'remove_project': r = removeProject(orig, data, opString(op, 'match', 200, true)); break;
          case 'remove_experience': {
            const hit = findExperience(orig, data, opString(op, 'company', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const label = `${hit.entry.title || 'Role'} at ${hit.entry.company}`;
            data.experience.splice(hit.idx, 1);
            r = done(data, `Done — removed experience "${label}".`);
            break;
          }
          case 'move_experience': {
            const hit = findExperience(orig, data, opString(op, 'company', 200, true));
            if (hit.error) throw new Error(hit.error.reply);
            const pos = op.position;
            const [entry] = data.experience.splice(hit.idx, 1);
            let to = pos === 'bottom' ? data.experience.length
              : pos === 'up' ? Math.max(0, hit.idx - 1)
              : pos === 'down' ? Math.min(data.experience.length, hit.idx + 1)
              : Number.isInteger(pos) ? Math.max(0, Math.min(data.experience.length, pos)) : 0;
            data.experience.splice(to, 0, entry);
            r = done(data, `Done — moved "${entry.company}". New order: ${data.experience.map(e => e.company).join(' → ')}.`);
            break;
          }
          case 'remove_duplicates': {
            const scope = ['projects', 'skills', 'certifications', 'education', 'experience'].includes(op.scope) ? op.scope : null;
            r = removeDuplicates(orig, data, scope);
            break;
          }
          default:
            throw new Error(`operation "${op.op}" is not allowed`);
        }
        if (r && !r.ok) throw new Error(r.reply);
        if (r && r.reply) summaries.push(r.reply.replace(/^Done — /, ''));
        if (r && r.data && r.data !== data) {
          // Helpers mutate `data` in place on success; keep the clone authoritative.
          Object.keys(data).forEach(k => { data[k] = r.data[k]; });
        }
      }
    } catch (e) {
      return { ok: false, changed: false, data: orig, reply: `I did not apply that — ${e.message} Nothing changed.`, summary: '' };
    }
    const changed = JSON.stringify(data) !== JSON.stringify(ensureArrays(clone(orig)));
    return {
      ok: true, changed, data: changed ? data : orig,
      reply: summaries.length ? `Done — ${summaries.join(' ')}` : '',
      summary: summaries.join(' ')
    };
  }

  /* ---------- main dispatch ---------- */
  function applySingle(resumeData, message, context) {
    const orig = resumeData || {};
    let msg = preprocess(message, orig);
    if (!msg) return fail(orig, 'Tell me what to fix, or type "help" for examples.');
    msg = translateHinglish(msg)
      .replace(/^(can you|could you|will you)\s+/i, '')
      .replace(/^i want (?:you )?to\s+/i, '')
      .trim();
    const lower = msg.toLowerCase().replace(/\.+$/, '');
    const data = ensureArrays(clone(orig));
    let m;

    if (/^(help|what can you do|commands|examples|options)\??$/.test(lower)) return info(orig, helpReply());
    if (/^(undo|undo that|undo last( change)?|revert|go back)$/.test(lower)) {
      return info(orig, 'Undoing the last chat change…', 'undo');
    }
    if (/^(hi|hello|hey|namaste)$/.test(lower)) {
      return info(orig, 'Hi! Tell me what differs from your real resume and I will fix it here. For example: "my location is Bengaluru, India" or "add country code +91".');
    }
    if (/^(thanks|thank you|great|perfect|nice|good|ok|okay|done)$/.test(lower)) {
      return info(orig, 'Anytime. Anything else that differs from your real resume?');
    }

    const layout = layoutComplaint(orig, data, msg, lower);
    if (layout) return layout;

    // Set project dates before company-date matching can claim them.
    if ((m = msg.match(/^(.+?) project (?:dates?|period) (?:is|was|should be) (.+)$/i)) ||
        (m = msg.match(/^(?:the )?project (.+?) (?:dates?|period) (?:is|was|should be) (.+)$/i)) ||
        (m = msg.match(/^(?:change|set|update|fix) (?:the )?(.+?) project (?:dates?|period) (?:to|as) (.+)$/i)) ||
        (m = msg.match(/^(?:change|set|update|fix) (?:the )?project (?:dates?|period) (?:for|of) (.+?) (?:to|as) (.+)$/i))) {
      return setProjectDates(orig, data, m[1], m[2]);
    }
    if ((m = msg.match(/^(?:change|set|update|fix) (?:the )?project (?:dates?|period) (?:to|as) (.+)$/i)) ||
        (m = msg.match(/^(?:the )?project (?:dates?|period) (?:is|was|should be) (.+)$/i)) ||
        (m = msg.match(/^add (?:the )?date (.+?) to (?:my |the )?project$/i)) ||
        (m = msg.match(/^add (?:a )?project date (?:of )?(.+)$/i))) {
      return setProjectDates(orig, data, '', m[1]);
    }
    if ((m = msg.match(/^add (?:the )?date (.+?) to (?:my |the )?(.+?) project$/i))) {
      return setProjectDates(orig, data, m[2], m[1]);
    }

    const contextual = contextualCommand(orig, data, msg, lower, context);
    if (contextual) return contextual;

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
      return done(data, `Done — moved "${label}" ${where === 'top' || where === 'bottom' ? `to the ${where}` : where}. New order: ${order}.`);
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

    if ((m = msg.match(/^(?:change|set|update|fix) (.+?) (start|end) date (?:to|as) (.+)$/i)) ||
        (m = msg.match(/^(.+?) (start|end) date (?:is|was|should be) (.+)$/i))) {
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) return hit.error;
      const parts = String(hit.entry.period || '').split(/\s*[-–]\s*/);
      const start = m[2].toLowerCase() === 'start' ? cleanValue(m[3]) : (parts[0] || '');
      const end = m[2].toLowerCase() === 'end' ? cleanValue(m[3]) : (parts[1] || 'Present');
      const old = hit.entry.period || '';
      hit.entry.period = start && end ? `${start} - ${end}` : (start || end);
      return done(data, `Done — dates for ${hit.entry.company} changed from "${old || '(blank)'}" to "${hit.entry.period}".`,
        { type: 'experience_dates', value: hit.entry.company });
    }
    if ((m = msg.match(/^my current (?:job|role) started (?:in|on) (.+)$/i)) ||
        (m = msg.match(/^i started (?:my )?(?:current )?(?:job|role) (?:in|on) (.+)$/i))) {
      const hit = data.experience.find(e => /present|current/i.test(e.period || '')) || data.experience[0];
      if (!hit) return fail(orig, 'No experience entries yet, so there is no current job to date.');
      const end = (String(hit.period || '').split(/\s*[-–]\s*/)[1] || 'Present').trim() || 'Present';
      const old = hit.period || '';
      hit.period = `${cleanValue(m[1])} - ${end}`;
      return done(data, `Done — dates for ${hit.company} changed from "${old || '(blank)'}" to "${hit.period}".`,
        { type: 'experience_dates', value: hit.company });
    }
    if ((m = msg.match(/^i (?:got|was) promoted to (.+?) at (.+)$/i)) ||
        (m = msg.match(/^my (?:new )?title at (.+?) is now (.+)$/i)) && [m[0], m[2], m[1]]) {
      const title = cleanValue(m[1]), company = cleanValue(m[2]);
      const hit = findExperience(orig, data, company);
      if (hit.error) return hit.error;
      const old = hit.entry.title;
      hit.entry.title = title;
      if (norm(data.targetTitle) === norm(old)) data.targetTitle = title;
      return done(data, `Done — your title at ${hit.entry.company} changed from "${old}" to "${title}".`,
        { type: 'experience_title', value: hit.entry.company });
    }

    // Dates at a company (never why-questions or layout words — those
    // are handled above; a project name here means project dates)
    if ((m = msg.match(/^(.+?) (?:dates?|period|duration|tenure) (?:are|is|was|were) (.+)$/i)) ||
        (m = msg.match(/^(?:change|set|update|fix) (?:the )?(?:dates?|period) (?:at|for|of) (.+?) (?:to|as) (.+)$/i)) ||
        (m = msg.match(/^(?:my )?(?:dates?|period) at (.+?) (?:are|is) (.+)$/i))) {
      if (/^(why|how|what|when|where)\b/i.test(m[1]) || !looksLikeDateValue(m[2])) {
        return fail(orig, 'I could not work that one out locally, so nothing changed yet.', { unknown: true });
      }
      const hit = findExperience(orig, data, m[1]);
      if (hit.error) {
        const proj = findProject(orig, data, m[1]);
        if (!proj.error) return setProjectDates(orig, data, m[1], m[2]);
        return hit.error;
      }
      const old = hit.entry.period || '';
      const value = cleanValue(m[2]).replace(/\s+to\s+/i, ' - ');
      if (norm(old) === norm(value)) return info(orig, `Dates for ${hit.entry.company} are already "${old}". Nothing changed.`);
      hit.entry.period = value;
      return done(data, `Done — dates for ${hit.entry.company} changed from "${old || '(blank)'}" to "${value}".`);
    }

    // Skills / certifications / education / projects add-remove
    if ((m = msg.match(/^add (?:a |the )?skills?[:\s]+(.+?)(?: (?:to|under|in) (?:my )?skills?)?$/i))) return addSkills(orig, data, m[1]);
    if ((m = msg.match(/^add (.+?) to (?:my )?skills?$/i)) ||
        (m = msg.match(/^put (.+?) in (?:my )?skills?$/i)) ||
        (m = msg.match(/^i (?:also )?(?:know|have|use) (.+?)(?:,?\s*(?:add it|add that|please add))$/i))) return addSkills(orig, data, m[1]);
    if ((m = msg.match(/^i (?:do not|don't|dont) know (.+?)(?:,?\s*(?:remove it|remove that|delete it))$/i))) return removeSkill(orig, data, m[1]);
    if ((m = msg.match(/^(?:remove|delete) (.+?) from (?:my )?skills?$/i)) ||
        (m = msg.match(/^(?:remove|delete) (?:the )?skill[:\s]+(.+)$/i))) return removeSkill(orig, data, m[1]);
    if ((m = msg.match(/^add (?:a |the )?(?:certification|certificate|cert)[:\s]+(.+)$/i)) ||
        (m = msg.match(/^i (?:got|earned|completed|passed) (.+?) certified(?:,?\s*(?:add it|add that))?$/i)) ||
        (m = msg.match(/^i am (.+?) certified(?:,?\s*(?:add it|add that))?$/i))) return addCert(orig, data, m[1]);
    if ((m = msg.match(/^(?:remove|delete) (?:the )?(?:certification|certificate|cert)[:\s]+(.+)$/i)) ||
        (m = msg.match(/^(?:remove|delete) (.+?) (?:certification|certificate|cert)$/i))) return removeCert(orig, data, m[1]);
    if ((m = msg.match(/^add (?:my )?education[:\s]+(.+)$/i)) ||
        (m = msg.match(/^my education is (.+)$/i)) ||
        (m = msg.match(/^add (?:my |a |the )?degree[:\s]+(.+)$/i)) ||
        (m = msg.match(/^add (?:my )?(.+? degree .+)$/i))) return addEducation(orig, data, m[1]);
    if ((m = msg.match(/^(?:remove|delete) (?:the )?education(?: entry)?[:\s]+(.+)$/i))) return removeEducation(orig, data, m[1]);
    if ((m = msg.match(/^add (?:a |the )?(?:new )?project (?:called|named)[:\s]+(.+)$/i)) ||
        (m = msg.match(/^add (?:a |the )?(?:new )?project[:\s]+(.+)$/i))) return addProject(orig, data, m[1]);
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
        (m = msg.match(new RegExp('^add (?:my )?' + FIELD_LABEL + '[:\\s]+(?:is |as )?(.+)$', 'i'))) ||
        (m = msg.match(new RegExp('^(?:my )?' + FIELD_LABEL + ' is (.+)$', 'i'))) ||
        (m = msg.match(/^(linkedin|github) username is (.+)$/i))) {
      const field = fieldFor(m[1]);
      if (field) {
        let value = cleanValue(m[2]);
        if (/username/i.test(msg) && field.prop === 'github' && !/github\.com/i.test(value)) value = `github.com/${value.replace(/^@/, '')}`;
        if (/username/i.test(msg) && field.prop === 'linkedin' && !/linkedin\.com/i.test(value)) value = `linkedin.com/in/${value.replace(/^@/, '')}`;
        return setField(orig, data, field, value);
      }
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

    // Unknown: mark for the consent-gated AI fallback instead of dumping
    // the same example list. The app rewrites this reply based on consent.
    return fail(orig, `I could not work that one out locally, so nothing changed yet.`, { unknown: true });
  }

  function nextContext(context, result) {
    const ctx = { ...(context || {}) };
    const meta = result && result.meta;
    if (meta) {
      ctx.lastChange = meta;
      if (meta.field) ctx.lastField = meta.field;
    }
    return ctx;
  }
  // Split compound instructions only where the right side clearly starts
  // a new command, so values like "Bengaluru, India" stay intact.
  function splitCompound(msg) {
    if (/^add (?:a )?bullet/i.test(msg)) return [msg];
    if (/^i (?:have )?(?:moved|relocated|shifted) to .+,?\s*(?:update|change|set) (?:my )?(?:city|location)$/i.test(msg)) return [msg];
    const parts = [];
    let rest = msg;
    const splitter = /\s*(?:;|\band then\b|\bthen\b|,?\s+and)\s+(?=(?:add|remove|delete|change|set|update|move|rename|replace|undo|capitalize)\b)/i;
    let guard = 0;
    while (guard++ < 5) {
      const m = rest.match(splitter);
      if (!m || m.index === 0) break;
      const left = rest.slice(0, m.index).trim();
      // Do not split a single field value: "my location is Bengaluru and India"
      if (/^(?:my )?(?:location|city|address|summary|name|title) is [^,]+$/i.test(left) && !/^(?:add|remove|change|set|update|move|rename|replace)\b/i.test(rest.slice(m.index + m[0].length))) break;
      parts.push(left);
      rest = rest.slice(m.index + m[0].length).trim();
    }
    parts.push(rest);
    return parts.filter(Boolean);
  }
  function applyCommand(resumeData, message, context) {
    const orig = resumeData || {};
    const raw = String(message == null ? '' : message).trim();
    if (!raw) return { ...fail(orig, 'Tell me what to fix, or type "help" for examples.'), context: context || {} };
    const parts = splitCompound(preprocess(raw, orig));
    if (parts.length <= 1) {
      const result = applySingle(orig, raw, context);
      return { ...result, context: nextContext(context, result) };
    }
    let data = orig;
    let ctx = context || {};
    const replies = [];
    let anyChanged = false;
    for (const part of parts) {
      const result = applySingle(data, part, ctx);
      if (!result.ok) {
        return {
          ok: false, changed: false, data: orig, unknown: !!result.unknown, context: ctx,
          reply: `I stopped at "${part}" — ${result.reply.replace(/^I could not work that one out locally, so nothing changed yet\.$/, 'I could not work that part out.')} Nothing was changed, so we do not end up half-done.`
        };
      }
      if (result.intent === 'undo') {
        return { ...result, data: orig, context: ctx, reply: 'Undo works on its own — just say "undo". Nothing changed.' };
      }
      data = result.data;
      anyChanged = anyChanged || result.changed;
      ctx = nextContext(ctx, result);
      if (result.reply) replies.push(result.reply.replace(/^Done — /, ''));
    }
    return {
      ok: true, changed: anyChanged, data: anyChanged ? data : orig, context: ctx,
      reply: replies.length > 1 ? `Done — ${replies.join(' ')}` : (replies[0] ? `Done — ${replies[0]}` : 'Done.')
    };
  }

  const api = { applyCommand, applyOperations, EXAMPLES, helpReply };
  global.ResuCraftChat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
