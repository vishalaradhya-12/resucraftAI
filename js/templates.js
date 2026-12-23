/**
 * Resume Template Rendering System
 * Supports 4 aesthetic, ATS-compliant formats with live keyword highlighting & real-time sync
 */

class ResumeTemplates {
  constructor() {
    this.currentTemplate = 'classic-ats';
    // Default heading accent is ALWAYS Executive Black for ATS gold standard
    let savedTheme = 'black';
    try {
      const stored = localStorage.getItem('resucraft_color_theme');
      if (stored && stored !== 'indigo') {
        savedTheme = stored;
      }
    } catch(e) {}
    this.colorTheme = ['black', 'monochrome', 'navy', 'indigo', 'emerald', 'cyan', 'purple', 'slate'].includes(savedTheme) ? savedTheme : 'black';
    this.highlightKeywords = true;
    this.fontSize = 'medium'; // small, medium, large
    let savedFont = 'sora';
    try {
      const storedFont = localStorage.getItem('resucraft_font_family');
      if (storedFont && storedFont !== 'inter') {
        savedFont = storedFont;
      }
    } catch(e) {}
    this.fontFamily = ['sora', 'space', 'garamond', 'playfair', 'merriweather', 'inter'].includes(savedFont) ? savedFont : 'sora';
  }

  setTemplate(templateName) {
    this.currentTemplate = ['classic-ats', 'tech', 'executive', 'minimal', 'nordic'].includes(templateName) ? templateName : 'classic-ats';
  }

  setColorTheme(themeName) {
    this.colorTheme = ['black', 'monochrome', 'navy', 'indigo', 'emerald', 'cyan', 'purple', 'slate'].includes(themeName) ? themeName : 'black';
    try { localStorage.setItem('resucraft_color_theme', this.colorTheme); } catch(e) {}
  }

  setFontSize(size) {
    this.fontSize = ['small', 'medium', 'large'].includes(size) ? size : 'medium';
  }

  setFontFamily(family) {
    this.fontFamily = ['sora', 'space', 'garamond', 'playfair', 'merriweather', 'inter'].includes(family) ? family : 'sora';
    try { localStorage.setItem('resucraft_font_family', this.fontFamily); } catch(e) {}
  }

  toggleHighlight(enabled) {
    this.highlightKeywords = enabled;
  }

  // Curated tools/tech the skill ontology does not cover yet (SWE,
  // cloud, CAD/CAE). Ontology + the resume's own skills are merged in
  // at render time; this list only fills well-known gaps.
  static get TECH_TERMS() {
    return [
      'C++', 'C#', 'Java', 'Go', 'Rust', 'Kotlin', 'Swift', 'PHP', 'Ruby', 'Scala',
      'React', 'Angular', 'Vue.js', 'Node.js', 'Express', 'Django', 'Flask', 'Spring Boot',
      'Tkinter', 'Qt', 'REST', 'REST API', 'GraphQL', 'JSON', 'XML', 'IPC', 'gRPC',
      'HyperMesh', 'ANSYS', 'Abaqus', 'SolidWorks', 'CATIA', 'AutoCAD', 'FEM',
      'AWS', 'EC2', 'S3', 'RDS', 'Lambda', 'IAM', 'CloudFormation', 'Azure', 'GCP',
      'Docker', 'Kubernetes', 'Terraform', 'Jenkins', 'CI/CD', 'Git', 'GitHub', 'GitLab',
      'Linux', 'Bash', 'PowerShell', 'MySQL', 'PostgreSQL', 'MongoDB', 'Redis',
      'Kafka', 'Spark', 'Hadoop', 'Airflow', 'dbt', 'Snowflake', 'BigQuery', 'Databricks',
      'Python', 'SQL', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'Selenium', 'Pytest',
      'Unit Testing', 'Regression Testing', 'Performance Tuning', 'Microservices', 'DevOps'
    ];
  }

  // Terms from the resume's own Skills section (+ project tech), so a
  // tool the candidate actually listed gets bolded wherever it appears.
  collectResumeSkillTerms(data) {
    const terms = new Set();
    const add = (raw) => {
      String(raw || '').split(/[,;/|()]+/).forEach(part => {
        const t = part.replace(/\s+/g, ' ').trim();
        if (t.length >= 2 && t.length <= 40 && t.split(' ').length <= 4 &&
            !/^(and|the|tools|platforms|skills|core|other|etc)$/i.test(t)) terms.add(t);
      });
    };
    const skills = data && data.skills;
    if (Array.isArray(skills)) skills.forEach(add);
    else if (skills && typeof skills === 'object') Object.values(skills).flat().forEach(add);
    (data && data.projects || []).forEach(p => add(p && p.tech));
    return [...terms];
  }

  boldTermSet() {
    const terms = new Map(); // lower -> term
    const add = (t) => {
      const clean = String(t || '').replace(/\s+/g, ' ').trim();
      if (clean.length < 2 || clean.length > 45 || clean.split(' ').length > 4) return;
      if (/^(r|data|management|analytics|reporting|tools|platforms|skills|core|other)$/i.test(clean)) return;
      if (!terms.has(clean.toLowerCase())) terms.set(clean.toLowerCase(), clean);
    };
    ResumeTemplates.TECH_TERMS.forEach(add);
    try {
      const ontology = (typeof window !== 'undefined' && window.resumeEngine && window.resumeEngine.ontology) || [];
      ontology.forEach(e => {
        if (!e) return;
        add(String(e.canonical || '').replace(/\s*\([^)]*\)\s*/g, ' '));
        String(e.canonical || '').split(/\s*&\s*/).forEach(add);
        (e.aliases || []).forEach(a => { if (String(a).trim().length >= 3) add(a); });
      });
    } catch (e) { /* ontology optional */ }
    (this.resumeSkillTerms || []).forEach(add);
    return [...terms.values()].sort((a, b) => b.length - a.length);
  }

  /**
   * Auto-bolding for recruiter scans: metrics, recognised tools/skills
   * (ontology + resume's own skills + JD keywords) and short key
   * phrases in summary/bullets. Span-capped so a bullet never turns
   * into a wall of bold: max 6 spans/bullet (8 in summary), no span
   * over 8 words, bolded text at most ~40% of the line. Plain text
   * is unchanged (tags only), so ATS extraction sees identical words.
   */
  processText(text, matchedKeywords = [], context = 'bullet') {
    if (!text) return "";
    const cleanText = String(text)
      .replace(/<[^>]*>?/gm, '')
      .replace(/">/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
    if (!cleanText) return "";

    const isSummary = context === 'summary' || (context !== 'skill' && context !== false && (cleanText.length > 120 && /(experience in|speciali[sz]ing in|Skilled in)/i.test(cleanText)));
    const isSkill = context === 'skill' || context === false;
    const spans = []; // {start,end,cls,priority}
    const push = (start, end, cls, priority) => {
      if (start < 0 || end <= start) return;
      const words = cleanText.slice(start, end).trim().split(/\s+/).length;
      if (words > 8 || end - start > 70) return; // never bold a clause/line
      spans.push({ start, end, cls, priority });
    };
    const pushMatches = (regex, cls, priority, group = 0) => {
      for (const m of cleanText.matchAll(regex)) {
        const val = m[group];
        if (!val) continue;
        const start = group === 0 ? m.index : m.index + m[0].indexOf(val);
        push(start, start + val.length, cls, priority);
      }
    };

    if (!isSkill) {
      // 1. Metrics: ranges, %, currency, multipliers, counts with units.
      pushMatches(/~?\d+(?:\.\d+)?\s*[–—-]\s*\d+(?:\.\d+)?\s*%/g, 'metric-bold', 100);
      pushMatches(/(?:₹|\$|€|£)\s?[\d.,]+\s?(?:Cr|Crore|Lakh|k|K|M|B|million|billion)?\b/g, 'metric-bold', 100);
      pushMatches(/\b\d+(?:\.\d+)?\s*%/g, 'metric-bold', 100);
      pushMatches(/\b\d+(?:\.\d+)?x\b/gi, 'metric-bold', 100);
      pushMatches(/\b\d+\+?\s+(?:years?|months?)\b/gi, 'metric-bold', 95);
      pushMatches(/\b\d[\d.,]*\s?[kKmMbB]\+?\b/g, 'metric-bold', 95);
      pushMatches(/\b\d[\d.,]*\+?\s+(?:core\s+|key\s+|major\s+)?(?:SKUs?|stores?|users?|customers?|records?|transactions?|reviews?|modules?|engineers?|teams?|projects?|dashboards?|reports?|hours?|days?|weeks?|clients?|markets?|categories|products?|items?|requests?|queries|pipelines?)\b/gi, 'metric-bold', 90);

      // Short bullets: metrics only, no tool/phrase bolding noise.
      const shortBullet = !isSummary && cleanText.length < 40;
      if (!shortBullet) {
        // 2. Tools / technologies / skills (ontology + own skills).
        const terms = this.boldTermSet();
        if (terms.length) {
          const pattern = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
          // Acronyms (AWS, REST, JSON, IPC, SQL) must appear uppercase
          // in the text; proper-name tools match case-insensitively.
          const re = new RegExp(`(?<![A-Za-z0-9+#.])(?:${pattern})(?![A-Za-z0-9+#])`, 'gi');
          for (const m of cleanText.matchAll(re)) {
            const val = m[0];
            const isAcronym = /^[A-Z][A-Z0-9+#]{1,5}$/.test(val.replace(/[^A-Za-z0-9+#]/g, '')) && val === val.toUpperCase();
            const canonical = terms.find(t => t.toLowerCase() === val.toLowerCase()) || '';
            const canonicalAcronym = /^[A-Z][A-Z0-9+#]{1,5}$/.test(canonical) && canonical === canonical.toUpperCase();
            if (canonicalAcronym && !isAcronym) continue; // "rest" the word != REST
            push(m.index, m.index + val.length, 'tool-bold', 80);
          }
        }

        // 3. Short key phrases (existing domain rules, length-capped
        //    by push() so wrapped lines never bold wholesale).
        if (isSummary) {
          pushMatches(/(?:M\.?Tech|B\.?E\.?|B\.?Tech|Master of|Bachelor of)\s+in\s+[^,;.\n]+?(?=\s+and|\s+&|,\s*|\.\s*|$)/gi, 'phrase-bold', 60);
          pushMatches(/(?:Microsoft\s+)?PL-300(?:\s+certified)?|Microsoft Certified:[^,;.]+/gi, 'phrase-bold', 70);
        } else {
          // Bounded outcome phrase as one unit (stops before trailing
          // clause prepositions; word cap prevents full-line bold).
          pushMatches(/\b\d+(?:\.\d+)?%\s+(?:improvement|increase|reduction|growth|efficiency|boost|surge|gain)\s+(?:in|of)\s+[^,;.\n]+?(?=\s+(?:over|under|against|than|through|by|via|using|with|during|among|across)\b|[,.]|$)/gi, 'phrase-bold', 105);
          pushMatches(/\b(?:reducing delays|preventing stockouts|eliminating bottlenecks|zero regressions|zero configuration failures)\b/gi, 'phrase-bold', 55);
        }
      }
    }

    // 4. Matched JD keywords (mark + bold), counts toward the cap.
    if (this.highlightKeywords && matchedKeywords && matchedKeywords.length > 0) {
      const termSet = new Set();
      matchedKeywords.forEach(kw => {
        const term = typeof kw === 'string' ? kw : (kw && kw.term ? kw.term : '');
        if (term && term.trim().length >= 2) termSet.add(term.trim());
        if (kw && Array.isArray(kw.aliases)) kw.aliases.forEach(a => { if (a && a.length >= 2) termSet.add(a.trim()); });
      });
      const terms = [...termSet].sort((a, b) => b.length - a.length).slice(0, 45);
      if (terms.length) {
        const pattern = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        pushMatches(new RegExp(`(?<![A-Za-z0-9+#])(?:${pattern})(?![A-Za-z0-9+#])`, 'gi'), 'kw-bold', 90);
      }
    }

    // Resolve overlaps by priority (metric > JD keyword > tool >
    // phrase), then enforce density caps.
    spans.sort((a, b) => b.priority - a.priority || a.start - b.start || (b.end - b.start) - (a.end - a.start));
    const maxSpans = isSkill ? 3 : (isSummary ? 8 : 6);
    const maxBoldChars = Math.max(24, Math.floor(cleanText.length * 0.4));
    const accepted = [];
    let boldChars = 0;
    for (const s of spans) {
      if (accepted.length >= maxSpans) break;
      if (accepted.some(a => s.start < a.end && a.start < s.end)) continue;
      if (boldChars + (s.end - s.start) > maxBoldChars && accepted.length > 0) continue;
      accepted.push(s);
      boldChars += s.end - s.start;
    }
    accepted.sort((a, b) => a.start - b.start);

    let result = '';
    let pos = 0;
    for (const s of accepted) {
      result += this.escapeHtml(cleanText.slice(pos, s.start));
      const inner = this.escapeHtml(cleanText.slice(s.start, s.end));
      result += s.cls === 'kw-bold'
        ? `<strong class="kw-bold"><mark class="kw-matched">${inner}</mark></strong>`
        : `<strong class="${s.cls}">${inner}</strong>`;
      pos = s.end;
    }
    result += this.escapeHtml(cleanText.slice(pos));
    return result;
  }


  // Inline (Docs-style) formatting persistence: plain text stays the
  // source of truth in summary/bullets; summaryHtml/bulletsHtml carry
  // ONLY user bold/italic/underline. Stored HTML is re-sanitised on
  // every render, so tampered/imported data cannot inject markup.
  decodeEntities(str) {
    return String(str || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#(\d+);/g, (_, n) => { const c = Number(n); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => { const c = parseInt(n, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
      .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&');
  }

  sanitizeInlineHtml(html) {
    const allowed = { b: 'strong', strong: 'strong', i: 'em', em: 'em', u: 'u' };
    const autoClasses = /\b(?:phrase-bold|kw-bold|metric-bold|tool-bold|kw-matched)\b/;
    let out = '';
    const stack = [];
    const tokenRe = /<[^>]*>|[^<]+/g;
    let m;
    const src = String(html || '').replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1\s*>/gi, ' ');
    while ((m = tokenRe.exec(src)) !== null) {
      const tok = m[0];
      if (tok[0] !== '<') { out += this.escapeHtml(this.decodeEntities(tok)); continue; }
      const tagMatch = tok.match(/^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)([^>]*)>$/);
      if (!tagMatch) continue;
      const closing = tagMatch[1] === '/';
      const rawTag = tagMatch[2].toLowerCase();
      const attrs = tagMatch[3] || '';
      if (rawTag === 'br') { if (!closing) out += ' '; continue; }
      // Auto-generated highlight/bold markup is not user formatting:
      // unwrap it so it never becomes permanently stored.
      if (rawTag === 'mark' || autoClasses.test(attrs)) continue;
      // execCommand with styleWithCSS can emit styled spans.
      let tag = allowed[rawTag];
      if (!tag && rawTag === 'span') {
        if (/font-weight\s*:\s*(?:bold|[6-9]00)/i.test(attrs)) tag = 'strong';
        else if (/font-style\s*:\s*italic/i.test(attrs)) tag = 'em';
        else if (/text-decoration[^;]*underline/i.test(attrs)) tag = 'u';
      }
      if (!tag) continue;
      if (!closing) { out += `<${tag}>`; stack.push(tag); }
      else {
        const idx = stack.lastIndexOf(tag);
        if (idx === -1) continue;
        while (stack.length > idx) out += `</${stack.pop()}>`;
      }
    }
    while (stack.length) out += `</${stack.pop()}>`;
    return out.replace(/\s+/g, ' ').trim();
  }

  inlineHtmlText(html) {
    return this.decodeEntities(String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ').trim();
  }

  // Render user formatting when it still matches the plain text;
  // if the text was edited elsewhere (form/chat/tailor) the stale
  // HTML is ignored and normal auto-highlighting applies.
  renderRichText(text, html, matchedKeywords = [], context = 'bullet') {
    if (html) {
      const clean = this.sanitizeInlineHtml(html);
      const plain = String(text || '').replace(/\s+/g, ' ').trim();
      if (clean && /<(?:strong|em|u)>/.test(clean) && this.inlineHtmlText(clean) === plain) return clean;
    }
    return this.processText(text, matchedKeywords, context);
  }

  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    if (typeof str === 'object') {
      str = [str.name, str.issuer, str.year].filter(Boolean).join(' — ');
    }
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  formatSkillLabel(category) {
    if (typeof window !== 'undefined' && window.resumeParser && typeof window.resumeParser.formatSkillCategoryName === 'function') {
      return window.resumeParser.formatSkillCategoryName(category);
    }
    return String(category || '').trim();
  }

  formatCleanLocation(entity, rawLocation) {
    if (typeof window !== 'undefined' && window.resumeParser && typeof window.resumeParser.dedupeLocationAgainstEntity === 'function') {
      return window.resumeParser.dedupeLocationAgainstEntity(entity, rawLocation);
    }
    return String(rawLocation || '').trim();
  }

  safeUrl(rawLink) {
    const raw = String(rawLink || '').trim();
    if (!raw || /[\s<>"']/.test(raw)) return null;
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (typeof URL === 'undefined') {
      return /^https?:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:[/?#][^\s<>"']*)?$/i.test(candidate) ? candidate : null;
    }
    try {
      const url = new URL(candidate);
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) return null;
      return url.href;
    } catch (e) {
      return null;
    }
  }

  formatProjectLink(rawLink) {
    const raw = String(rawLink || '').trim();
    if (!raw || !/\.[a-z]{2,}/i.test(raw)) return null;
    const href = this.safeUrl(raw);
    if (!href) return null;
    const compact = raw.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/+$/, '');
    if (compact.length <= 36) return { href, label: compact };
    if (/github\.com/i.test(compact)) return { href, label: 'GitHub Repo ↗' };
    if (/gitlab\.com/i.test(compact)) return { href, label: 'GitLab Repo ↗' };
    if (/colab\.research/i.test(compact)) return { href, label: 'Colab Notebook ↗' };
    const hostMatch = compact.match(/^([^/]+)/);
    const host = hostMatch ? hostMatch[1] : '';
    return { href, label: (host && host.length <= 28) ? `${host} ↗` : 'Project Link ↗' };
  }

  // Project period repair at render time: resumes parsed before the
  // period field existed stored the date as role/tech (a bold line
  // under the title) or glued it onto the title. Exact-date values
  // only — real role/tech text containing a date is left alone.
  projectPeriodOnly(raw) {
    const token = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?[\\s.,/-]+\\d{4}|\\d{1,2}[/-]\\d{4}|\\d{4})';
    const re = new RegExp(`^\\(?\\s*(${token}(?:\\s*(?:[-–—]|to)\\s*(?:${token}|present|current))?)\\s*\\)?$`, 'i');
    const m = String(raw || '').trim().match(re);
    return m ? m[1].trim() : '';
  }

  normalizeProject(proj) {
    const p = proj || {};
    let name = String(p.name || '').trim();
    let role = String(p.role || '').trim();
    let tech = String(p.tech || p.techStack || '').trim();
    let period = String(p.period || p.date || p.duration || '').trim();
    for (const key of ['role', 'tech']) {
      const value = key === 'role' ? role : tech;
      const dateOnly = this.projectPeriodOnly(value);
      if (dateOnly) {
        if (!period) period = dateOnly;
        if (key === 'role') role = ''; else tech = '';
      }
    }
    const token = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?[\\s.,/-]+\\d{4}|\\d{1,2}[/-]\\d{4}|\\d{4})';
    const range = `${token}(?:\\s*(?:[-–—]|to)\\s*(?:${token}|present|current))?`;
    const trailing = name.match(new RegExp(`^(.*?)\\s*(?:\\(\\s*(${range})\\s*\\)|[|•,\\-–—:]\\s*(${range})|\\s+(${range}))$`, 'i'));
    if (trailing && !this.projectPeriodOnly(name)) {
      const cleanName = trailing[1].replace(/[|•,\-–—:\s]+$/, '').trim();
      const date = (trailing[2] || trailing[3] || trailing[4] || '').trim();
      if (date && cleanName.length >= 3 && /[A-Za-z]/.test(cleanName)) {
        name = cleanName;
        if (!period) period = date;
      }
    }
    return { ...p, name, role, tech, period };
  }

  render(resumeData, matchedKeywords = []) {
    this.resumeSkillTerms = this.collectResumeSkillTerms(resumeData);
    switch (this.currentTemplate) {
      case 'classic-ats':
        return this.renderClassicATS(resumeData, matchedKeywords);
      case 'executive':
        return this.renderExecutive(resumeData, matchedKeywords);
      case 'minimal':
        return this.renderMinimal(resumeData, matchedKeywords);
      case 'nordic':
        return this.renderNordic(resumeData, matchedKeywords);
      case 'tech':
      default:
        return this.renderTechModern(resumeData, matchedKeywords);
    }
  }

  /* ----------------- 0. CLASSIC ATS TEMPLATE (REFERENCE DESIGN) ----------------- */
  renderClassicATS(data, matchedKeywords) {
    return `
      <div class="resume-document tpl-classic-ats theme-${this.colorTheme} size-${this.fontSize} font-${this.fontFamily}" id="printable-resume">
        <!-- Centered Header -->
        <header class="classic-header">
          <h1 class="classic-name">${this.escapeHtml(data.name || "Your Name")}</h1>
          ${data.targetTitle ? `<div class="classic-title">${this.escapeHtml(data.targetTitle)}</div>` : ''}
          <div class="classic-contact-bar">
            ${data.location ? `
              <span class="classic-contact-item">
                <span>${this.escapeHtml(data.location)}</span>
              </span>
            ` : ''}
            ${data.email ? `
              <span class="classic-contact-item">
                <svg class="classic-icon" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
                <a href="mailto:${this.escapeHtml(data.email)}">${this.escapeHtml(data.email)}</a>
              </span>
            ` : ''}
            ${data.phone ? `
              <span class="classic-contact-item">
                <svg class="classic-icon" viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>
                <span>${this.escapeHtml(data.phone)}</span>
              </span>
            ` : ''}
            ${data.linkedin ? `
              <span class="classic-contact-item">
                <svg class="classic-icon" viewBox="0 0 24 24" width="13" height="13" fill="#0077b5"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.2V10.9H6.46M7.83 6.25c-.9 0-1.63.73-1.63 1.63s.73 1.63 1.63 1.63 1.63-.73 1.63-1.63-.73-1.63-1.63-1.63z"/></svg>
                <a href="${this.escapeHtml(this.safeUrl(data.linkedin) || '#')}" target="_blank" rel="noopener noreferrer">${this.escapeHtml(data.linkedin.replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//, '').replace(/\/+$/, ''))}</a>
              </span>
            ` : ''}
            ${data.github ? `
              <span class="classic-contact-item">
                <a href="${this.escapeHtml(this.safeUrl(data.github) || '#')}" target="_blank" rel="noopener noreferrer">${this.escapeHtml(data.github.replace(/^https?:\/\//, ''))}</a>
              </span>
            ` : ''}
            ${data.portfolio ? `
              <span class="classic-contact-item">
                <a href="${this.escapeHtml(this.safeUrl(data.portfolio) || '#')}" target="_blank" rel="noopener noreferrer">${this.escapeHtml(data.portfolio.replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, ''))}</a>
              </span>
            ` : ''}
          </div>
        </header>

        <!-- SUMMARY -->
        ${data.summary ? `
          <section class="classic-section">
            <h2 class="classic-section-title">SUMMARY</h2>
            <p class="classic-summary-text">${this.renderRichText(data.summary, data.summaryHtml, matchedKeywords, 'summary')}</p>
          </section>
        ` : ''}

        <!-- SKILLS -->
        ${this.renderClassicSkills(data.skills, matchedKeywords)}

        <!-- EXPERIENCE -->
        ${this.renderClassicExperience(data.experience, matchedKeywords)}

        <!-- PROJECTS -->
        ${this.renderClassicProjects(data.projects, matchedKeywords)}

        <!-- CERTIFICATIONS -->
        ${this.renderClassicCertifications(data.certifications)}

        <!-- EDUCATION -->
        ${this.renderClassicEducation(data.education)}
      </div>
    `;
  }

  renderClassicSkills(skills, matchedKeywords) {
    if (!skills) return '';
    let content = '';

    if (Array.isArray(skills)) {
      content = `<div class="classic-skill-row"><span class="classic-cat-vals">${skills.map(s => this.processText(s, matchedKeywords, false)).join(', ')}</span></div>`;
    } else {
      content = Object.entries(skills).map(([category, list]) => {
        if (!Array.isArray(list) || list.length === 0) return '';
        return `
          <div class="classic-skill-row">
            <strong class="classic-cat-name">${this.escapeHtml(this.formatSkillLabel(category))}:</strong>
            <span class="classic-cat-vals">${list.map(s => this.processText(s, matchedKeywords, false)).join(', ')}</span>
          </div>
        `;
      }).join('');
    }

    return `
      <section class="classic-section">
        <h2 class="classic-section-title">SKILLS</h2>
        <div class="classic-skills-container">${content}</div>
      </section>
    `;
  }

  renderClassicExperience(experience, matchedKeywords) {
    if (!experience || !Array.isArray(experience) || experience.length === 0) return '';

    return `
      <section class="classic-section">
        <h2 class="classic-section-title">EXPERIENCE</h2>
        ${experience.map(exp => `
          <div class="classic-exp-item">
            <div class="classic-exp-title-row">
              <strong class="classic-exp-title">${this.escapeHtml(exp.title || '')}</strong>
            </div>
            <div class="classic-exp-company-row">
              ${(() => {
                const cleanLoc = this.formatCleanLocation(exp.company, exp.location);
                const co = exp.company ? this.escapeHtml(exp.company) : '';
                const loc = cleanLoc ? (co ? `, ${this.escapeHtml(cleanLoc)}` : this.escapeHtml(cleanLoc)) : '';
                return `<span class="classic-exp-company">${co}${loc}</span>`;
              })()}
              <span class="classic-exp-period">${this.escapeHtml(exp.period || '')}</span>
            </div>
            ${exp.bullets && Array.isArray(exp.bullets) ? `
              <ul class="classic-bullets">
                ${exp.bullets.map((bullet, bi) => `
                  <li class="classic-bullet-point">${this.renderRichText(bullet, exp.bulletsHtml && exp.bulletsHtml[bi], matchedKeywords)}</li>
                `).join('')}
              </ul>
            ` : ''}
          </div>
        `).join('')}
      </section>
    `;
  }

  renderClassicProjects(projects, matchedKeywords) {
    if (!projects || !Array.isArray(projects) || projects.length === 0) return '';

    return `
      <section class="classic-section">
        <h2 class="classic-section-title">KEY PROJECTS</h2>
        ${projects.map(rawProj => {
          const proj = this.normalizeProject(rawProj);
          const linkMeta = this.formatProjectLink(proj.link);
          return `
          <div class="classic-exp-item">
            <div class="classic-exp-title-row">
              <strong class="classic-exp-title">${this.escapeHtml(proj.name || '')}</strong>
              ${(proj.period || linkMeta) ? `<span class="classic-proj-meta">${proj.period ? `<span class="classic-exp-period classic-proj-period">${this.escapeHtml(proj.period)}</span>` : ''}${linkMeta ? `<span class="classic-proj-link"><a href="${this.escapeHtml(linkMeta.href)}" title="${this.escapeHtml(linkMeta.href)}" target="_blank" rel="noopener noreferrer">${this.escapeHtml(linkMeta.label)}</a></span>` : ''}</span>` : ''}
            </div>
            ${(proj.role || proj.tech) ? `
            <div class="classic-exp-company-row">
              <span class="classic-exp-company">${this.escapeHtml(proj.role || '')}${proj.role && proj.tech ? ' &bull; ' : ''}${this.escapeHtml(proj.tech || '')}</span>
            </div>` : ''}
            ${proj.bullets && Array.isArray(proj.bullets) ? `
              <ul class="classic-bullets">
                ${proj.bullets.map((b, bi) => `
                  <li class="classic-bullet-point">${this.renderRichText(b, proj.bulletsHtml && proj.bulletsHtml[bi], matchedKeywords)}</li>
                `).join('')}
              </ul>
            ` : ''}
          </div>
        `}).join('')}
      </section>
    `;
  }

  renderClassicCertifications(certifications) {
    if (!certifications || !Array.isArray(certifications) || certifications.length === 0) return '';

    return `
      <section class="classic-section">
        <h2 class="classic-section-title">CERTIFICATIONS</h2>
        ${certifications.length === 1
          ? `<p class="classic-cert-row">${this.escapeHtml(certifications[0])}</p>`
          : `<ul class="classic-bullets">
              ${certifications.map(cert => `<li class="classic-bullet-point">${this.escapeHtml(cert)}</li>`).join('')}
            </ul>`
        }
      </section>
    `;
  }

  renderClassicEducation(education) {
    if (!education || !Array.isArray(education) || education.length === 0) return '';

    return `
      <section class="classic-section">
        <h2 class="classic-section-title">EDUCATION</h2>
        <div class="classic-edu-container">
          ${education.map(edu => {
            const cleanLoc = this.formatCleanLocation(edu.institution, edu.location);
            return `
            <div class="classic-edu-row">
              <strong>${this.escapeHtml(edu.degree || '')}</strong>${edu.institution ? ` &ndash; ${this.escapeHtml(edu.institution)}` : ''}${cleanLoc ? ` &bull; ${this.escapeHtml(cleanLoc)}` : ''}${edu.year ? ` &bull; ${this.escapeHtml(edu.year)}` : ''}
            </div>`;
          }).join('')}
        </div>
      </section>
    `;
  }

  /* ----------------- 1. TECH MODERN TEMPLATE ----------------- */
  renderTechModern(data, matchedKeywords) {
    return `
      <div class="resume-document tpl-tech theme-${this.colorTheme} size-${this.fontSize} font-${this.fontFamily}" id="printable-resume">
        <!-- Header -->
        <header class="resume-header">
          <div class="header-main">
            <h1 class="candidate-name">${this.escapeHtml(data.name || "Your Name")}</h1>
            <div class="candidate-title">${this.escapeHtml(data.targetTitle || "Software Engineer")}</div>
          </div>
          <div class="header-contact">
            ${data.email ? `<span class="contact-item"><i class="icon">✉</i> ${this.escapeHtml(data.email)}</span>` : ''}
            ${data.phone ? `<span class="contact-item"><i class="icon">📞</i> ${this.escapeHtml(data.phone)}</span>` : ''}
            ${data.location ? `<span class="contact-item"><i class="icon">📍</i> ${this.escapeHtml(data.location)}</span>` : ''}
            ${data.linkedin ? `<span class="contact-item"><i class="icon">🔗</i> ${this.escapeHtml(data.linkedin)}</span>` : ''}
            ${data.github ? `<span class="contact-item"><i class="icon">💻</i> ${this.escapeHtml(data.github)}</span>` : ''}
            ${data.portfolio ? `<span class="contact-item"><i class="icon">🌐</i> ${this.escapeHtml(data.portfolio)}</span>` : ''}
          </div>
        </header>

        <!-- Summary -->
        ${data.summary ? `
          <section class="resume-section section-summary">
            <h2 class="section-title">Professional Summary</h2>
            <p class="summary-text">${this.renderRichText(data.summary, data.summaryHtml, matchedKeywords, 'summary')}</p>
          </section>
        ` : ''}

        <!-- Skills Matrix -->
        ${this.renderSkillsSection(data.skills, matchedKeywords)}

        <!-- Experience -->
        ${this.renderExperienceSection(data.experience, matchedKeywords)}

        <!-- Projects -->
        ${this.renderProjectsSection(data.projects, matchedKeywords)}

        <!-- Education -->
        ${this.renderEducationSection(data.education)}

        <!-- Certifications -->
        ${this.renderCertificationsSection(data.certifications)}
      </div>
    `;
  }

  /* ----------------- 2. EXECUTIVE TEMPLATE ----------------- */
  renderExecutive(data, matchedKeywords) {
    return `
      <div class="resume-document tpl-executive theme-${this.colorTheme} size-${this.fontSize} font-${this.fontFamily}" id="printable-resume">
        <header class="resume-header">
          <div class="header-top-bar"></div>
          <h1 class="candidate-name">${this.escapeHtml(data.name || "Your Name")}</h1>
          <div class="candidate-title">${this.escapeHtml(data.targetTitle || "Executive Leader")}</div>
          <div class="header-contact">
            ${[data.email, data.phone, data.location, data.linkedin, data.portfolio].filter(Boolean).map(item => `<span>${this.escapeHtml(item)}</span>`).join(' &bull; ')}
          </div>
        </header>

        ${data.summary ? `
          <section class="resume-section section-summary">
            <h2 class="section-title">Executive Profile</h2>
            <p class="summary-text">${this.renderRichText(data.summary, data.summaryHtml, matchedKeywords, 'summary')}</p>
          </section>
        ` : ''}

        ${this.renderExperienceSection(data.experience, matchedKeywords, "Professional Experience & Leadership")}
        ${this.renderSkillsSection(data.skills, matchedKeywords, "Core Competencies & Strategic Capabilities")}
        ${this.renderProjectsSection(data.projects, matchedKeywords, "Key Initiatives & Strategic Deliverables")}
        ${this.renderEducationSection(data.education)}
        ${this.renderCertificationsSection(data.certifications)}
      </div>
    `;
  }

  /* ----------------- 3. HARVARD / MINIMAL TEMPLATE ----------------- */
  renderMinimal(data, matchedKeywords) {
    return `
      <div class="resume-document tpl-minimal theme-${this.colorTheme} size-${this.fontSize} font-${this.fontFamily}" id="printable-resume">
        <header class="resume-header text-center">
          <h1 class="candidate-name">${this.escapeHtml(data.name || "Your Name")}</h1>
          <div class="header-contact">
            ${[data.location, data.phone, data.email, data.linkedin, data.github].filter(Boolean).map(item => `<span>${this.escapeHtml(item)}</span>`).join(' | ')}
          </div>
        </header>

        ${data.summary ? `
          <section class="resume-section">
            <h2 class="section-title">STATEMENT</h2>
            <p class="summary-text">${this.renderRichText(data.summary, data.summaryHtml, matchedKeywords, 'summary')}</p>
          </section>
        ` : ''}

        ${this.renderExperienceSection(data.experience, matchedKeywords, "WORK EXPERIENCE")}
        ${this.renderSkillsSection(data.skills, matchedKeywords, "TECHNICAL & PROFESSIONAL SKILLS")}
        ${this.renderProjectsSection(data.projects, matchedKeywords, "SELECTED PROJECTS")}
        ${this.renderEducationSection(data.education, "EDUCATION")}
        ${this.renderCertificationsSection(data.certifications, "HONORS & CERTIFICATIONS")}
      </div>
    `;
  }

  /* ----------------- 4. NORDIC CLEAN TEMPLATE ----------------- */
  renderNordic(data, matchedKeywords) {
    return `
      <div class="resume-document tpl-nordic theme-${this.colorTheme} size-${this.fontSize} font-${this.fontFamily}" id="printable-resume">
        <div class="nordic-layout">
          <!-- Sidebar -->
          <aside class="nordic-sidebar">
            <h1 class="candidate-name">${this.escapeHtml(data.name || "Your Name")}</h1>
            <div class="candidate-title">${this.escapeHtml(data.targetTitle || "Senior Specialist")}</div>

            <div class="sidebar-block contact-block">
              <h3 class="sidebar-heading">Contact</h3>
              ${data.email ? `<div>${this.escapeHtml(data.email)}</div>` : ''}
              ${data.phone ? `<div>${this.escapeHtml(data.phone)}</div>` : ''}
              ${data.location ? `<div>${this.escapeHtml(data.location)}</div>` : ''}
              ${data.linkedin ? `<div>${this.escapeHtml(data.linkedin)}</div>` : ''}
              ${data.github ? `<div>${this.escapeHtml(data.github)}</div>` : ''}
            </div>

            ${this.renderNordicSkills(data.skills, matchedKeywords)}
            ${this.renderEducationSection(data.education, "Education", true)}
            ${this.renderCertificationsSection(data.certifications, "Certifications", true)}
          </aside>

          <!-- Main Content -->
          <main class="nordic-main">
            ${data.summary ? `
              <section class="resume-section">
                <h2 class="section-title">About Me</h2>
                <p class="summary-text">${this.renderRichText(data.summary, data.summaryHtml, matchedKeywords, 'summary')}</p>
              </section>
            ` : ''}

            ${this.renderExperienceSection(data.experience, matchedKeywords, "Experience")}
            ${this.renderProjectsSection(data.projects, matchedKeywords, "Key Projects")}
          </main>
        </div>
      </div>
    `;
  }

  /* ----------------- SUB-SECTION RENDERERS ----------------- */
  renderSkillsSection(skills, matchedKeywords, title = "Technical Skills") {
    if (!skills) return '';
    let content = '';

    if (Array.isArray(skills)) {
      content = `<div class="skills-tag-cloud">${skills.map(s => `<span class="skill-pill">${this.processText(s, matchedKeywords, false)}</span>`).join('')}</div>`;
    } else {
      content = Object.entries(skills).map(([category, list]) => {
        if (!Array.isArray(list) || list.length === 0) return '';
        return `
          <div class="skill-category-row">
            <strong class="category-name">${this.escapeHtml(this.formatSkillLabel(category))}:</strong>
            <span class="category-skills">${list.map(s => this.processText(s, matchedKeywords, false)).join(', ')}</span>
          </div>
        `;
      }).join('');
    }

    return `
      <section class="resume-section section-skills">
        <h2 class="section-title">${this.escapeHtml(title)}</h2>
        <div class="skills-container">${content}</div>
      </section>
    `;
  }

  renderNordicSkills(skills, matchedKeywords) {
    if (!skills) return '';
    let items = [];
    if (Array.isArray(skills)) {
      items = skills;
    } else {
      Object.values(skills).forEach(arr => {
        if (Array.isArray(arr)) items.push(...arr);
      });
    }

    return `
      <div class="sidebar-block">
        <h3 class="sidebar-heading">Skills</h3>
        <div class="nordic-skill-pills">
          ${items.map(s => `<span class="nordic-pill">${this.processText(s, matchedKeywords, false)}</span>`).join('')}
        </div>
      </div>
    `;
  }

  renderExperienceSection(experience, matchedKeywords, title = "Work Experience") {
    if (!experience || !Array.isArray(experience) || experience.length === 0) return '';

    return `
      <section class="resume-section section-experience">
        <h2 class="section-title">${this.escapeHtml(title)}</h2>
        ${experience.map(exp => `
          <div class="exp-item">
            <div class="exp-header">
              <div class="exp-title-role">
                <span class="exp-role">${this.escapeHtml(exp.title || "")}</span>
                <span class="exp-company">${exp.company ? `@ ${this.escapeHtml(exp.company)}` : ''}</span>
              </div>
              <div class="exp-meta">
                <span class="exp-period">${this.escapeHtml(exp.period || "")}</span>
                ${(() => {
                  const cleanLoc = this.formatCleanLocation(exp.company, exp.location);
                  return cleanLoc ? `<span class="exp-location"> &bull; ${this.escapeHtml(cleanLoc)}</span>` : '';
                })()}
              </div>
            </div>
            ${exp.bullets && Array.isArray(exp.bullets) ? `
              <ul class="exp-bullets">
                ${exp.bullets.map((bullet, bi) => `
                  <li class="bullet-point">${this.renderRichText(bullet, exp.bulletsHtml && exp.bulletsHtml[bi], matchedKeywords)}</li>
                `).join('')}
              </ul>
            ` : ''}
          </div>
        `).join('')}
      </section>
    `;
  }

  renderProjectsSection(projects, matchedKeywords, title = "Projects & Engineering Initiatives") {
    if (!projects || !Array.isArray(projects) || projects.length === 0) return '';

    return `
      <section class="resume-section section-projects">
        <h2 class="section-title">${this.escapeHtml(title)}</h2>
        ${projects.map(rawProj => {
          const proj = this.normalizeProject(rawProj);
          const linkMeta = this.formatProjectLink(proj.link);
          return `
          <div class="proj-item">
            <div class="proj-header">
              <div class="proj-title-role">
                <strong class="proj-name">${this.escapeHtml(proj.name || "")}</strong>
                ${proj.role ? `<span class="proj-role"> &bull; <em>${this.escapeHtml(proj.role)}</em></span>` : ''}
              </div>
              ${(proj.period || linkMeta) ? `
                <div class="proj-meta">
                  ${proj.period ? `<span class="proj-period">${this.escapeHtml(proj.period)}</span>` : ''}
                  ${linkMeta ? `<a href="${this.escapeHtml(linkMeta.href)}" title="${this.escapeHtml(linkMeta.href)}" target="_blank" rel="noopener noreferrer" class="proj-link">${this.escapeHtml(linkMeta.label)}</a>` : ''}
                </div>
              ` : ''}
            </div>
            ${proj.tech ? `
              <div class="proj-tech-row">
                <span class="proj-tech-label">Tech Stack:</span>
                <span class="proj-tech-list">${this.processText(proj.tech, matchedKeywords)}</span>
              </div>
            ` : ''}
            ${proj.bullets && Array.isArray(proj.bullets) ? `
              <ul class="proj-bullets">
                ${proj.bullets.map((bullet, bi) => `
                  <li class="bullet-point">${this.renderRichText(bullet, proj.bulletsHtml && proj.bulletsHtml[bi], matchedKeywords)}</li>
                `).join('')}
              </ul>
            ` : ''}
          </div>
        `}).join('')}
      </section>
    `;
  }

  renderEducationSection(education, title = "Education", isSidebar = false) {
    if (!education || !Array.isArray(education) || education.length === 0) return '';

    return `
      <section class="resume-section section-education ${isSidebar ? 'sidebar-block' : ''}">
        <${isSidebar ? 'h3 class="sidebar-heading"' : 'h2 class="section-title"'}>${this.escapeHtml(title)}</${isSidebar ? 'h3' : 'h2'}>
        ${education.map(edu => {
          const cleanLoc = this.formatCleanLocation(edu.institution, edu.location);
          return `
          <div class="edu-item">
            <div class="edu-header">
              <strong class="edu-degree">${this.escapeHtml(edu.degree || "")}</strong>
              ${edu.year ? `<span class="edu-year">${this.escapeHtml(edu.year)}</span>` : ''}
            </div>
            <div class="edu-inst">${this.escapeHtml(edu.institution || "")}${cleanLoc ? ` &bull; ${this.escapeHtml(cleanLoc)}` : ''}</div>
            ${edu.details ? `<div class="edu-details">${this.escapeHtml(edu.details)}</div>` : ''}
          </div>`;
        }).join('')}
      </section>
    `;
  }

  renderCertificationsSection(certifications, title = "Certifications", isSidebar = false) {
    if (!certifications || !Array.isArray(certifications) || certifications.length === 0) return '';

    return `
      <section class="resume-section section-certifications ${isSidebar ? 'sidebar-block' : ''}">
        <${isSidebar ? 'h3 class="sidebar-heading"' : 'h2 class="section-title"'}>${this.escapeHtml(title)}</${isSidebar ? 'h3' : 'h2'}>
        <ul class="cert-list">
          ${certifications.map(cert => `
            <li class="cert-item">${this.escapeHtml(cert)}</li>
          `).join('')}
        </ul>
      </section>
    `;
  }
}

// Global instance
window.resumeTemplates = new ResumeTemplates();
