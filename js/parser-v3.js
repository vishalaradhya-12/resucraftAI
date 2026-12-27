/*
 * ResuCraft Parser V3 — deterministic ATS resume parser.
 * Pipeline: layout/text -> line model -> column segmentation ->
 * section segmentation -> per-section state machines ->
 * grounding validator/sanitizer -> scored candidate selection.
 */
(function (global) {
  'use strict';
  const clean = s => String(s == null ? '' : s).replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&ndash;/gi,'–').replace(/&mdash;/gi,'—').replace(/&bull;/gi,'•').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/[█▓▒░■□●○]{2,}/g,' ').replace(/([A-Za-z])\uFFFD([A-Za-z])/g, '$1-$2').replace(/[\uFFFD]/g, '').replace(/[ \t]+/g, ' ').trim();
  const norm = s => clean(s).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = s => new Set(norm(s).split(/\s+/).filter(w => w.length >= 2));
  const overlap = (a, b) => { const A=tokens(a),B=tokens(b); if(!A.size||!B.size)return 0; let h=0; for(const w of A)if(B.has(w))h++; return h/Math.min(A.size,B.size); };
  const groundingRatio = (v, src) => { const t=tokens(v); if(!t.size)return 1; let h=0; for(const w of t)if(src.has(w))h++; return h/t.size; };
  const dedupeStrings = list => { const out=[]; for(const raw of list||[]){ const text=clean(raw); if(!text)continue; const n=norm(text); const i=out.findIndex(x=>{const xn=norm(x); const minTokens=Math.min(tokens(x).size,tokens(text).size); return xn===n||(Math.min(xn.length,n.length)>=10&&(xn.includes(n)||n.includes(xn)))||(minTokens>=4&&overlap(x,text)>=0.9);}); if(i===-1)out.push(text); else if(text.length>out[i].length&&overlap(out[i],text)>=0.75)out[i]=text; } return out; };
  const isUpper = s => { const l=String(s||'').replace(/[^A-Za-z]/g,''); return l.length>=3&&l===l.toUpperCase(); };
  const collapseTracked = s => { const t=clean(s); return /^(?:[A-Z]\s+){2,}[A-Z](?:\s{2,}(?:[A-Z]\s+)*[A-Z])*$/.test(t) ? t.split(/\s{2,}/).map(w=>w.replace(/\s+/g,'')).join(' ') : t; };

  const HEADINGS = [
    ['contact', /^(contact( details| info| information)?|personal details|personal information)$/i],
    ['summary', /^((professional|executive|career|profile|personal)\s+)?(summary|profile summary|executive profile|profile|statement|objective|career objective|career overview|professional overview|career snapshot|summary of qualifications|about me|about|highlights|career highlights|bio|overview)$/i],
    ['skills', /^((technical|core|key|functional)\s+)?(skills|skill set|technologies|tools|tech stack|technical stack|competencies|proficiencies|expertise|areas of expertise|skills summary|summary of skills)(\s*(&|and|\/)\s*(tools|technologies|skills|competencies|expertise|abilities))?$/i],
    ['languages', /^(languages|languages known|spoken languages)$/i],
    ['experience', /^((work|professional|employment|relevant|industry)\s+)?(experience|employment|employment history|career history|work history|professional background|internships?(\s*(&|and)\s*(training|experience))?|experience\s*(&|and)\s*internships?)$/i],
    ['projects', /^((key|selected|technical|featured|personal|academic|major|capstone|independent)\s+)?projects?( undertaken)?(\s*(&|and|\/)\s*(virtual experience|research|case studies|publications|initiatives|experience))?( work)?$/i],
    ['education', /^(education|education details|academic (background|details|profile|credentials|qualifications?|history)|academics|educational qualifications?|qualifications|scholastic record|education\s*(&|and)\s*training)$/i],
    ['certifications', /^(certifications?|certificates?|courses?|training|licen[cs]es?|credentials|achievements?|accomplishments?|key achievements?|honors?|awards?|publications?)(\s*(&|and|\/)\s*(short courses|courses|training|licen[cs]es?|awards?|certifications?|certificates?|achievements?|honors?|publications?))*$/i],
    ['other', /^(areas of interest|interests|hobbies|extracurricular( activities)?|declaration|references|strengths|key strengths|volunteering|volunteer experience)$/i]
  ];
  const SPACELESS = [
    ['contact', /^contact(details|info|information)?$/i],
    ['summary', /^(professional|executive|career|profile|personal)?(summary|profilesummary|profile|objective|careerobjective|aboutme)$/i],
    ['skills', /^(technical|core|key|functional)?(skills|skillset|technologies|tools|techstack|competencies|expertise|skillsummary|keyskills|technicalskills|coreskills)$/i],
    ['languages', /^languages(known)?$/i],
    ['experience', /^(work|professional|employment|relevant|industry)?(experience|workexperience|professionalexperience|employmenthistory|internships?)$/i],
    ['projects', /^(key|selected|technical|featured|personal|academic|major|capstone)?projects?$/i],
    ['education', /^(education|academicbackground|academics|qualifications)$/i],
    ['certifications', /^(certifications?|certificates?|courses?|achievements?|honors?|awards?)$/i],
    ['other', /^(areasofinterest|interests|hobbies|declaration|references|strengths|volunteering)$/i]
  ];
  function classifyHeading(rawLine) {
    if (!rawLine) return null;
    const line = typeof rawLine === 'string' ? { text: rawLine } : rawLine;
    const text = collapseTracked(clean(line.text).replace(/^[^A-Za-z0-9+#]+/, '').replace(/[^A-Za-z0-9+#)]+$/, ''));
    if (!text || text.length > 65) return null;
    for (const [k, re] of HEADINGS) if (re.test(text)) return k;
    const sp = text.replace(/\s+/g, '');
    if (sp.length >= 5 && sp.length <= 32) for (const [k, re] of SPACELESS) if (re.test(sp)) return k;
    return null;
  }
  const headingScore = line => { if (!classifyHeading(line)) return 0; let s=10; if(isUpper(line.text))s+=3; if((line.fontSize||0)>=11)s+=2; if(/bold/i.test(line.font||''))s+=2; return s; };

  function textToLines(text) {
    return String(text||'').replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n')
      .map((raw,i)=>({text:clean(raw.replace(/^[-_=─━]{3,}$/,'')),raw,x:0,y:i*14,width:0,fontSize:0,font:'',page:1,column:'main',order:i}))
      .filter(l=>l.text&&/[A-Za-z0-9@]/.test(l.text));
  }
  function segmentLayout(layout, fallbackText) {
    const pages=(layout&&layout.pages)||[];
    if(!pages.length)return textToLines(fallbackText);
    const out=[]; let order=0;
    for(const page of pages){
      const width=page.width||612;
      const blocks=(page.blocks||[]).filter(b=>clean(b.text)).map(b=>({text:clean(b.text),raw:b.text,x:b.x||0,y:b.y||0,width:b.width||0,fontSize:b.fontSize||0,font:(b.fonts||[]).join(' '),page:page.page||1,column:'main',order:order++})).sort((a,b)=>a.y-b.y||a.x-b.x);
      if(!blocks.length)continue;
      const headerCut=Math.max(80,(page.height||792)*0.13);
      // Detect the actual column gutter from block x-starts instead of a
      // fixed 38% threshold: real sidebars end anywhere from ~28% to ~45%
      // of page width, and a fixed cut interleaves the columns.
      const starts=[...new Set(blocks.map(b=>Math.round(b.x)))].sort((a,b)=>a-b);
      let bestSplit=null;
      for(let i=0;i<starts.length-1;i++){
        const split=(starts[i]+starts[i+1])/2;
        if(split<width*0.15||split>width*0.65||starts[i+1]-starts[i]<45)continue;
        const left=blocks.filter(b=>b.x<split), right=blocks.filter(b=>b.x>=split);
        if(left.length<4||right.length<4)continue;
        const leftHeadings=left.filter(b=>classifyHeading(b)).length;
        const rightHeadings=right.filter(b=>classifyHeading(b)).length;
        if(!leftHeadings||!rightHeadings)continue;
        const crossing=blocks.filter(b=>b.x<split&&b.x+(b.width||0)>starts[i+1]-8).length;
        if(crossing>Math.max(3,blocks.length*0.25))continue;
        const score=(leftHeadings+rightHeadings)*12+Math.min(left.length,right.length)-crossing*5-Math.abs(split-width*0.35)/12;
        if(!bestSplit||score>bestSplit.score)bestSplit={split,left,right,score};
      }
      if(bestSplit){
        const columns=[bestSplit.left,bestSplit.right].map(col=>[...col].sort((a,b)=>a.y-b.y||a.x-b.x));
        const mainIdx=columns.findIndex(col=>col.some(b=>classifyHeading(b)==='experience'));
        const main=columns[mainIdx>=0?mainIdx:1], sidebar=columns[mainIdx===0?1:0];
        const splitHeader=col=>{
          const firstHeading=col.findIndex(b=>classifyHeading(b));
          if(firstHeading<=0||col[firstHeading].y>(page.height||792)*0.4)return {header:[],body:col};
          return {header:col.slice(0,firstHeading),body:col.slice(firstHeading)};
        };
        const mainParts=splitHeader(main), sidebarParts=splitHeader(sidebar);
        const header=[...mainParts.header,...sidebarParts.header];
        header.forEach(b=>b.column='header');
        mainParts.body.forEach(b=>b.column='main');
        sidebarParts.body.forEach(b=>b.column='sidebar');
        out.push(...header,...mainParts.body,...sidebarParts.body);
      } else {
        const header=blocks.filter(b=>b.y<headerCut), body=blocks.filter(b=>b.y>=headerCut);
        header.forEach(b=>b.column='header'); body.forEach(b=>b.column='main');
        out.push(...header,...body);
      }
      for(const link of page.links||[])out.push({text:link,raw:link,x:0,y:9999,width:0,fontSize:0,font:'',page:page.page||1,column:'main',order:order++});
    }
    return out.length?out:textToLines(fallbackText);
  }
  const layoutToOrderedText=(layout,fallbackText='')=>segmentLayout(layout,fallbackText).map(l=>l.text).join('\n')||fallbackText;

  function splitSections(lines){
    const sections={header:[]}; let current='header';
    for(const line of lines){
      const key=classifyHeading(line);
      if(key&&headingScore(line)>=10){current=key; if(!sections[current])sections[current]=[]; continue;}
      if(!sections[current])sections[current]=[];
      sections[current].push(line);
    }
    return sections;
  }

  const EMAIL_RE=/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/;
  const PHONE_RE=/(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s.-]?\d{3,5}[\s.-]?\d{4,5}|\d{10}|\d{5}[\s-]?\d{5})/;
  const ROLE_RE=/\b(analyst|engineer|developer|manager|director|architect|scientist|consultant|specialist|designer|officer|executive|pharmacist|accountant|auditor|administrator|coordinator|intern|trainee|lead|leader|head|chief|associate|assistant|nurse|teacher|professor|lecturer|vp|vice president|president|partner|principal|founder|owner|supervisor|technician|therapist|surgeon|physician|lawyer|attorney|editor|writer|producer|planner|strategist|representative|recruiter|controller|governance|sponsor)\b/i;
  const COMPANY_RE=/\b(engineering|technologies|technology|solutions|systems|labs|laboratories|company|corp|corporation|inc|ltd|llc|pvt|private|limited|group|services|consulting|industries|bank|hospital|university|institute)\b/i;

  function extractContacts(lines,labelled){
    const out={...(labelled||{})}; const text=lines.map(l=>l.text).join('\n');
    if(!out.email)out.email=(text.match(EMAIL_RE)||[])[1]||'';
    if(!out.phone){const m=text.match(PHONE_RE); if(m&&m[0].replace(/\D/g,'').length>=7)out.phone=clean(m[0]);}
    const li=text.match(/linkedin\.com\/in\/([A-Za-z0-9_.-]+)/i); if(!out.linkedin&&li)out.linkedin='linkedin.com/in/'+li[1].replace(/\/+$/,'');
    const gh=text.match(/github\.com\/([A-Za-z0-9_.-]+)/i); if(!out.github&&gh)out.github='github.com/'+gh[1].replace(/\/+$/,'');
    if(!out.location){ for(const line of lines.slice(0,12)){ for(const part of line.text.split(/[|•]/).map(clean)){ if(/^[A-Za-z. ]{2,28},\s*[A-Za-z. ]{2,28}$/.test(part)&&!EMAIL_RE.test(part)&&!ROLE_RE.test(part)){out.location=part;break;} } if(out.location)break; } }
    return out;
  }
  function scoreNameCandidate(line,index){
    const text=clean(line.text);
    if(!text||text.length<3||text.length>48)return -100;
    if(EMAIL_RE.test(text)||PHONE_RE.test(text)||/https?:|www\.|\d{4}/.test(text))return -100;
    if(classifyHeading(line))return -100;
    if(/^(phone|mobile|email|address|location|linkedin|github|portfolio|website|contact|summary|profile|resume|cv)$/i.test(text))return -100;
    if(/\b(street|road|avenue|cross|nagar|layout|extension)\b/i.test(text))return -100;
    const words=text.split(/\s+/); if(words.length>6)return -100;
    let s=0;
    if(index===0)s+=30; else if(index<3)s+=18; else if(index<6)s+=8;
    if(words.length>=2&&words.length<=4)s+=18;
    if(isUpper(text))s+=10;
    if((line.fontSize||0)>=14)s+=14;
    if(/bold/i.test(line.font||''))s+=6;
    if(ROLE_RE.test(text)&&words.length<=4)s-=35;
    if(COMPANY_RE.test(text))s-=25;
    if(/[,|:]/.test(text))s-=20;
    if(/^[A-Z][a-z]+(?:\s+[A-Z][a-zA-Z.'-]+){1,3}$/.test(text))s+=12;
    return s;
  }
  function parseHeader(lines,labelled){
    const contacts=extractContacts(lines,labelled);
    let name=contacts.name||'', targetTitle='';
    for(const line of lines.slice(0,4)){
      const parts=line.text.split(/\s+[-–—|]\s+/).map(clean).filter(Boolean);
      if(parts.length===2&&scoreNameCandidate({text:parts[0]},0)>20&&ROLE_RE.test(parts[1])){ if(!name)name=parts[0]; targetTitle=parts[1]; break; }
    }
    if(!name){ let best=null; lines.slice(0,8).forEach((line,i)=>{const s=scoreNameCandidate(line,i); if(!best||s>best.score)best={text:clean(line.text),score:s};}); if(best&&best.score>15)name=best.text; }
    if(!targetTitle){ for(const line of lines.slice(0,8)){ const t=clean(line.text); if(t&&t!==name&&t.length<=70&&ROLE_RE.test(t)&&!EMAIL_RE.test(t)&&!classifyHeading(line)&&!COMPANY_RE.test(t)){targetTitle=t.replace(/\s*[|•].*$/,'').trim();break;} } }
    return {name,targetTitle,...contacts};
  }

  const BULLET_RE=/^[•·▪◦●○\-–—*]\s+/;
  const isBullet=t=>BULLET_RE.test(clean(t));
  const stripBullet=t=>clean(t).replace(BULLET_RE,'');
  function appendWrapped(list,text){ const t=clean(text); if(!t)return; if(list.length&&(/^[a-z0-9(]/.test(t)||/^(and|or|with|to|for|in|on|by)\b/i.test(t)))list[list.length-1]=clean(list[list.length-1]+' '+t); else list.push(t); }

  const MONTH='(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
  const DATE_RANGE_RE=new RegExp(`\\b(${MONTH}\\.?\\s*\\/?\\s*\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})\\s*[-–—]\\s*(present|current|${MONTH}\\.?\\s*\\/?\\s*\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})\\b`,'i');
  const normalizePeriod=s=>clean(s).replace(new RegExp(`\\b(${MONTH})\\s*\\/\\s*(\\d{4})`,'gi'),'$1 $2');

  function parseExperience(lines){
    const roles=[]; let current=null; const pending=[];
    const ensure=()=>{ if(!current){current={title:'',company:'',location:'',period:'',bullets:[]};roles.push(current);} return current; };
    const assignHeader=(role,text)=>{ if(/^\(client:/i.test(text))return;
      const parts=text.split(/\s*[|•]\s*/).map(clean).filter(Boolean);
      for(const part of parts){
        if(text.includes('||')&&COMPANY_RE.test(part)&&!role.company&&!/\b(analyst|manager|developer|director|architect|scientist|consultant|specialist|officer|executive|intern)\b/i.test(part)){const [company,...rest]=part.split(/\s*,\s*/);role.company=clean(company);if(rest.length&&!role.location)role.location=clean(rest.join(', '));}
        else if(ROLE_RE.test(part)&&(!role.title||/^(bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|kolkata)$/i.test(role.title))){if(role.title&&!role.location)role.location=role.title;role.title=part;}
        else if(!role.company){ const [company,...rest]=part.split(/\s*,\s*/); role.company=clean(company); if(rest.length&&!role.location)role.location=clean(rest.join(', ')); }
        else if(ROLE_RE.test(part)&&COMPANY_RE.test(role.title||'')&&!role.company){role.company=role.title;role.title=part;} else if(!role.title)role.title=part;
      }
    };
    const assignPending=role=>{ for(const t of pending.splice(0))assignHeader(role,t); };
    for(const line of lines){
      const text=clean(line.text); if(!text)continue;
      const dateMatch=text.match(DATE_RANGE_RE);
      if(isBullet(text)){ const role=ensure(); if(!role.title&&!role.company)assignPending(role); appendWrapped(role.bullets,stripBullet(text)); continue; }
      if(dateMatch){
        const before=clean(text.slice(0,dateMatch.index).replace(/[|•,\-–—\s]+$/,''));
        const period=normalizePeriod(dateMatch[0]);
        // Company/date stub after bullets belongs to current role; never a new entry.
        if(current&&current.bullets.length&&(!current.company||!current.period)){
          if(before&&!current.company)assignHeader(current,before);
          if(!current.period)current.period=period;
          continue;
        }
        if(current&&current.bullets.length&&current.period)current=null;
        const role=ensure(); assignPending(role);
        if(before)assignHeader(role,before);
        role.period=period; continue;
      }
      // PDF text extraction often drops bullet glyphs. A full sentence
      // after a complete role header is a bullet, not the next header.
      if(current&&current.period&&(current.title||current.company)&&text.length>=45&&/[.!?]$/.test(text)&&text.split(/\s+/).length>=6&&!classifyHeading(text)){appendWrapped(current.bullets,text);continue;}
      if(current&&current.period&&current.title&&current.company&&(line.x>265||current.bullets.length)&&/^(extracted|enabled|built|analyzed|led|created|developed|implemented|managed|delivered|improved|reduced|increased|[a-z])\b/i.test(text)&&!/^(academic project|key projects|certification|education|skills)$/i.test(text)) {appendWrapped(current.bullets,text);continue;}
      if(current&&current.period&&(current.title||current.company)&&text.length>55&&/[.!]$/.test(text)&&/^(extracted|enabled|built|analyzed|defined|monitored|translated|wrote|conducted|partnered|collaborated|developed|performed|presented|acted|led|created|designed|implemented|managed|delivered|improved|reduced|increased)\b/i.test(text)){appendWrapped(current.bullets,text);continue;}
      if(current&&current.bullets.length){
        if(/^[a-z0-9(]/.test(text)){appendWrapped(current.bullets,text);continue;}
        if(COMPANY_RE.test(text)&&!current.company){assignHeader(current,text);continue;}
        current=null; pending.push(text); continue;
      }
      if(current&&!current.bullets.length){ assignHeader(current,text); continue; }
      pending.push(text);
    }
    if(pending.length&&roles.length)assignPending(roles[roles.length-1]);
    return roles.map(r=>({...r,bullets:dedupeStrings(r.bullets)})).filter(r=>(r.title||r.company)&&!/^(email|phone|contact|address)$/i.test(r.title||''));
  }

  const INTEREST_RE=/^(areas of interest|analyze large datasets|data analysis and exploration|statistical knowledge|creating dashboards and reports)\b/i;
  const FRAGMENT_RE=/^(here|this|the dashboard|types such|it|they|these|those)\b/i;
  // Bare-domain links (github.com/user/repo) count as links, not title text.
  const PROJECT_URL_RE=/(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org|[a-z0-9][a-z0-9-]*\.(?:com|io|dev|app|tech|net|org|ai|co))(?:\/[^\s|•]*)?/i;
  const PROJECT_ACTION_RE=/^(architected|engineered|built|designed|developed|implemented|created|optimized|optimised|led|automated|integrated|deployed|analyzed|analysed|improved|reduced|increased|delivered|managed|spearheaded|leveraged|utilized|utilised|generated|evaluated|streamlined|enabled|executed|formulated|constructed|performed|processed|visualized|visualised|conducted|completed|applied|identified|uncovered|trained|scaled|resolved|extracted|documented|tracked)\b/i;
  const PROJECT_DATE_TOKEN='(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?[\\s.,/-]+\\d{4}|\\d{1,2}[/-]\\d{4}|\\d{4})';
  const PROJECT_PERIOD_RE=new RegExp(`^\\(?\\s*(${PROJECT_DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*(?:${PROJECT_DATE_TOKEN}|present|current))?)\\s*\\)?$`,'i');
  const PROJECT_TRAILING_PERIOD_RE=new RegExp(`^(.*?)\\s*(?:\\(\\s*(${PROJECT_DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*(?:${PROJECT_DATE_TOKEN}|present|current))?)\\s*\\)|[|•,\\-–—:]\\s*(${PROJECT_DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*(?:${PROJECT_DATE_TOKEN}|present|current))?)|\\s+(${PROJECT_DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*(?:${PROJECT_DATE_TOKEN}|present|current))?))$`,'i');
  const projectPeriodOnly=s=>{const m=clean(s).match(PROJECT_PERIOD_RE);return m?clean(m[1]):'';};
  // Split a trailing date off a project title ("Superstore - Sales
  // Analysis 07/2026", "App (Apr 2025)") into period. Exact-date
  // role/tech values are periods too — never a bold line under title.
  function extractTrailingProjectPeriod(text){
    const value=clean(text); if(!value||projectPeriodOnly(value))return {text:value,period:''};
    const m=value.match(PROJECT_TRAILING_PERIOD_RE);
    if(!m)return {text:value,period:''};
    const name=clean(m[1].replace(/[|•,\-–—:\s]+$/,''));
    const period=clean(m[2]||m[3]||m[4]||'');
    if(!period||name.length<3||!/[A-Za-z]/.test(name))return {text:value,period:''};
    return {text:name,period};
  }
  function normalizeProjectPeriodFields(item){
    item.period=clean(item.period||item.date||item.duration||'');
    delete item.date; delete item.duration;
    for(const k of ['role','tech']){
      const p=projectPeriodOnly(item[k]||'');
      if(p){ if(!item.period)item.period=p; item[k]=''; }
    }
    const split=extractTrailingProjectPeriod(item.name||'');
    if(split.period){ item.name=split.text; if(!item.period)item.period=split.period; }
    return item;
  }
  const GENERIC_TITLE_TAIL_RE=/^(engine|platform|system|dashboard|app|application|tool|pipeline|model|api|website|portal|suite|framework|assistant|copilot|tracker|analyzer|analyser|generator|hub|lab|studio|service|solution|solutions)$/i;
  const TECH_KEYWORD_RE=/\b(power bi|python|sql|react|node|java|javascript|typescript|excel|tableau|aws|azure|gcp|langchain|openai|xgboost|scikit-learn|pandas|numpy|tensorflow|pytorch|docker|kubernetes|mongodb|postgresql|mysql|redshift|spark|kafka|html|css|angular|vue|flask|django|spring)\b/i;
  function extractProjectLink(text){
    const value=clean(text);
    // Wrapped link glued to a title tail: "... Forecasting github.com/u/repo-Engine copilot"
    // -> title "... Forecasting Engine", link "github.com/u/repo-copilot".
    const glued=value.match(/^(.*?)\s+((?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org|[a-z0-9][a-z0-9-]*\.(?:com|io|dev|app|tech|net|org|ai|co))\/\S*?-)([A-Z][A-Za-z]+)\s+([a-z][a-z0-9-]*)$/);
    if(glued)return {text:clean(glued[1]+' '+glued[3]),link:glued[2]+glued[4]};
    const match=value.match(PROJECT_URL_RE);
    if(!match)return {text:value,link:''};
    const link=match[0].replace(/[.,;)]+$/,'');
    const rest=clean((value.slice(0,match.index)+' '+value.slice(match.index+match[0].length)).replace(/[↗|•\-–—\s]+$/,'').replace(/^[↗|•\-–—\s]+/,''));
    return {text:rest,link};
  }
  // "Lead Architect & Developer • Python, LangChain, ..." -> role + tech.
  function splitRoleTech(text){
    const value=clean(text);
    const techLabel=value.match(/^(?:tech(?:\s*stack)?|technologies|tools|stack)\s*:\s*(.+)$/i);
    if(techLabel)return {role:'',tech:clean(techLabel[1])};
    const roleLabel=value.match(/^role\s*:\s*(.+)$/i);
    if(roleLabel)return {role:clean(roleLabel[1]),tech:''};
    const parts=value.split(/\s*[•|]\s*/).map(clean).filter(Boolean);
    if(parts.length<2)return null;
    const left=parts[0], right=clean(parts.slice(1).join(', '));
    if(left.split(/\s+/).length<=6&&left.length<=55&&!/[.!?]$/.test(left)&&(ROLE_RE.test(left)||/\b(author|creator|owner|developer|maintainer|contributor|founder|researcher|writer|designer|analyst|engineer|lead|manager)\b/i.test(left))&&(right.includes(',')||TECH_KEYWORD_RE.test(right)||right.split(/\s+/).length<=5))
      return {role:left,tech:right};
    return null;
  }
  const isSentenceBullet=text=>{
    const value=clean(text);
    return FRAGMENT_RE.test(value)||/^[a-z]/.test(value)||/\bwas used\.?$|\bwas$/.test(value)||value.length>130
      ||(PROJECT_ACTION_RE.test(value)&&value.length>35)
      ||(value.length>55&&/[.!?]$/.test(value)&&value.split(/\s+/).length>=8);
  };
  // A short generic tail ("Engine", "Analytics Platform") after a long,
  // still-incomplete title is the wrapped remainder of that title.
  function isTitleContinuation(text,project){
    if(!project||!project.name||project.bullets.length||project.role||project.tech)return false;
    const value=clean(text); if(!value||/^[a-z]/.test(value)||/[.!?]$/.test(value))return false;
    const words=value.split(/\s+/);
    if(/(?:&|-|–|—|,|\b(?:and|of|for|with|the|to))$/i.test(project.name)&&words.length<=4&&value.length<=40)return true;
    if(project.name.length<20&&!(words.length<=2&&value.length<=28))return false;
    if(words.length===1&&GENERIC_TITLE_TAIL_RE.test(value))return true;
    if(words.length<=3&&value.length<=32&&GENERIC_TITLE_TAIL_RE.test(words[words.length-1]))return true;
    if(words.length<=2&&value.length<=28&&/^[A-Z]/.test(value))return true;
    return false;
  }
  function parseProjects(lines){
    const projects=[]; let current=null; let pendingLink=''; let pendingPeriod='';
    const ensure=()=>{ if(!current){current={name:'',role:'',tech:'',period:pendingPeriod,link:pendingLink,bullets:[]};pendingLink='';pendingPeriod='';projects.push(current);} return current; };
    for(const line of lines){
      let text=clean(line.text); if(!text||INTEREST_RE.test(text))continue;
      if(classifyHeading(text)==='projects')continue;
      if(isBullet(text)){ appendWrapped(ensure().bullets,stripBullet(text)); continue; }
      // Wrapped link: previous link ends in '-', a lone lowercase token
      // completes it; "Engine copilot" splits title tail + link tail.
      if(current&&current.link&&current.link.endsWith('-')){
        if(/^[a-z0-9][a-z0-9-]*$/.test(text)){current.link=/\/[a-z]-$/.test(current.link)?current.link.slice(0,-1)+text:current.link+text;continue;}
        const split=text.match(/^([A-Z][A-Za-z]*(?:\s+[A-Z][A-Za-z]*){0,2})\s+([a-z][a-z0-9-]*)$/);
        if(split&&isTitleContinuation(split[1],current)){current.name=clean(current.name+' '+split[1]);current.link+=split[2];continue;}
      }
      const extracted=extractProjectLink(text);
      if(extracted.link){
        if(!extracted.text){ if(current&&!current.link)current.link=extracted.link; else if(!current)pendingLink=extracted.link; continue; }
        text=extracted.text;
        if(current&&!current.link&&isTitleContinuation(text,current)){current.name=clean(current.name+' '+text);current.link=extracted.link;continue;}
      }
      const leadingPeriod=text.match(new RegExp(`^(${PROJECT_DATE_TOKEN}(?:\\s*(?:[-–—]|to)\\s*(?:${PROJECT_DATE_TOKEN}|present|current))?)\\s+(?:github repo|gitlab repo|colab notebook|project link|live demo|demo|link)\\b.*$`,'i'));
      if(leadingPeriod){
        if(current&&current.name){ if(!current.period)current.period=clean(leadingPeriod[1]); if(extracted.link&&!current.link)current.link=extracted.link; }
        else pendingPeriod=clean(leadingPeriod[1]);
        continue;
      }
      const periodOnly=projectPeriodOnly(text);
      if(periodOnly){
        if(current&&current.name){ if(!current.period)current.period=periodOnly; if(extracted.link&&!current.link)current.link=extracted.link; }
        else pendingPeriod=periodOnly;
        continue;
      }
      let trailingPeriod='';
      if(text.length<=110&&!/[.!?]$/.test(text)&&!isSentenceBullet(text)){
        const split=extractTrailingProjectPeriod(text);
        if(split.period){ text=split.text; trailingPeriod=split.period; }
      }
      if(trailingPeriod&&current&&current.name&&isTitleContinuation(text,current)){current.name=clean(current.name+' '+text); if(!current.period)current.period=trailingPeriod; if(extracted.link&&!current.link)current.link=extracted.link; continue;}
      const roleTech=splitRoleTech(text);
      if(roleTech&&current&&(current.name||current.bullets.length)){ if(roleTech.role&&!current.role)current.role=roleTech.role; if(roleTech.tech&&!current.tech)current.tech=roleTech.tech; if(extracted.link&&!current.link)current.link=extracted.link; continue; }
      if(current&&current.name&&!current.bullets.length&&!current.tech&&text.length<=120&&!/[.!?]$/.test(text)
        &&((text.length<=60&&TECH_KEYWORD_RE.test(text))||(text.split(',').length>=3&&text.split(',').every(item=>clean(item).length<=30&&clean(item).split(/\s+/).length<=4)&&(TECH_KEYWORD_RE.test(text)||/^[A-Z]/.test(text))))){current.tech=text;continue;}
      if(isSentenceBullet(text)){ const project=ensure(); appendWrapped(project.bullets,text); if(extracted.link&&!project.link)project.link=extracted.link; continue; }
      if(isTitleContinuation(text,current)){current.name=clean(current.name+' '+text); if(trailingPeriod&&!current.period)current.period=trailingPeriod; if(extracted.link&&!current.link)current.link=extracted.link; continue;}
      if(current&&!current.name){current.name=text; if(trailingPeriod&&!current.period)current.period=trailingPeriod; if(extracted.link&&!current.link)current.link=extracted.link; continue;}
      current={name:text,role:'',tech:'',period:trailingPeriod||pendingPeriod,link:extracted.link||pendingLink,bullets:[]};
      pendingLink=''; pendingPeriod='';
      projects.push(current);
    }
    return projects.map(p=>({...p,bullets:dedupeStrings(p.bullets)})).filter(p=>p.name&&!INTEREST_RE.test(p.name));
  }

  const DEGREE_RE=/\b(b\.?\s?tech|m\.?\s?tech|b\.?\s?e\.?|m\.?\s?e\.?|bachelor|master|ph\.?\s?d|mba|bba|b\.?\s?com|m\.?\s?com|b\.?\s?des|m\.?\s?des|b\.?\s?sc|m\.?\s?sc|bca|mca|b\.?\s?a\.?|m\.?\s?a\.?|diploma|high school|secondary|puc|intermediate)\b/i;
  function parseEducation(lines){
    const out=[]; let current=null;
    for(const line of lines){
      const text=clean(line.text); if(!text)continue;
      const year=(text.match(DATE_RANGE_RE)||text.match(/\b(?:19|20)\d{2}\b/)||[])[0]||'';
      const gpa=(text.match(/\b(?:gpa|cgpa)[:\s]*[\d.]+\s*(?:\/\s*\d+)?/i)||[])[0]||'';
      if(DEGREE_RE.test(text)){
        const [degree,...rest]=text.split(/\s+[-–—]\s+|\s*\|\s*|\s*,\s*/);
        const restText=clean(rest.join(', ').replace(/\b(?:gpa|cgpa)[:\s]*[\d.]+\s*(?:\/\s*\d+)?/i,'').replace(/\s*[•|]\s*(?:graduated\s*)?(?:19|20)\d{2}.*$/i,'').replace(/\s+https?:\/\/\S+.*$/i,''));
        const [institution,...locParts]=restText.split(/\s*[•|]\s*/).map(clean).filter(Boolean);
        current={degree:clean(degree),institution:institution||'',location:locParts.join(', '),year:year||gpa};
        out.push(current); continue;
      }
      if(current){
        if(/^(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com)\//i.test(text))continue;
        if(/^course\s*work/i.test(text))current.degree=clean(current.degree+' ('+text+')');
        else if(gpa&&!current.year)current.year=gpa;
        else if(!current.institution)current.institution=text;
        else if(year&&!current.year)current.year=year;
        else if(/^[a-z]/.test(text))current.institution=clean(current.institution+' '+text);
      }
    }
    return out.filter(e=>e.degree||e.institution);
  }

  function parseCertifications(lines){
    const out=[];
    for(const line of lines){ const text=stripBullet(clean(line.text)); if(!text||/^(contact|phone|email|address|location)$/i.test(text)||/^(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com)\//i.test(text)||EMAIL_RE.test(text)||/^\+?\d[\d\s-]{6,}$/.test(text)||/^#\d+/.test(text)||/\b(cross|road|street|extension)\b/i.test(text)||/^\d{6}$/.test(text))continue;
      if(out.length&&/^[a-z]/.test(text))out[out.length-1]=clean(out[out.length-1]+' '+text); else out.push(text); }
    return dedupeStrings(out);
  }
  function splitSkillList(text){ return dedupeStrings(String(text||'').split(/[,;•|]/).map(s=>clean(s.replace(/^[-–—*]\s*/,'').replace(/\s*\(?\d{1,3}%?\)?\s*$/,'').replace(/[█▓▒░■□●○]+/g,' '))).filter(s=>s&&s.length<=60)); }
  function parseSkills(lines,defaultCategory){
    const skills={}; let category=defaultCategory||'Technical Skills';
    const add=(cat,items)=>{ if(items.length)skills[cat]=dedupeStrings([...(skills[cat]||[]),...items]); };
    for(const line of lines){
      const text=stripBullet(clean(line.text)); if(!text)continue;
      const labelled=text.match(/^([A-Za-z][A-Za-z &/()+-]{1,45}):\s*(.+)$/);
      if(labelled&&!/https?/i.test(labelled[1])){category=clean(labelled[1]);add(category,splitSkillList(labelled[2]));}
      else if(text.includes(',')||text.includes(';')||text.includes('|'))add(category,splitSkillList(text));
      else if(text.length<=60){
        const skillText=clean(text.replace(/\s*\(?\d{1,3}%?\)?\s*$/,'').replace(/[█▓▒░■□●○]+/g,' '));
        if(!skillText)continue;
        const existing=skills[category]||[];
        if(existing.length&&(/^[a-z(]/.test(skillText)||/^(analysis|skills|databases|tools)$/i.test(skillText)))existing[existing.length-1]=clean(existing[existing.length-1]+' '+skillText);
        else add(category,[skillText]);
      }
    }
    return skills;
  }

  // Cross-role duplicate bullets: an AI/local merge can copy one role's
  // bullet into another role. Keep a duplicated bullet only under the
  // entry whose company/title heading most recently precedes it in the
  // source. If the source genuinely repeats it under several headings,
  // keep it under each of those. No source evidence -> keep first copy.
  function dedupeCrossRoleBullets(experience, sourceText) {
    const entries = experience || [];
    if (entries.length < 2) return entries;
    const nearDup = (a, b) => {
      const na = norm(a), nb = norm(b);
      if (!na || !nb) return false;
      if (na === nb) return true;
      const numTokens = x => new Set(norm(x).split(' ').filter(w => w.length >= 2 || /^\d/.test(w)));
      const A = numTokens(a), B = numTokens(b);
      if (Math.min(A.size, B.size) < 5) return false;
      let hit = 0; for (const w of A) if (B.has(w)) hit++;
      const jaccard = hit / (A.size + B.size - hit);
      const containment = hit / Math.min(A.size, B.size);
      const sizeRatio = Math.min(A.size, B.size) / Math.max(A.size, B.size);
      return jaccard >= 0.85 || (containment >= 0.92 && sizeRatio >= 0.8);
    };
    // Normalized source with per-line offsets, so heading lines can be
    // distinguished from bullet lines that merely mention a company.
    const rawLines = String(sourceText || '').split(/\r?\n/);
    const normLines = rawLines.map(l => norm(l));
    const lineStarts = []; let joined = '';
    normLines.forEach(l => { lineStarts.push(joined.length); joined += l + ' '; });
    const headingOffsets = entries.map(entry => {
      const company = norm(entry.company || ''), title = norm(entry.title || '');
      const out = [];
      normLines.forEach((line, i) => {
        if (!line || /^[-\u2022*]/.test(clean(rawLines[i]))) return;
        const words = line.split(' ').length;
        const companyAt = company.length >= 3 ? line.indexOf(company) : -1;
        const titleAt = title.length >= 3 ? line.indexOf(title) : -1;
        if (companyAt >= 0 && (words <= 12 || titleAt >= 0)) out.push({ pos: lineStarts[i] + companyAt, strong: true });
        else if (titleAt >= 0 && words <= 12) out.push({ pos: lineStarts[i] + titleAt, strong: false });
      });
      return out;
    });
    const bulletOccurrences = bullet => {
      const nb = norm(bullet); if (!nb || !joined.trim()) return [];
      const findAll = phrase => { const hits = []; let at = joined.indexOf(phrase); while (at >= 0) { hits.push(at); at = joined.indexOf(phrase, at + 1); } return hits; };
      let hits = findAll(nb);
      if (!hits.length) hits = findAll(nb.split(' ').slice(0, 8).join(' '));
      if (!hits.length) normLines.forEach((line, i) => { if (line && overlap(bullet, line) >= 0.85) hits.push(lineStarts[i]); });
      return hits;
    };
    const ownerFor = pos => {
      for (const strongOnly of [true, false]) {
        let best = -1, bestPos = -1;
        headingOffsets.forEach((offsets, ei) => offsets.forEach(o => {
          if (o.pos <= pos && (!strongOnly || o.strong) && o.pos > bestPos) { bestPos = o.pos; best = ei; }
        }));
        if (best >= 0) return best;
      }
      return -1;
    };
    // Cluster exact/near duplicates spanning multiple entries.
    const items = [];
    entries.forEach((e, ei) => (e.bullets || []).forEach((b, bi) => items.push({ ei, bi, text: b })));
    const clustered = new Set(), removals = new Set(), additions = [];
    items.forEach((item, idx) => {
      if (clustered.has(idx)) return;
      const cluster = [item]; clustered.add(idx);
      items.forEach((other, j) => { if (j > idx && nearDup(item.text, other.text)) { cluster.push(other); clustered.add(j); } });
      const entryIdx = [...new Set(cluster.map(c => c.ei))];
      if (entryIdx.length < 2) return;
      const occurrenceCount = Math.max(0, ...cluster.map(c => bulletOccurrences(c.text).length));
      if (occurrenceCount >= entryIdx.length) return;
      const owners = new Set();
      cluster.forEach(c => bulletOccurrences(c.text).forEach(pos => { const o = ownerFor(pos); if (o >= 0) owners.add(o); }));
      if (!owners.size) {
        cluster.filter(c => c.ei !== entryIdx[0]).forEach(c => removals.add(c.ei + ':' + c.bi));
        return;
      }
      cluster.filter(c => !owners.has(c.ei)).forEach(c => removals.add(c.ei + ':' + c.bi));
      const longest = cluster.map(c => c.text).sort((a, b) => b.length - a.length)[0];
      owners.forEach(o => { if (!entryIdx.includes(o)) additions.push({ ei: o, text: longest }); });
    });
    entries.forEach((e, ei) => { e.bullets = (e.bullets || []).filter((b, bi) => !removals.has(ei + ':' + bi)); });
    additions.forEach(a => { if (!entries[a.ei].bullets.some(b => nearDup(b, a.text))) entries[a.ei].bullets.push(a.text); });
    return entries;
  }

  function sanitize(parsed,sourceText,labelled){
    if(!parsed)return parsed;
    const data={...parsed,skills:parsed.skills&&typeof parsed.skills==='object'?{...parsed.skills}:parsed.skills,experience:(parsed.experience||[]).map(e=>({...e,bullets:[...(e.bullets||[])]} )),projects:(parsed.projects||[]).map(p=>({...p,bullets:[...(p.bullets||[])]} )),education:(parsed.education||[]).map(e=>({...e})),certifications:[...(parsed.certifications||[])]};
    const source=String(sourceText||''); const srcTokens=tokens(source);
    const grounded=(v,min=0.5)=>source.length<200||groundingRatio(v,srcTokens)>=min;
    if(/^(data\s*analyst|dataanalyst|business\s*analyst|software\s*engineer)$/i.test(data.name||'')||/\d{4}|@/.test(data.name||''))data.name='';
    if(/^(present|current|india)$/i.test(data.location||'')||/\d{4}|present/i.test(data.location||''))data.location='';
    if(data.summary)data.summary=clean(data.summary.replace(/\b(?:contact|phone|email|address)\b\s*[:|-]?\s*/gi,' ').replace(/#\d+[^.]{0,90}\b\d{6}\b/g,' '));
    const skillSection=(source.match(/(?:^|\n)\s*(?:technical\s+|core\s+|key\s+)?skills?\s*\n([\s\S]*?)(?=\n\s*(?:experience|education|projects?|certifications?|languages|summary)\b|$)/i)||[])[1]||'';
    if(data.skills&&typeof data.skills==='object'&&!Array.isArray(data.skills)){
      const seen=new Set();
      for(const [cat,list] of Object.entries(data.skills)){
        const cleaned=dedupeStrings(list).filter(skill=>{
          const key=norm(skill)||skill.toLowerCase();
          if(!key||seen.has(key))return false; seen.add(key);
          if(/language|linux|operating|soft/i.test(cat))return true;
          if(skillSection&&skill.length>2)return norm(skillSection).includes(norm(skill));
          return grounded(skill,0.99)||skill.length<=2;
        });
        if(!cleaned.length)delete data.skills[cat]; else if(cleaned.length!==list.length||cleaned.some((x,i)=>x!==list[i]))data.skills[cat]=cleaned;
      }
    }
    const expOut=[];
    for(const exp of data.experience||[]){
      const item={title:clean(String(exp.title||'').replace(/\|\|.*$/,'')),company:clean(String(exp.company||'').replace(/\|\|.*$/,'')),location:clean(exp.location||''),period:normalizePeriod(exp.period||''),bullets:dedupeStrings(exp.bullets||[]).filter(b=>grounded(b,0.45))};
      if(!item.company&&/\|\|/.test(exp.title||''))item.company=item.title;
      if(/^(email|phone|contact|address|#\d+)/i.test(item.title)||/\b(cross|road|street|extension)\b/i.test(item.title))continue;
      const prev=expOut[expOut.length-1];
      if(!item.bullets.length&&prev&&prev.bullets.length&&(!prev.company||!prev.period)&&(COMPANY_RE.test(item.title)||item.company||item.period)){
        if(!prev.company)prev.company=item.company||item.title;
        if(!prev.period)prev.period=item.period;
        if(!prev.location)prev.location=item.location;
        continue;
      }
      const match=expOut.find(x=>!(item.period&&x.period&&norm(item.period)!==norm(x.period))&&((item.company&&x.company&&norm(item.company)===norm(x.company))||overlap(`${item.title} ${item.company}`,`${x.title} ${x.company}`)>=0.85));
      if(match){ if(!match.company)match.company=item.company; if(!match.period)match.period=item.period; if(!match.title||COMPANY_RE.test(match.title))match.title=item.title||match.title; match.bullets=dedupeStrings([...match.bullets,...item.bullets]); }
      else expOut.push(item);
    }
    data.experience=dedupeCrossRoleBullets(expOut,source);
    const projOut=[];
    const mergeIntoPrev=(prev,item,extraBullets)=>{
      if(item.role&&!prev.role)prev.role=item.role;
      if(item.tech&&!prev.tech)prev.tech=item.tech;
      if(item.period&&!prev.period)prev.period=item.period;
      if(item.link&&!prev.link)prev.link=item.link;
      prev.bullets=dedupeStrings([...prev.bullets,...(extraBullets||[]),...item.bullets]);
    };
    for(const project of data.projects||[]){
      let name=clean(project.name||'');
      if(INTEREST_RE.test(name)||/\bGPA\b|bootcamp|getting started|practical guide/i.test(name))continue;
      const bullets=dedupeStrings(project.bullets||[]).filter(b=>!INTEREST_RE.test(b)&&grounded(b,0.45));
      const item=normalizeProjectPeriodFields({...project,name,role:clean(project.role||''),tech:clean(project.tech||project.techStack||''),period:clean(project.period||''),link:clean(project.link||''),bullets}); name=item.name;
      const extractedName=extractProjectLink(name);
      if(extractedName.link){ if(!item.link)item.link=extractedName.link; name=extractedName.text; item.name=name; }
      const prev=projOut[projOut.length-1];
      const dateName=projectPeriodOnly(name);
      if(dateName){
        item.period=item.period||dateName;
        if(prev){ mergeIntoPrev(prev,item); continue; }
        item.name='Key Project'; name='Key Project';
      }
      // Pure link / lone lowercase fragment (wrapped-link tail) belongs to prev.
      if(!name||/^[a-z0-9][a-z0-9-]*$/.test(name)){
        if(prev){ if(prev.link&&prev.link.endsWith('-')&&name)prev.link+=name; mergeIntoPrev(prev,item); }
        continue;
      }
      // Heading-named placeholder ("Key Project"): promote a title-like
      // first bullet to the real name instead of showing the heading.
      if(classifyHeading(name)==='projects'){
        const titleIndex=bullets.findIndex(b=>b.length<=120&&!/[.!?]$/.test(b)&&!PROJECT_ACTION_RE.test(b)&&!splitRoleTech(b));
        if(titleIndex>=0){
          const title=extractProjectLink(bullets.splice(titleIndex,1)[0]);
          item.name=title.text; name=title.text;
          if(title.link&&!item.link)item.link=title.link;
          item.bullets=bullets;
        }else if(prev){ mergeIntoPrev(prev,item); continue; }
        else if(!bullets.length&&!item.role&&!item.tech)continue;
      }
      // A role/tech line or accomplishment sentence captured as a project
      // name belongs to the previous, still-incomplete project.
      const roleTech=splitRoleTech(name);
      if(roleTech&&prev&&!prev.role&&!prev.tech){ mergeIntoPrev(prev,{...item,role:roleTech.role,tech:roleTech.tech}); continue; }
      if(prev&&(FRAGMENT_RE.test(name)||/^[a-z]/.test(name)||(isSentenceBullet(name)&&(name.length>85||/[.!?]$/.test(name))))){ mergeIntoPrev(prev,item,[name]); continue; }
      // Wrapped title tail split into its own project ("Engine", or
      // "Engine copilot" when the link tail rode along) merges back.
      if(prev&&prev.link&&prev.link.endsWith('-')){
        const split=name.match(/^([A-Z][A-Za-z]*(?:\s+[A-Z][A-Za-z]*){0,2})\s+([a-z][a-z0-9-]*)$/);
        if(split&&isTitleContinuation(split[1],prev)){ if(!prev.name.toLowerCase().endsWith(split[1].toLowerCase()))prev.name=clean(prev.name+' '+split[1]); prev.link+=split[2]; mergeIntoPrev(prev,item); continue; }
      }
      if(prev&&isTitleContinuation(name,prev)){ if(!prev.name.toLowerCase().endsWith(name.toLowerCase()))prev.name=clean(prev.name+' '+name); mergeIntoPrev(prev,item); continue; }
      // Real title arriving after an unpromotable heading placeholder.
      if(prev&&classifyHeading(prev.name)==='projects'){ const priorBullets=prev.bullets; Object.assign(prev,item); prev.bullets=dedupeStrings([...priorBullets,...item.bullets]); continue; }
      projOut.push(item);
    }
    data.projects=projOut;
    data.education=(data.education||[]).filter(e=>!/^(course\s*work|gpa|cgpa)/i.test(`${e.degree||''} ${e.institution||''}`.trim()));
    data.certifications=dedupeStrings((data.certifications||[]).map(cert=>{
      let name=typeof cert==='string'?cert:(cert&&cert.name)||'';
      return name.replace(/\s*-\s*(udemy(?:\/online)?|online|coursera|linkedin learning)\s*(?:-\s*\d{4})?$/i,(m,issuer)=>norm(source).includes(norm(issuer))?m:'');
    })).filter(c=>grounded(c,0.5));
    for(const [k,v] of Object.entries(labelled||{}))if(v&&!(k==='location'&&/\d{4}|present/i.test(v)))data[k]=v;
    if(!data.location){ const city=(source.match(/\b(Bengaluru|Bangalore|Mumbai|Delhi|Hyderabad|Chennai|Pune|Kolkata|Ahmedabad|Jaipur|Kochi|Coimbatore)\b/i)||[])[1]; if(city)data.location=city; }
    return data;
  }

  function scoreCandidate(data,sourceText){
    if(!data)return -1000;
    const source=String(sourceText||''); const srcTokens=tokens(source); let score=0;
    if(data.name&&!ROLE_RE.test(data.name))score+=30; else score-=25; if(/^(contactprofile|profilesummary|keyskills)$/i.test(String(data.name||'').replace(/\s+/g,'')))score-=40;
    if(data.targetTitle)score+=5;
    if(data.email)score+=8;
    if(data.phone)score+=5;
    if(data.summary&&data.summary.length>40)score+=10;
    if(/\b(contact|phone|email|address)\b/i.test(data.summary||''))score-=12;
    const exp=data.experience||[]; const bullets=exp.reduce((n,e)=>n+(e.bullets||[]).length,0);
    score+=Math.min(28,exp.length*6+bullets*2); if(exp.some(e=>COMPANY_RE.test(e.title||'')&&e.company&&!COMPANY_RE.test(e.company)))score-=25; if(exp.some(e=>ROLE_RE.test(e.company||'')&&!COMPANY_RE.test(e.company||'')))score-=15;
    if(exp.some(e=>!e.company&&e.bullets&&e.bullets.length))score-=10; if(exp.some(e=>/,\s*(bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|kolkata)$/i.test(e.company||'')))score-=8;
    if(exp.some(e=>!e.bullets||!e.bullets.length))score-=8; score-=exp.filter(e=>!e.period).length*6; score-=exp.filter(e=>!e.company).length*6;
    if(exp.length>12)score-=20;
    const skillCount=Array.isArray(data.skills)?data.skills.length:Object.values(data.skills||{}).flat().length;
    score+=Math.min(15,skillCount*2);
    score+=Math.min(10,(data.education||[]).length*5);
    score+=Math.min(8,(data.projects||[]).length*4);
    if((data.projects||[]).some(p=>/^(completed|built|applied|here|this)\b/i.test(p.name||'')))score-=15;
    // Split/placeholder projects (heading name, generic one-word tail,
    // URL or role/tech line as the name) lose to a merged single project.
    for(const p of data.projects||[]){
      const pname=clean(p.name||'');
      if(classifyHeading(pname)==='projects')score-=20;
      else if(GENERIC_TITLE_TAIL_RE.test(pname))score-=12;
      if(PROJECT_URL_RE.test(pname))score-=10;
      if(splitRoleTech(pname))score-=12;
      if(p.role&&p.tech)score+=3;
      if(p.period)score+=2;
      if(projectPeriodOnly(p.role||'')||projectPeriodOnly(p.tech||''))score-=10;
      if(p.link)score+=2;
    }
    const expText=(data.experience||[]).map(e=>`${e.title} ${e.company}`).join(' ');
    if((data.projects||[]).some(p=>overlap(p.name,expText)>=0.45))score-=15;
    score+=Math.min(6,(data.certifications||[]).length*2);
    if(/education/i.test(source)&&!(data.education||[]).length)score-=10;
    if(/certification/i.test(source)&&!(data.certifications||[]).length)score-=8;
    if(/projects?/i.test(source)&&!(data.projects||[]).length)score-=8;
    if(source){
      const fields=[data.name,data.targetTitle,...exp.flatMap(e=>[e.title,e.company,...(e.bullets||[])]),...(data.projects||[]).flatMap(p=>[p.name,...(p.bullets||[])]),...(data.certifications||[])].filter(Boolean);
      if(fields.length){ const avg=fields.reduce((n,f)=>n+groundingRatio(f,srcTokens),0)/fields.length; score+=Math.round((avg-0.7)*40); }
    }
    return score;
  }
  function selectCandidate(candidates,sourceText){
    let best=null;
    for(const c of candidates||[]){ if(!c)continue; const score=scoreCandidate(c,sourceText); if(!best||score>best.score)best={data:c,score}; }
    return best?best.data:null;
  }

  function parseLines(lines,sourceText,labelled){
    const sections=splitSections(lines);
    const headerLines=[...(sections.header||[]),...(sections.contact||[])];
    const header=parseHeader(headerLines.length?headerLines:lines.slice(0,8),labelled);
    const data={
      id:'custom_'+Date.now(), name:header.name||'', targetTitle:header.targetTitle||'',
      email:header.email||'', phone:header.phone||'', location:header.location||'',
      linkedin:header.linkedin||'', github:header.github||'', portfolio:header.portfolio||'',
      summary:clean((sections.summary||[]).map(l=>stripBullet(l.text)).join(' ')),
      skills:{...parseSkills(sections.skills||[],'Technical Skills'),
        ...(sections.languages&&sections.languages.length?{Languages:splitSkillList(sections.languages.map(l=>l.text).join(', '))}:{})},
      experience:parseExperience(sections.experience||[]),
      projects:parseProjects(sections.projects||[]),
      education:parseEducation(sections.education||[]),
      certifications:parseCertifications(sections.certifications||[])
    };
    return sanitize(data,sourceText,labelled);
  }
  const parseText=(text,labelled)=>parseLines(textToLines(text),text,labelled);
  const parseLayout=(layout,fallbackText,labelled)=>parseLines(segmentLayout(layout,fallbackText),fallbackText,labelled);
  const api={parseText,parseLayout,parseLines,segmentLayout,layoutToOrderedText,splitSections,classifyHeading,sanitize,dedupeCrossRoleBullets,scoreCandidate,selectCandidate,parseExperience,parseProjects,parseEducation,parseCertifications,parseSkills};
  global.ResumeParserV3=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
