'use strict';
/**
 * Seeded synthetic resume dataset generator.
 *
 * Every case is generated FROM its ground-truth JSON, so source text and
 * expected output can never drift apart. No real personal data: names are
 * invented combinations, emails are @example.com, phones are 90000000NN style.
 *
 * A case = { id, layout, profession, tags[], truth, bundle }
 * bundle mirrors extractDocument() output: { format, text, layout, images, warnings }
 * layout mirrors extractPdfLayout(): { type:'pdf-layout', pageCount, pages:[{page,width,height,blocks,links}] }
 * blocks: { text, x, y, width, fontSize, fonts } in PDF points (612x792 page).
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PEOPLE = [
  ['Aarav', 'Sharma', 'Bengaluru, India', '+91'], ['Priya', 'Nair', 'Kochi, India', '+91'],
  ['Arjun', 'Patel', 'Pune, India', '+91'], ['Sneha', 'Reddy', 'Hyderabad, India', '+91'],
  ['Rohan', 'Mehta', 'Mumbai, India', '+91'], ['Ananya', 'Iyer', 'Chennai, India', '+91'],
  ['James', 'Carter', 'Austin, TX', '+1'], ['Emily', 'Nguyen', 'Seattle, WA', '+1'],
  ['Michael', 'Osei', 'Chicago, IL', '+1'], ['Sarah', 'Lindqvist', 'Stockholm, Sweden', '+46'],
  ['Lucas', 'Meyer', 'Berlin, Germany', '+49'], ['Fatima', 'Al-Sayed', 'Dubai, UAE', '+971'],
  ['Kenji', 'Tanaka', 'Osaka, Japan', '+81'], ['Maria', 'Garcia', 'Madrid, Spain', '+34'],
  ['Oliver', 'Bennett', 'London, UK', '+44'], ['Chloe', 'Dubois', 'Lyon, France', '+33'],
  ['Diego', 'Fernandez', 'Mexico City, Mexico', '+52'], ['Aisha', 'Khan', 'Karachi, Pakistan', '+92'],
  ['Nimal', 'Perera', 'Colombo, Sri Lanka', '+94'], ['Grace', 'Mbeki', 'Nairobi, Kenya', '+254']
];

const PROFESSIONS = {
  data: {
    titles: ['Data Analyst', 'Senior Data Analyst', 'Analytics Lead'],
    companies: ['Northwind Retail', 'Quantia Labs', 'FreshKart', 'Meridian Bank'],
    skills: ['SQL', 'Python', 'Power BI', 'Excel', 'dbt', 'Airflow', 'Statistics', 'Tableau'],
    bullets: [
      'Built weekly KPI dashboards covering 42 stores, cutting manual reporting time by 6 hours per week.',
      'Automated SQL pipelines that reduced data refresh failures from 18% to 3% in one quarter.',
      'Analysed 2.4 million transactions to identify churn drivers, lifting retention by 8%.',
      'Partnered with merchandising to forecast demand with 91% accuracy across 12 categories.',
      'Created cohort models that improved campaign targeting and raised conversion by 14%.'
    ],
    project: ['Sales Forecasting Engine', 'Lead Developer', 'Python, XGBoost, SQL'],
    degree: ['M.Tech in Big Data Analytics', 'Riverdale Institute of Technology'],
    certs: ['Microsoft Certified: Power BI Data Analyst Associate (PL-300)', 'Google Data Analytics Certificate - Coursera']
  },
  swe: {
    titles: ['Software Engineer', 'Senior Software Engineer', 'Staff Engineer'],
    companies: ['Cloudhaven', 'Datastream Inc', 'Finloop', 'OpenCartel'],
    skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS', 'Docker', 'GraphQL'],
    bullets: [
      'Shipped a checkout redesign that raised conversion by 11% across 3 million monthly users.',
      'Cut API p95 latency from 840ms to 210ms by adding caching and query optimisation.',
      'Led migration of 14 services to containers, reducing deploy time from 45 to 9 minutes.',
      'Built an event pipeline processing 60 million events per day with 99.95% uptime.',
      'Mentored 5 engineers and ran the frontend guild for two quarters.'
    ],
    project: ['Task Queue Platform', 'Creator', 'Node.js, Redis, Docker'],
    degree: ['B.E. in Computer Science', 'Kingsbridge University'],
    certs: ['AWS Certified Solutions Architect - Amazon', 'Meta Front-End Developer Certificate']
  },
  nurse: {
    titles: ['Registered Nurse', 'Senior Staff Nurse', 'Nurse Team Lead'],
    companies: ['St Mary General Hospital', 'CityCare Clinics', 'Sunrise Medical Centre', 'Harbour Health'],
    skills: ['Patient Assessment', 'IV Therapy', 'Wound Care', 'EMR Documentation', 'Triage', 'Medication Administration'],
    bullets: [
      'Provided direct care for 18 patients per shift on a medical-surgical ward.',
      'Reduced medication administration errors by 27% through a double-check protocol.',
      'Trained 12 new nurses on EMR documentation and triage procedures.',
      'Coordinated discharge planning that cut average length of stay by 0.8 days.',
      'Led fall-prevention rounds, lowering patient falls by 19% year on year.'
    ],
    project: ['Ward Handover Checklist', 'Project Lead', 'Clinical Audit, Training'],
    degree: ['B.Sc in Nursing', 'Lakeside College of Nursing'],
    certs: ['Basic Life Support (BLS) - American Heart Association', 'Advanced Cardiac Life Support (ACLS)']
  },
  teacher: {
    titles: ['Mathematics Teacher', 'Senior Teacher', 'Head of Department'],
    companies: ['Greenfield High School', 'Riverbend Academy', 'St Thomas School', 'Bright Minds Institute'],
    skills: ['Curriculum Design', 'Classroom Management', 'Assessment Design', 'Mentoring', 'Google Classroom'],
    bullets: [
      'Taught mathematics to 240 students across grades 9 to 12 with a 96% pass rate.',
      'Designed a remedial programme that raised average scores by 18% in one term.',
      'Led the school maths olympiad team to 3 regional medals.',
      'Introduced weekly formative quizzes, improving homework completion to 92%.',
      'Mentored 6 trainee teachers through their first year of teaching.'
    ],
    project: ['Interactive Algebra Workbook', 'Author', 'Curriculum, Illustration'],
    degree: ['M.Sc in Mathematics', 'Northgate University'],
    certs: ['Certified Educator Level 2 - Google', 'Child Safeguarding Certificate']
  },
  sales: {
    titles: ['Sales Executive', 'Key Account Manager', 'Regional Sales Lead'],
    companies: ['Vertex Consumer Goods', 'TradeNest', 'Orion Telecom', 'BluePeak Insurance'],
    skills: ['B2B Sales', 'CRM', 'Negotiation', 'Territory Planning', 'Forecasting', 'Cold Outreach'],
    bullets: [
      'Exceeded annual quota by 23%, closing 1.8 million in new business revenue.',
      'Grew territory accounts from 40 to 96 within 18 months.',
      'Reduced churn among key accounts from 15% to 7% through quarterly reviews.',
      'Launched a referral programme generating 320 qualified leads in six months.',
      'Negotiated 12 enterprise contracts with an average value of 85000 each.'
    ],
    project: ['Territory Expansion Playbook', 'Owner', 'CRM, Market Research'],
    degree: ['BBA in Marketing', 'Westbrook Business School'],
    certs: ['HubSpot Sales Software Certification', 'SPIN Selling Certificate - Huthwaite']
  },
  designer: {
    titles: ['Product Designer', 'Senior UX Designer', 'Design Lead'],
    companies: ['Studio North', 'AppForge', 'Lumen Health', 'Craftly'],
    skills: ['Figma', 'User Research', 'Design Systems', 'Prototyping', 'Usability Testing', 'Illustration'],
    bullets: [
      'Redesigned onboarding flow, raising activation from 34% to 52%.',
      'Built a design system of 120 components adopted by 4 product teams.',
      'Ran 38 usability sessions that cut task failure rate by half.',
      'Shipped mobile app redesign rated 4.8 stars across 21000 reviews.',
      'Reduced design-to-development handoff defects by 41% with annotated specs.'
    ],
    project: ['Accessible Banking App Concept', 'Designer', 'Figma, Prototyping'],
    degree: ['B.Des in Communication Design', 'Institute of Design Studies'],
    certs: ['NN/g UX Certification', 'Google UX Design Certificate - Coursera']
  },
  finance: {
    titles: ['Financial Analyst', 'Senior Financial Analyst', 'Finance Manager'],
    companies: ['Meridian Bank', 'CapitalWorks', 'Harbour Insurance', 'Northgate Foods'],
    skills: ['Financial Modeling', 'GAAP', 'Variance Analysis', 'Excel', 'SAP', 'Forecasting', 'Audit Support'],
    bullets: [
      'Led quarterly variance analysis across a 45 million portfolio for executive review.',
      'Built a rolling forecast model improving accuracy from 82% to 94%.',
      'Identified cost savings of 1.2 million through vendor contract renegotiation.',
      'Automated month-end reporting, saving the team 3 days per close cycle.',
      'Supported external audit with zero material findings for two consecutive years.'
    ],
    project: ['Working Capital Dashboard', 'Lead Analyst', 'Excel, Power BI'],
    degree: ['MBA in Finance', 'Kingsbridge Business School'],
    certs: ['Chartered Financial Analyst (CFA) Level II', 'Financial Modeling Certificate - Wall Street Prep']
  },
  ops: {
    titles: ['Operations Executive', 'Operations Manager', 'Supply Chain Lead'],
    companies: ['SwiftLogistics', 'FreshKart', 'Apex Manufacturing', 'Metro Distribution'],
    skills: ['Inventory Planning', 'Vendor Management', 'Process Improvement', 'SAP', 'Excel', 'Team Leadership'],
    bullets: [
      'Managed daily operations for a warehouse shipping 9000 orders per day.',
      'Reduced order processing time by 31% through layout redesign.',
      'Cut inventory shrinkage from 2.4% to 0.9% with cycle counting.',
      'Negotiated vendor terms saving 640000 annually across 28 suppliers.',
      'Led a team of 34 associates with 97% on-time dispatch performance.'
    ],
    project: ['Warehouse Slotting Optimisation', 'Project Lead', 'Excel, Process Mapping'],
    degree: ['B.Com in Operations Management', 'Riverdale University'],
    certs: ['Lean Six Sigma Green Belt - ASQ', 'Certified Supply Chain Professional (CSCP)']
  },
  fresher: {
    titles: ['Data Analyst Intern', 'Graduate Trainee', 'Junior Analyst'],
    companies: ['Quantia Labs', 'CityCare Clinics', 'TradeNest', 'Studio North'],
    skills: ['SQL', 'Python', 'Excel', 'Power BI', 'Communication', 'Statistics'],
    bullets: [
      'Cleaned and analysed a dataset of 10000 sales records using Python and Pandas.',
      'Built a Power BI dashboard tracking regional sales trends for the team review.',
      'Presented findings to mentors and documented the analysis workflow.',
      'Automated weekly Excel reports, saving 2 hours of manual work each week.'
    ],
    project: ['Superstore Sales Analysis', 'Developer', 'Python, SQL, Power BI'],
    degree: ['Bachelor of Computer Applications', 'Lakeside University'],
    certs: ['Data Analytics Course - Q and J Spiders', 'ChatGPT and Generative AI Masterclass - Udemy']
  },
  executive: {
    titles: ['VP of Engineering', 'Chief Operating Officer', 'Director of Product'],
    companies: ['Cloudhaven', 'Meridian Bank', 'Orion Telecom', 'Apex Manufacturing'],
    skills: ['Strategy', 'P&L Management', 'Org Design', 'M&A Integration', 'Board Reporting', 'Change Management'],
    bullets: [
      'Owned a 60 million annual budget and a 240-person organisation across 4 countries.',
      'Grew revenue 38% over three years while expanding EBITDA margin by 6 points.',
      'Led integration of two acquisitions with 92% key-talent retention.',
      'Established quarterly board reporting cadence adopted across the group.',
      'Sponsored a platform modernisation programme delivered 2 months early.'
    ],
    project: ['Digital Transformation Programme', 'Executive Sponsor', 'Strategy, Governance'],
    degree: ['MBA in General Management', 'Westbrook Business School'],
    certs: ['Certified Board Director - Institute of Directors']
  }
};

const LAYOUTS = ['single-column', 'two-column', 'canva', 'table-like', 'header-labels', 'shuffled-synonyms', 'wrapped', 'minimal-missing'];

const HEADINGS = {
  standard: { summary: 'Professional Summary', skills: 'Skills', experience: 'Work Experience', projects: 'Key Projects', education: 'Education', certifications: 'Certifications' },
  synonyms: { summary: 'About Me', skills: 'Core Competencies', experience: 'Employment History', projects: 'Selected Projects', education: 'Academic Background', certifications: 'Licences and Certifications' },
  caps: { summary: 'SUMMARY', skills: 'TECHNICAL SKILLS', experience: 'EXPERIENCE', projects: 'PROJECTS', education: 'EDUCATION', certifications: 'CERTIFICATIONS' },
  decorative: { summary: '✦ PROFILE ✦', skills: '✦ SKILLS ✦', experience: '✦ EXPERIENCE ✦', projects: '✦ PROJECTS ✦', education: '✦ EDUCATION ✦', certifications: '✦ CERTIFICATIONS ✦' }
};

function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
function sample(rng, arr, n) {
  const copy = [...arr]; const out = [];
  while (copy.length && out.length < n) out.push(copy.splice(Math.floor(rng() * copy.length), 1)[0]);
  return out;
}

function periodFor(rng, idx, style) {
  // Deterministic career timeline, newest first. idx 0 = current role.
  const spans = [
    ['Nov 2025', 'Present'], ['Mar 2023', 'Oct 2025'], ['Aug 2022', 'Feb 2023'],
    ['Jan 2024', 'Present'], ['Jun 2021', 'Dec 2023'], ['Sep 2019', 'May 2021'],
    ['Feb 2025', 'Present'], ['Jul 2022', 'Jan 2025']
  ];
  const base = spans[(idx * 3) % spans.length];
  const [s, e] = idx === 0 ? spans[0] : spans[1 + ((idx - 1) % 2)];
  const conv = (d) => {
    if (d === 'Present') return style === 'numeric' ? 'Present' : d;
    const months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
    const full = { Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', May: 'May', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' };
    const [m, y] = d.split(' ');
    if (style === 'numeric') return `${months[m]}/${y}`;
    if (style === 'full') return `${full[m]} ${y}`;
    if (style === 'year') return y;
    return d;
  };
  return `${conv(s)} - ${conv(e)}`;
}

function buildTruth(rng, professionKey, caseIndex) {
  const prof = PROFESSIONS[professionKey];
  const person = PEOPLE[caseIndex % PEOPLE.length];
  const [first, last, location, dial] = person;
  const name = `${first} ${last}`;
  const slug = `${first}-${last}`.toLowerCase().replace(/[^a-z-]/g, '');
  const tags = [];
  const sameTitle = caseIndex % 7 === 3;
  const promotion = caseIndex % 7 === 5;
  const roleCount = professionKey === 'fresher' ? 1 : (caseIndex % 3 === 0 ? 3 : 2);
  const dateStyle = pick(rng, ['short', 'full', 'numeric', 'short']);
  if (dateStyle === 'numeric') tags.push('numeric-dates');
  const companies = sample(rng, prof.companies, 3);
  const experience = [];
  for (let i = 0; i < roleCount; i++) {
    const title = sameTitle ? prof.titles[0] : prof.titles[Math.min(prof.titles.length - 1, Math.max(0, prof.titles.length - 1 - i))];
    const company = promotion && i < 2 ? companies[0] : companies[i % companies.length];
    experience.push({
      title, company, location: '',
      period: periodFor(rng, i, dateStyle),
      bullets: sample(rng, prof.bullets, 3)
    });
  }
  if (sameTitle) tags.push('same-title-roles');
  if (promotion) tags.push('promotion-same-company');
  const missingSummary = caseIndex % 8 === 6;
  const missingProjects = caseIndex % 8 === 2;
  const missingCerts = caseIndex % 8 === 4;
  const skills = sample(rng, prof.skills, Math.min(7, prof.skills.length));
  const truth = {
    name,
    targetTitle: experience[0] ? experience[0].title : prof.titles[0],
    email: `${slug}${caseIndex}@example.com`,
    phone: `${dial} 90000000${String(10 + (caseIndex % 80))}`,
    location,
    linkedin: `linkedin.com/in/${slug}`,
    github: professionKey === 'data' || professionKey === 'swe' || professionKey === 'fresher' ? `github.com/${slug.replace('-', '')}` : '',
    portfolio: '',
    summary: missingSummary ? '' : `${prof.titles[1] || prof.titles[0]} with ${3 + (caseIndex % 6)}+ years of experience in ${skills.slice(0, 3).join(', ')}. Known for measurable results, clear communication and mentoring teammates.`,
    skills: { 'Core Skills': skills },
    experience,
    projects: missingProjects ? [] : [{
      name: prof.project[0], role: prof.project[1], tech: prof.project[2],
      period: caseIndex % 2 ? '07/2026' : 'Jan 2026 - Mar 2026',
      link: `github.com/${slug.replace('-', '')}/${prof.project[0].toLowerCase().replace(/[^a-z]+/g, '-')}`,
      bullets: [
        `Built ${prof.project[0]} end to end, covering design, implementation and documentation.`,
        'Published the project with a README, sample data and usage examples.'
      ]
    }],
    education: [{
      degree: prof.degree[0], institution: prof.degree[1], location: '',
      year: caseIndex % 3 === 0 ? `Graduated ${2018 + (caseIndex % 6)}` : String(2018 + (caseIndex % 6))
    }],
    certifications: missingCerts ? [] : [...prof.certs]
  };
  if (missingSummary) tags.push('missing-summary');
  if (missingProjects) tags.push('missing-projects');
  if (missingCerts) tags.push('missing-certifications');
  return { truth, tags };
}

/* ---------- rendering truth -> extracted text + layout blocks ---------- */

function block(text, x, y, width, fontSize) {
  return { text, x, y, width: width || Math.min(540, 36 + text.length * 5), fontSize: fontSize || 11, fonts: ['Helvetica'] };
}

function sectionLines(truth, headings, opts) {
  const b = opts.bullet || '•';
  const secs = {};
  if (truth.summary) secs.summary = [headings.summary, truth.summary];
  const skillList = Object.values(truth.skills).flat();
  if (opts.skillBars) {
    secs.skills = [headings.skills, ...skillList.map((s, i) => `${s} ${'█'.repeat(4 + (i % 4))}${'░'.repeat(2)}`)];
  } else if (opts.skillFormat === 'pipe') {
    secs.skills = [headings.skills, skillList.join(' | ')];
  } else if (opts.skillFormat === 'bullets') {
    secs.skills = [headings.skills, ...skillList.map(s => `${b} ${s}`)];
  } else {
    secs.skills = [headings.skills, skillList.join(', ')];
  }
  secs.experience = [headings.experience];
  for (const e of truth.experience) {
    if (opts.table) {
      secs.experience.push(`${e.title} | ${e.company} | ${e.period}`);
    } else if (opts.dateSeparateLine) {
      secs.experience.push(e.title, e.company, e.period);
    } else if (opts.companyFirst) {
      secs.experience.push(e.company, `${e.title} | ${e.period}`);
    } else {
      secs.experience.push(e.title, `${e.company} | ${e.period}`);
    }
    for (const bl of e.bullets) secs.experience.push(`${b} ${bl}`);
  }
  if (truth.projects.length) {
    secs.projects = [headings.projects];
    for (const p of truth.projects) {
      if (opts.wrapped) {
        const words = p.name.split(' ');
        const mid = Math.ceil(words.length / 2);
        secs.projects.push(words.slice(0, mid).join(' '), `${words.slice(mid).join(' ')} ${p.period}`);
        const link = p.link;
        secs.projects.push(link.slice(0, Math.ceil(link.length / 2)) + '-', link.slice(Math.ceil(link.length / 2)));
      } else if (opts.dateSeparateLine) {
        secs.projects.push(p.name, p.period);
      } else {
        secs.projects.push(`${p.name} ${p.period}`);
      }
      secs.projects.push(`${p.role} • ${p.tech}`);
      if (!opts.wrapped) secs.projects.push(p.link);
      for (const bl of p.bullets) secs.projects.push(`${b} ${bl}`);
    }
  }
  secs.education = [headings.education, ...truth.education.map(e =>
    opts.table ? `${e.degree} | ${e.institution} | ${e.year}` : `${e.degree} - ${e.institution} • ${e.year}`)];
  if (truth.certifications.length) {
    secs.certifications = [headings.certifications, ...truth.certifications.map(c => `${b} ${c}`)];
  }
  return secs;
}

function contactLines(truth, style) {
  const links = [truth.linkedin, truth.github].filter(Boolean);
  if (style === 'labels') {
    return [
      `Phone: ${truth.phone}`, `Email: ${truth.email}`, `Location: ${truth.location}`,
      `LinkedIn: ${truth.linkedin}`, ...(truth.github ? [`GitHub: ${truth.github}`] : [])
    ];
  }
  if (style === 'icons') {
    return [`✉ ${truth.email}  ☎ ${truth.phone}  ⌂ ${truth.location}`, ...links];
  }
  if (style === 'stacked') {
    return [truth.email, truth.phone, truth.location, ...links];
  }
  return [`${truth.email} | ${truth.phone} | ${truth.location}`, links.join(' | ')];
}

function renderCase(truth, layout, rng, caseIndex) {
  const tags = [];
  let headings = HEADINGS.standard;
  let opts = { bullet: pick(rng, ['•', '•', '-', '▪']), skillFormat: pick(rng, ['comma', 'pipe', 'bullets']) };
  let order = ['summary', 'skills', 'experience', 'projects', 'education', 'certifications'];
  let contactStyle = 'inline';
  let nameLine = truth.name;
  let titleLine = truth.targetTitle;

  if (layout === 'canva') {
    headings = HEADINGS.decorative; opts.skillBars = true; opts.dateSeparateLine = true;
    contactStyle = 'icons'; nameLine = truth.name.toUpperCase(); tags.push('skill-bars', 'decorative-headings');
  } else if (layout === 'table-like') {
    opts.table = true; headings = HEADINGS.caps; tags.push('table-rows');
  } else if (layout === 'header-labels') {
    contactStyle = 'labels'; opts.companyFirst = caseIndex % 2 === 0; tags.push('labelled-contact');
  } else if (layout === 'shuffled-synonyms') {
    headings = HEADINGS.synonyms;
    order = ['projects', 'experience', 'education', 'skills', 'summary', 'certifications'];
    tags.push('shuffled-sections', 'synonym-headings');
  } else if (layout === 'wrapped') {
    opts.wrapped = true; contactStyle = 'stacked'; tags.push('wrapped-title-link');
  } else if (layout === 'minimal-missing') {
    headings = HEADINGS.caps; contactStyle = 'stacked';
    order = ['experience', 'skills', 'education', 'projects', 'certifications', 'summary'];
  } else if (layout === 'two-column') {
    headings = HEADINGS.caps;
  }

  const secs = sectionLines(truth, headings, opts);
  const header = [nameLine, titleLine, ...contactLines(truth, contactStyle)];

  let textLines; let blocks = [];
  if (layout === 'two-column') {
    // Sidebar: contact, skills, education, certifications. Main: summary, experience, projects.
    const sidebar = [...contactLines(truth, 'stacked'), ...(secs.skills || []), ...(secs.education || []), ...(secs.certifications || [])];
    const main = [nameLine, titleLine, ...(secs.summary || []), ...(secs.experience || []), ...(secs.projects || [])];
    // Extracted text interleaves columns row-by-row (the classic PDF failure).
    textLines = [];
    const rows = Math.max(sidebar.length, main.length);
    for (let i = 0; i < rows; i++) {
      if (main[i]) textLines.push(main[i]);
      if (sidebar[i]) textLines.push(sidebar[i]);
    }
    main.forEach((t, i) => blocks.push(block(t, 215, 40 + i * 16, 360, i === 0 ? 20 : 11)));
    sidebar.forEach((t, i) => blocks.push(block(t, 36, 40 + i * 16, 155, 10)));
    tags.push('sidebar-interleaved-text');
  } else {
    textLines = [...header];
    for (const key of order) if (secs[key]) textLines.push(...secs[key]);
    textLines.forEach((t, i) => blocks.push(block(t, 36, 40 + i * 16, 540, i === 0 ? 20 : 11)));
  }

  const text = textLines.join('\n');
  const bundle = {
    format: 'pdf',
    fileName: 'synthetic-resume.pdf',
    text,
    images: [],
    document: null,
    warnings: [],
    structured: null,
    layout: {
      type: 'pdf-layout', pageCount: 1,
      pages: [{ page: 1, width: 612, height: 792, blocks, links: [truth.linkedin, truth.github].filter(Boolean).map(l => 'https://' + l) }]
    }
  };
  return { bundle, tags };
}

function generateDataset({ seed = 20261223, count = 80 } = {}) {
  const rng = mulberry32(seed);
  const professionKeys = Object.keys(PROFESSIONS);
  const cases = [];
  for (let i = 0; i < count; i++) {
    const layout = LAYOUTS[i % LAYOUTS.length];
    const profession = professionKeys[i % professionKeys.length];
    const { truth, tags } = buildTruth(rng, profession, i);
    const rendered = renderCase(truth, layout, rng, i);
    cases.push({
      id: `case-${String(i + 1).padStart(3, '0')}`,
      layout, profession,
      tags: [...tags, ...rendered.tags],
      truth,
      bundle: rendered.bundle
    });
  }
  return cases;
}

module.exports = { generateDataset, LAYOUTS, PROFESSIONS, mulberry32 };
