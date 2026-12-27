/**
 * ResuCraft Automated Regression & Quality Test Suite
 * Run: npm test
 */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { execSync } = require('child_process');

let passed = 0;
const queue = [];
function test(name, fn) {
  queue.push({ name, fn });
}

async function runAll() {
  console.log('\n=== ResuCraft Automated Quality Suite ===\n');
  for (const t of queue) {
    try {
      await t.fn();
      console.log(`  PASS  ${t.name}`);
      passed++;
    } catch (err) {
      console.error(`  FAIL  ${t.name}\n        ${err.message}`);
      process.exitCode = 1;
    }
  }
  console.log(`\n${passed}/${queue.length} tests passed.\n`);
}

// 1. JS Syntax Checks
test('All JS & serverless files pass Node syntax check', () => {
  const files = [
    'js/app.js', 'js/engine.js', 'js/parser-v3.js', 'js/resume-parser.js',
    'js/templates.js', 'js/sample-data.js', 'js/chat-corrections.js',
    'js/production-shell.js', 'api/parse-resume.js', 'netlify/functions/parse-resume.js',
    'api/_lib/production.mjs', 'api/config.mjs', 'api/health.mjs',
    'api/telemetry.mjs', 'api/billing.mjs', 'api/razorpay-webhook.mjs', 'api/account.mjs'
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
vm.runInContext(fs.readFileSync('js/parser-v3.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/resume-parser.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/templates.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('js/chat-corrections.js', 'utf8'), ctx);

const parser = ctx.window.resumeParser;
const engine = ctx.window.resumeEngine;
const templates = ctx.window.resumeTemplates;
const chat = ctx.window.ResuCraftChat;

// 4. Non-Tech Pharmacy Persona (Vivek Aradhya)
test('Pharmacy resume parses title/company accurately and never leaks tech/Titan/Amazon', () => {
  const vivekText = `Vivek ARADHYA
+91 9000000001 | candidate1@example.com | linkedin.com/in/candidate-1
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
candidate2@example.com | +91 9000000002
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

// 7. Real 2-Page Analytics Resume (Dineshkumar D)
test('2-page analytics resume parses name, summary, role/client, 17 bullets, projects, achievements, and education accurately', () => {
  const dineshText = `DINESHKUMAR D
ANALYST | BUSINESS ANALYTICS | SQL | TABLEAU | LOOKER | POWER BI
+91 9000000003 | candidate3@example.com
PROFILE SUMMARY
Analyst with 6+ years of experience delivering business insights, data analysis, dashboard development, stakeholder management, and reporting automation for large-scale eCommerce platforms. Skilled in SQL, Adobe Analytics, Tableau, Looker, Power BI, and Excel VBA with strong expertise in KPI reporting, customer journey analysis, A/B testing, and data-driven decision making.
WORK EXPERIENCE
Group Leader – Digital Analytics & eCommerce Insights | Lumina Datamatics
(Client: Walmart - US Retail)
Sep 2020 - Present
• Analyzed customer behavior and large-scale business datasets using Adobe Analytics and SQL, identifying trends that improved conversion rate, engagement, and business performance.
Defined and tracked key KPIs including Conversion Rate, Revenue, AOV, Traffic, and Funnel Drop-offs, enabling data-driven optimization
Monitored data quality and reporting accuracy, ensuring reliable insights for business stakeholders and decision-making.
Translated business requirements into reporting solutions and actionable insights to support strategic decision-making.
Wrote and executed SQL queries (JOINs, aggregations, filtering) to extract and validate large datasets for reporting and analysis
Conducted A/B testing and statistical analysis to validate performance improvements and optimize digital experiences
Partnered with business stakeholders to gather requirements and translate business needs into actionable analytics solutions.
• Collaborated with business, marketing, and technology teams to gather reporting requirements, define tracking specifications, and ensure accurate data collection.
• Analyzed performance of homepage, category pages, and campaigns (TTO, promotions) to optimize digital merchandising strategies
• Automated reporting using Excel VBA & Power Query, reducing manual effort by 40–50% and improving accuracy
• Developed scalable reporting frameworks and automation processes, improving team productivity and turnaround time
• Performed SEO and search analytics using BrightEdge & Google Search Console, driving organic traffic improvements
• Performed large-scale data extraction, validation, and analysis using SQL to identify trends and business opportunities.
• Developed dashboards and reporting frameworks using Tableau, Looker, and Adobe Analytics to support strategic decision-making.
Presented insights and recommendations through Weekly and Monthly Business Reviews, enabling data-driven business decisions.
Acted as Primary Point of Contact (POC) for US stakeholders, influencing decisions through data storytelling and insights
• Led a team in an Agile environment, mentoring analysts and ensuring delivery during high-impact business events
PROJECTS & VIRTUAL EXPERIENCE
Deloitte Australia – Data Analytics Job Simulation (Forage)
April 2026
• Completed a Deloitte simulation focused on data analytics and forensic technology use cases
• Built an interactive Tableau dashboard to visualize insights and support business decision-making
• Performed data classification and analysis using Excel, identifying trends and deriving actionable conclusions
• Applied structured problem-solving and communicated insights in a stakeholder-friendly format
Power BI Dashboard Projects (Self-Driven)
Apr 2026
• Developed interactive dashboards for sales performance and customer analysis, identifying key trends and business insights
• Designed and implemented KPIs (Revenue, Growth, Customer Segmentation) to track and measure performance
KEY SKILLS
Analytics & Visualization:
Adobe Analytics, Tableau, Power BI, Looker, Dashboard Development, KPI Reporting
Data & Querying:
SQL (Joins, Aggregations, Data Extraction, Data Validation), Data Analysis, Data Modeling Concepts
Business Analytics:
Requirements Gathering, Stakeholder Management, Business Insights, Data Storytelling
Additional Exposure:
Power BI Data Modeling, Google Standard SQL, Data Governance Concepts
ACHIEVEMENTS
• Star Performer Award – Recognized for delivering high-impact analytics and business insights
• Excellence in Execution – For driving efficiency and improving reporting processes
EDUCATION
Bachelor of Technology (Computer Science & Engineering)
Manakula Vinayagar Institute of Technology, Puducherry
2015 - 2019`;

  const parsed = parser.parseText(dineshText);
  assert.strictEqual(parsed.name, 'DINESHKUMAR D');
  assert.ok(parsed.summary.startsWith('Analyst with 6+ years'), 'Summary should parse cleanly');
  assert.strictEqual(parsed.experience.length, 1, 'Should have 1 experience entry');
  assert.strictEqual(parsed.experience[0].title, 'Group Leader – Digital Analytics & eCommerce Insights');
  assert.ok(parsed.experience[0].company.includes('Lumina Datamatics'));
  assert.strictEqual(parsed.experience[0].period, 'Sep 2020 - Present');
  assert.strictEqual(parsed.experience[0].bullets.length, 17, `Expected 17 separate bullets, got ${parsed.experience[0].bullets.length}`);
  assert.strictEqual(parsed.projects.length, 2, `Expected 2 projects, got ${parsed.projects.length}`);
  assert.ok(parsed.projects[0].name.includes('Deloitte Australia'));
  assert.strictEqual(parsed.certifications.length, 2, 'Achievements should parse cleanly without polluting Skills');
  assert.strictEqual(parsed.education.length, 1, `Expected 1 education entry, got ${parsed.education.length}`);
  assert.ok(parsed.education[0].degree.includes('Bachelor of Technology'));
  assert.ok(parsed.education[0].institution.includes('Manakula Vinayagar'));
  assert.strictEqual(parsed.education[0].year, '2015 - 2019');
  const skillsText = JSON.stringify(parsed.skills);
  assert.ok(!skillsText.includes('ACHIEVEMENTS') && !skillsText.includes('Deloitte'), 'Skills must not swallow Achievements or Projects');
});

// 8. Coordinate-Sorted PDF Reconstruction & Anti-Kerning Split Test
test('PDF item reconstruction sorts out-of-order streams by visual Y/X and joins kerning-split words', async () => {
  const mockPdfItems = [
    // Paint stream puts footer/role AFTER bullets, and splits "Monitored" across two runs with 0.2pt gap
    { str: 'Mon', transform: [1, 0, 0, 10, 40, 600], width: 20 },
    { str: 'itored', transform: [1, 0, 0, 10, 60.2, 600], width: 24 },
    { str: 'data quality', transform: [1, 0, 0, 10, 88, 600], width: 55 },
    { str: 'Sep 2020 - Present', transform: [1, 0, 0, 10, 40, 630], width: 90 },
    { str: 'Group Leader | Lumina Datamatics', transform: [1, 0, 0, 11, 40, 650], width: 180 },
    { str: 'WORK EXPERIENCE', transform: [1, 0, 0, 12, 40, 680], width: 120 },
    { str: 'DINESHKUMAR', transform: [1, 0, 0, 18, 200, 740], width: 140 },
    { str: 'D', transform: [1, 0, 0, 18, 345, 740], width: 12 }
  ];

  // Temporarily mock pdfjsLib in sandbox
  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: mockPdfItems })
        })
      })
    })
  };

  const fakeFile = { name: 'dinesh.pdf', arrayBuffer: async () => new ArrayBuffer(8) };
  const extracted = await parser.extractTextFromFile(fakeFile);
  const lines = extracted.trim().split('\n');
  assert.strictEqual(lines[0], 'DINESHKUMAR D');
  assert.strictEqual(lines[1], 'WORK EXPERIENCE');
  assert.strictEqual(lines[2], 'Group Leader | Lumina Datamatics');
  assert.strictEqual(lines[3], 'Sep 2020 - Present');
  assert.strictEqual(lines[4], 'Monitored data quality');
});

// 9. Arlin Joshua Complete Fresher/Internships Resume Test
test('Arlin Joshua resume separates PROJECT, INTERNSHIPS, EDUCATION, and COURSES cleanly with zero Skills leakage', () => {
  const arlinText = `Arlin Joshua
candidate4@example.com| +91 9000000004|Bengaluru, Karnataka.
GitHub: github.com/candidate-2 | LinkedIn: candidate-2
PROFILE SUMMARY
Self-motivated, organized, and efficient data analyst with hands-on training in Python, SQL, Excel, and Power BI, along with internship experience in data management and reporting. Skilled in cleaning, analyzing, and visualizing data to generate meaningful insights, with strong problem-solving and communication abilities.
SKILLS
• Core Analytics & Data Tools: Advanced Excel (VLOOKUP, Pivot Tables, COUNTIFS), SQL (Joins, Aggregations, Subqueries, Window Functions)
• Data Visualization & Reporting: Power BI (Interactive Dashboards, DAX)
• Programming & Libraries: Python (Pandas, NumPy, Matplotlib, Seaborn)
• Other Skills: Data Cleaning, Data Visualization, Git, GitHub, VS Code, Prompt Engineering
• Soft Skills: Communication, Teamwork, Problem-solving
• Languages: English, Malayalam, Tamil, Kannada
PROJECT
Superstore-Sales Analysis 07/2026
• Performed end-to-end data analysis using Python, SQL, and Power BI.
• Cleaned and processed 10, 000+ rows of sales data using Pandas.
• Used SQL to extract key business insights from structured datasets.
• Built interactive Power BI dashboard to track sales, profit, and trends.
• Identified top-performing products and regional sales patterns.
• Published project on GitHub (link).
INTERNSHIPS
Professional Training – Data Analytics
Data Analytics Trainee at JSpiders 11/2025 – 10/2026
• Completed training in Python, NumPy, Pandas, SQL, Power BI and Excel.
• Practiced data cleaning, transformation, and analysis on real datasets.
• Built basic visualizations and insights using Python and SQL.
Rats Technologies
Operations & Data Support Intern 01/2025 – 03/2025
• Managed trainee admissions and maintained structured data records.
• Organized and cleaned student data for tracking and reporting.
• Assisted in frontend development for internal tools.
• Created structured documentation for training programs.
EDUCATION
Bangalore North University   KGF, Karnataka
Bachelor Of Computer Applications CGPA: 8.52 (A+)   Graduated: 2025
COURSES
• Data Analytics Course – Q & J Spiders
• ChatGPT, Generative AI & Prompt Engineering Masterclass – Udemy
• 90 Days Internship in Data Support and Management – Rats Technologies`;

  const parsed = parser.parseText(arlinText);
  assert.strictEqual(parsed.name, 'Arlin Joshua');
  assert.strictEqual(parsed.email, 'candidate4@example.com');
  assert.strictEqual(parsed.linkedin, 'linkedin.com/in/candidate-2');
  assert.strictEqual(parsed.github, 'github.com/candidate-2');
  assert.ok(parsed.summary.includes('Self-motivated'), 'Summary extracted cleanly');

  // Skills must NOT contain PROJECT or INTERNSHIPS
  const skillsStr = JSON.stringify(parsed.skills);
  assert.ok(!skillsStr.includes('Superstore-Sales') && !skillsStr.includes('JSpiders'), 'Skills must not swallow PROJECT or INTERNSHIPS');

  // PROJECT must parse cleanly with 10,000+ fixed
  assert.strictEqual(parsed.projects.length, 1, `Expected 1 project, got ${parsed.projects.length}`);
  assert.strictEqual(parsed.projects[0].name, 'Superstore-Sales Analysis');
  assert.strictEqual(parsed.projects[0].period, '07/2026');
  assert.strictEqual(parsed.projects[0].bullets.length, 6, 'Project should have 6 bullets');
  assert.ok(parsed.projects[0].bullets[1].includes('10,000+'), 'Should fix "10, 000+" to "10,000+"');

  // INTERNSHIPS must parse into 2 experience roles cleanly
  assert.strictEqual(parsed.experience.length, 2, `Expected 2 internships, got ${parsed.experience.length}`);
  assert.strictEqual(parsed.experience[0].company, 'JSpiders');
  assert.ok(parsed.experience[0].title.includes('Data Analytics Trainee'));
  assert.strictEqual(parsed.experience[1].title, 'Operations & Data Support Intern');
  assert.strictEqual(parsed.experience[1].company, 'Rats Technologies');
  assert.strictEqual(parsed.experience[1].bullets.length, 4);

  // EDUCATION must NOT swallow COURSES or retain "Graduated:"
  assert.strictEqual(parsed.education.length, 1, `Expected 1 education entry, got ${parsed.education.length}`);
  assert.strictEqual(parsed.education[0].institution, 'Bangalore North University');
  assert.strictEqual(parsed.education[0].location, 'KGF, Karnataka');
  assert.ok(!parsed.education[0].degree.includes('Graduated'), 'Degree should not include "Graduated:"');
  assert.strictEqual(parsed.education[0].year, '2025');

  // COURSES must parse cleanly into 3 items
  assert.strictEqual(parsed.certifications.length, 3, `Expected 3 courses, got ${parsed.certifications.length}`);
});

// 10. Vercel API Adapter Check
test('Vercel /api/parse-resume adapter exports valid handler', () => {
  const fn = require('../api/parse-resume.js');
  assert.strictEqual(typeof fn, 'function');
});

// 11. Keerthna-Style Name-Title Split, ASCII Rule Stripping, C/R Skills, Unlabeled Summary & Declaration Guard
test('Header Name - Title splits cleanly, strips ASCII divider lines, keeps C/R skills, and blocks Declaration leakage', () => {
  const keerthnaText = `KEERTHNA ANNADURAI JAYA - DATA ANALYST
candidate5@example.com | 9000000005 | Bengaluru, Karnataka
----------------------------------------------------------------------------
Data Analyst with 3+ years of experience building scalable SQL and Python reporting solutions and executive Power BI dashboards across retail and IT services.
============================================================================
SKILLS
----------------------------------------------------------------------------
Programming & Database: SQL (Amazon Redshift, MySQL), Python (Pandas, Gspread, Matplotlib), R
BI & Reporting: Power BI, Advanced Excel, Dashboard Development, KPI Reporting
Business Analytics: Business Analysis, Cost Optimization, Stakeholder Management, Requirements Gathering,
----------------------------------------------------------------------------
----------------------------------------------------------------------------
EXPERIENCE
----------------------------------------------------------------------------
Data Analyst
More Retail, Bengaluru   May 2025 - Present
• Built centralized analytics and reporting solution with SQL and Python, using 2M+ records across 10,000+ employees, reducing manual effort by 95%.
• Automated manpower cost consolidation across 8+ DCs and 30+ stakeholders using Python and Redshift.
Data Analyst
Mphasis, Chennai   Jun 2022 - Apr 2025
• Analyzed sales and revenue trends using SQL and Power BI contributing to a 20% improvement in reporting effectiveness.
EDUCATION
____________________________________________________________________________
B.Tech Computer Science
Anna University   2018 - 2022
CGPA: 8.7 / 10
DECLARATION
I hereby declare that all information furnished above is true to the best of my knowledge.`;

  const parsed = parser.parseText(keerthnaText);
  assert.strictEqual(parsed.name, 'KEERTHNA ANNADURAI JAYA');
  assert.strictEqual(parsed.targetTitle, 'Data Analyst');
  assert.strictEqual(parsed.location, 'Bengaluru, Karnataka');
  assert.ok(parsed.summary.includes('3+ years of experience'), 'Unlabeled intro summary should be captured');

  const skillsStr = JSON.stringify(parsed.skills);
  assert.ok(!skillsStr.includes('---') && !skillsStr.includes('==='), 'Skills must never contain ASCII divider lines');
  assert.ok(parsed.skills['Programming & Database'].includes('R'), 'Single-letter skill R must be preserved');
  assert.ok(parsed.skills['Business Analytics'].includes('Requirements Gathering'), 'Trailing-comma skill line must keep last item cleanly');

  assert.strictEqual(parsed.experience.length, 2, 'Expected 2 experience roles');
  assert.strictEqual(parsed.experience[0].company, 'More Retail, Bengaluru');
  assert.strictEqual(parsed.experience[1].company, 'Mphasis, Chennai');

  assert.strictEqual(parsed.education.length, 1, 'Declaration and CGPA line must not create extra Education rows');
  assert.ok(parsed.education[0].degree.includes('CGPA: 8.7 / 10'), 'Standalone CGPA line should attach to prior degree');
  assert.ok(!JSON.stringify(parsed.education).includes('hereby declare'), 'Declaration must not leak into Education');
});

// 12. Tracked-out Headers, Tight Hyphen Name-Role, Date Bullet Safety, and Single-Line Pipe Experience
test('Handles tracked-out spaced headers, tight Name-Role hyphen, pipe-delimited single-line roles, and bare year lines', () => {
  const spacedText = `PRIYA SHARMA-BUSINESS ANALYST
priya@example.com | +91 9000000002
S K I L L S
Tools: SQL, Power BI, C
E X P E R I E N C E
Business Analyst | Acme Corp   Jan 2023 - Present
• Automated weekly KPI decks for 15 stakeholders.
2022 - 2025 should stay intact in bullets or dates`;

  const parsed = parser.parseText(spacedText);
  assert.strictEqual(parsed.name, 'PRIYA SHARMA');
  assert.strictEqual(parsed.targetTitle, 'Business Analyst');
  assert.ok(parsed.skills['Tools'].includes('C'), 'Single-letter C skill should be preserved');
  assert.strictEqual(parsed.experience.length, 1);
  assert.strictEqual(parsed.experience[0].title, 'Business Analyst');
  assert.strictEqual(parsed.experience[0].company, 'Acme Corp');
  assert.strictEqual(parsed.experience[0].period, 'Jan 2023 - Present');
});

// 13. 2-Column PDF Reconstruction Splits Sidebar and Main Body Cleanly
test('PDF item reconstruction separates true 2-column sidebar layout from main content without row-merging', async () => {
  const twoColItems = [
    // Header spanning full width
    { str: 'ANANYA RAO', transform: [1, 0, 0, 18, 40, 760], width: 150 },
    // Left sidebar column (x: 40..170)
    { str: 'SKILLS', transform: [1, 0, 0, 11, 40, 700], width: 60 },
    { str: 'Python, SQL, Tableau', transform: [1, 0, 0, 10, 40, 680], width: 120 },
    { str: 'Excel, Power BI', transform: [1, 0, 0, 10, 40, 660], width: 110 },
    { str: 'EDUCATION', transform: [1, 0, 0, 11, 40, 620], width: 80 },
    { str: 'B.Sc. Statistics', transform: [1, 0, 0, 10, 40, 600], width: 95 },
    { str: 'Christ University', transform: [1, 0, 0, 10, 40, 580], width: 100 },
    // Pure divider rule items across column should be ignored
    { str: '----------------', transform: [1, 0, 0, 10, 40, 720], width: 450 },
    // Right main column (x: 230..540) overlapping same Y heights!
    { str: 'SUMMARY', transform: [1, 0, 0, 11, 230, 700], width: 80 },
    { str: 'Analytical professional experienced in retail forecasting.', transform: [1, 0, 0, 10, 230, 680], width: 290 },
    { str: 'EXPERIENCE', transform: [1, 0, 0, 11, 230, 650], width: 90 },
    { str: 'Data Analyst', transform: [1, 0, 0, 10, 230, 630], width: 100 },
    { str: 'Flipkart | Jan 2023 - Present', transform: [1, 0, 0, 10, 230, 610], width: 180 },
    { str: '• Built automated inventory forecasting models across 50K+ SKUs.', transform: [1, 0, 0, 10, 230, 590], width: 310 }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: twoColItems })
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'twocol.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  assert.ok(!extracted.includes('---'), 'Horizontal rule items must be stripped');
  assert.ok(extracted.includes('SKILLS\nPython, SQL, Tableau'), 'Left column Skills must stay grouped cleanly');
  assert.ok(extracted.includes('EXPERIENCE\nData Analyst\nFlipkart'), 'Right column Experience must stay grouped cleanly');

  const parsed = parser.parseText(extracted);
  assert.strictEqual(parsed.name, 'ANANYA RAO');
  assert.ok(parsed.skills['Technical Skills'].includes('Python'));
  assert.strictEqual(parsed.experience[0].company, 'Flipkart');
  assert.strictEqual(parsed.education[0].institution, 'Christ University');
});

// 14. Gemini Output Normalizer Compatibility Check
test('normalizeGeminiOutput aligns project tech, education institution, and skill schemas cleanly', () => {
  const aiRaw = {
    name: 'Test Candidate',
    targetTitle: 'Data Analyst',
    skills: { technical: ['SQL', '---', 'Python'], tools: ['Power BI'] },
    projects: [{ name: 'Churn Model', techStack: 'Python, scikit-learn', bullets: ['Built churn classifier with 0.89 AUC.'] }],
    education: [{ degree: 'B.E. ECE', school: 'NIT Trichy', year: '2021' }],
    certifications: [{ name: 'PL-300', issuer: 'Microsoft', year: '2024' }]
  };
  const out = parser.normalizeGeminiOutput(aiRaw);
  assert.deepStrictEqual(out.skills['Technical Skills'], ['SQL', 'Python']);
  assert.deepStrictEqual(out.skills['Tools & Platforms'], ['Power BI']);
  assert.strictEqual(out.projects[0].tech, 'Python, scikit-learn');
  assert.strictEqual(out.education[0].institution, 'NIT Trichy');
  assert.strictEqual(out.certifications[0], 'PL-300 - Microsoft - 2024');
});

// 15. Complete Keerthna PDF Layout: Wrapped Unlabeled Summary, PDF Annotations, Colon Education + Month-Year, & Named Bullet Projects
test('Complete Keerthna PDF parses full wrapped summary, PDF annotations, B.Tech:College+Jul 2018-Jul 2022, and 3 named projects', async () => {
  const mockItems = [
    { str: 'Keerthna Annadurai Jaya - Data Analyst', transform: [1, 0, 0, 14, 150, 775], width: 250 },
    { str: '● Phone : 9000000005 ● candidate5@example.com ● Linkedin ● Portfolio ●', transform: [1, 0, 0, 10, 80, 760], width: 420 },
    { str: '—------------------------------------------------------------------------------------', transform: [1, 0, 0, 10, 40, 748], width: 500 },
    { str: 'Business Data Analyst with 4.5 years of experience leveraging SQL, Python and Power BI to deliver business intelligence,', transform: [1, 0, 0, 10, 40, 730], width: 500 },
    { str: 'analytics automation and data driven solutions. Experienced in handling large scale datasets, ETL workflows, data validation, KPI', transform: [1, 0, 0, 10, 40, 718], width: 500 },
    { str: 'reporting and translating complex business requirements into actionable insights that improve operational efficiency and business', transform: [1, 0, 0, 10, 40, 706], width: 500 },
    { str: 'decisions.', transform: [1, 0, 0, 10, 40, 694], width: 60 },
    { str: 'Professional Experience', transform: [1, 0, 0, 11, 200, 675], width: 150 },
    { str: 'Data Analyst - More Retail , Bengaluru', transform: [1, 0, 0, 10, 40, 660], width: 220 },
    { str: 'May 2025 - Present', transform: [1, 0, 0, 10, 460, 660], width: 90 },
    { str: '● Automated manpower cost consolidation across 8+ DCs.', transform: [1, 0, 0, 10, 40, 645], width: 320 },
    { str: 'Education', transform: [1, 0, 0, 11, 240, 610], width: 80 },
    { str: 'B.Tech - IT : College Of Engineering, Guindy, Anna University', transform: [1, 0, 0, 10, 40, 595], width: 340 },
    { str: 'Jul 2018 - Jul 2022', transform: [1, 0, 0, 10, 460, 595], width: 90 },
    { str: 'Personal Projects', transform: [1, 0, 0, 11, 220, 560], width: 120 },
    { str: '● Performance Analytics Dashboard : Developed an interactive Power BI dashboard to track workforce KPIs.', transform: [1, 0, 0, 10, 40, 545], width: 480 },
    { str: '● Customer Churn Analytics : Analyzed key insights using Python to identify churn drivers.', transform: [1, 0, 0, 10, 40, 530], width: 460 },
    { str: '● E-commerce Customer Journey & Conversion Analytics : Leveraged SQL and Power BI to analyse funnels.', transform: [1, 0, 0, 10, 40, 515], width: 480 }
  ];
  const mockAnnots = [
    { subtype: 'Link', url: 'http://www.linkedin.com/in/candidate-3/', rect: [373, 756, 413, 768] },
    { subtype: 'Link', url: 'http://keerthnaaj.wixsite.com/my-data-portfolio', rect: [422, 756, 462, 768] }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getViewport: () => ({ height: 792 }),
          getTextContent: async () => ({ items: mockItems }),
          getAnnotations: async () => mockAnnots
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'keerthna.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  const parsed = parser.parseText(extracted);

  assert.strictEqual(parsed.name, 'Keerthna Annadurai Jaya');
  assert.strictEqual(parsed.targetTitle, 'Data Analyst');
  assert.strictEqual(parsed.linkedin, 'linkedin.com/in/candidate-3');
  assert.strictEqual(parsed.portfolio, 'http://keerthnaaj.wixsite.com/my-data-portfolio');
  assert.ok(parsed.summary.endsWith('business decisions.'), `Expected full summary ending in 'business decisions.', got: ${parsed.summary}`);
  assert.strictEqual(parsed.education.length, 1);
  assert.strictEqual(parsed.education[0].degree, 'B.Tech - IT');
  assert.strictEqual(parsed.education[0].institution, 'College Of Engineering, Guindy, Anna University');
  assert.strictEqual(parsed.education[0].year, 'Jul 2018 - Jul 2022');
  assert.strictEqual(parsed.projects.length, 3, `Expected 3 distinct projects, got ${parsed.projects.length}`);
  assert.strictEqual(parsed.projects[0].name, 'Performance Analytics Dashboard');
  assert.strictEqual(parsed.projects[1].name, 'Customer Churn Analytics');
  assert.strictEqual(parsed.projects[2].name, 'E-commerce Customer Journey & Conversion Analytics');
});

// 16. Canva 2-Column Sidebar PDF (Gagana Mattad Style): Padded Box Widths, CONTACT/PROFILE Isolation, Tracked KEY SKILLS, & LinkedIn Fallback
test('Canva 2-col sidebar PDF splits padded boxes, never uses CONTACTPROFILE as name, separates LANGUAGES from PROFILE, and catches K E Y S K I L L S', async () => {
  const gaganaItems = [
    // Left sidebar items (with inflated Canva bounding width w=190 on "CONTACT"!)
    { str: 'CONTACT', transform: [1, 0, 0, 12, 40, 690], width: 190 },
    { str: '+91 9000000006', transform: [1, 0, 0, 10, 40, 670], width: 110 },
    { str: 'candidate6@example.com', transform: [1, 0, 0, 10, 40, 655], width: 145 },
    { str: 'linkedin.com/in/candidate-4', transform: [1, 0, 0, 9, 40, 640], width: 155 },
    { str: 'SKILLS', transform: [1, 0, 0, 11, 40, 600], width: 60 },
    { str: 'OS: Linux (RedHat), Windows, MAC', transform: [1, 0, 0, 9.5, 40, 580], width: 140 },
    { str: 'AWS: EC2, S3, IAM, RDS, VPC, CloudWatch', transform: [1, 0, 0, 9.5, 40, 565], width: 145 },
    { str: 'Programming & Scripting: Python, C, SQL', transform: [1, 0, 0, 9.5, 40, 550], width: 145 },
    { str: 'LANGUAGES', transform: [1, 0, 0, 11, 40, 510], width: 80 },
    { str: 'ENGLISH, HINDI, KANNADA', transform: [1, 0, 0, 9.5, 40, 495], width: 130 },

    // Right main column overlapping exact Y rows!
    { str: 'PROFILE', transform: [1, 0, 0, 12, 225, 690], width: 70 },
    { str: 'Enthusiastic and motivated tech fresher with a creative mindset and a strong willingness to', transform: [1, 0, 0, 10, 225, 670], width: 320 },
    { str: 'learn. Skilled in problem-solving, teamwork, and eager to contribute innovative solutions in a', transform: [1, 0, 0, 10, 225, 655], width: 320 },
    { str: 'dynamic work environment.', transform: [1, 0, 0, 10, 225, 640], width: 160 },
    { str: 'EXPERIENCE', transform: [1, 0, 0, 11, 225, 605], width: 90 },
    { str: 'Junior Process Engineer', transform: [1, 0, 0, 10.5, 225, 585], width: 150 },
    { str: 'Radial1   NOV 2024 - JUL 2025', transform: [1, 0, 0, 10, 225, 570], width: 280 },
    { str: '• Led standardization initiatives for tools, fixtures, and assembly techniques, improving consistency across production lines.', transform: [1, 0, 0, 10, 225, 550], width: 320 },
    { str: 'K E Y S K I L L S', transform: [1, 0, 0, 11, 225, 515], width: 110 },
    { str: 'LINUX: Configured and managed Virtual machines through VMware workstation, Monitoring the server', transform: [1, 0, 0, 10, 225, 495], width: 320 },
    { str: 'KEY PROJECTS', transform: [1, 0, 0, 11, 225, 465], width: 100 },
    { str: 'Deploying a Static Website on AWS S3 with CloudFront (APR, 2025)', transform: [1, 0, 0, 10, 225, 445], width: 300 },
    { str: '• Hosted static portfolio on Amazon S3 and configured CloudFront CDN for low-latency global delivery.', transform: [1, 0, 0, 10, 225, 430], width: 320 }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: gaganaItems })
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'gagana.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  const parsed = parser.parseText(extracted);

  assert.notStrictEqual(parsed.name, 'CONTACTPROFILE');
  assert.strictEqual(parsed.name, 'Candidate 4');
  assert.ok(parsed.summary.includes('Enthusiastic and motivated tech fresher'), 'PROFILE column should become summary cleanly');
  assert.ok(!JSON.stringify(parsed.skills['Languages'] || []).includes('Enthusiastic'), 'Languages must NOT swallow PROFILE summary');
  assert.strictEqual(parsed.experience.length, 1);
  assert.strictEqual(parsed.experience[0].bullets.length, 1);
  assert.ok(!parsed.experience[0].bullets[0].includes('K E Y'), 'Experience bullet must NOT swallow K E Y S K I L L S');
  assert.ok(parsed.skills['LINUX'] && parsed.skills['LINUX'].length > 0, 'KEY SKILLS tracked heading must route LINUX into skills');
  assert.strictEqual(parsed.projects.length, 1);
  assert.strictEqual(parsed.projects[0].name, 'Deploying a Static Website on AWS S3 with CloudFront');
  assert.strictEqual(parsed.projects[0].period, 'APR, 2025');
});

// 17. Direct Guard Against Glued CONTACTPROFILE + Embedded Tracked Header Inside Plain Text
test('Guards against CONTACTPROFILE blob and embedded K E Y S K I L L S header even without coordinate split', () => {
  const fusedText = `CONTACTPROFILE
+91 9000000006 | candidate6@example.com | linkedin.com/in/candidate-4
SKILLS
Languages: ENGLISH, HINDI, KANNADA
Enthusiastic and motivated tech fresher with a creative mindset and strong willingness to learn.
EXPERIENCE
Junior Process Engineer
Radial1   NOV 2024 - JUL 2025
• Led standardization across production lines. K E Y S K I L L S LINUX: Configured Virtual machines, Monitoring server`;

  const parsed = parser.parseText(fusedText);
  assert.strictEqual(parsed.name, 'Candidate 4');
  assert.ok(parsed.summary.includes('Enthusiastic and motivated'));
  assert.ok(!JSON.stringify(parsed.skills['Languages'] || []).includes('Enthusiastic'));
  assert.ok(!parsed.experience[0].bullets[0].includes('LINUX:'));
  assert.ok(parsed.skills['LINUX']);
});

// 18. Full Gagana Mattad Canva Resume (Actual Screenshot Layout): Banner + 2 Columns + 3 Education Levels + Wrapped Certs + 3 Paragraph Projects
test('Full Gagana Mattad Canva 2-col resume parses top banner, all 3 education degrees (BE/PUC/High School), wrapped certs, 5 exp bullets, and all 3 bulleted projects cleanly', async () => {
  const fullGaganaPdfItems = [
    // Centered full-width top banner (h=22 & h=11)
    { str: 'G A G A N A  M A T T A D  S', transform: [1, 0, 0, 22, 130, 765], width: 320 },
    { str: 'L I N U X  A D M I N ,  C L O U D  I N F R A ,  D E V O P S', transform: [1, 0, 0, 11, 150, 742], width: 280 },
    { str: '────────────────────────────────────────────────────────────────', transform: [1, 0, 0, 10, 50, 728], width: 490 },

    // Left Column (x: 50..185)
    { str: 'C O N T A C T', transform: [1, 0, 0, 12, 50, 705], width: 120 },
    { str: '+91 9000000006', transform: [1, 0, 0, 9.5, 65, 685], width: 95 },
    { str: 'candidate6@example.com', transform: [1, 0, 0, 9.5, 65, 668], width: 120 },
    { str: 'linkedin.com/in/candidate-4', transform: [1, 0, 0, 8.5, 65, 650], width: 125 },
    { str: 'Bangalore, Karnataka', transform: [1, 0, 0, 9.5, 65, 632], width: 105 },
    { str: 'S K I L L S', transform: [1, 0, 0, 11, 50, 600], width: 80 },
    { str: '• OS : Linux (RedHat), Windows, MAC', transform: [1, 0, 0, 9.5, 50, 582], width: 130 },
    { str: '• AWS: EC2, S3, IAM, RDS, VPC, CloudWatch', transform: [1, 0, 0, 9.5, 50, 565], width: 135 },
    { str: 'E D U C A T I O N', transform: [1, 0, 0, 11, 50, 480], width: 95 },
    { str: 'Bachelor of Engineering (EEE)', transform: [1, 0, 0, 9.5, 50, 462], width: 125 },
    { str: 'JNNCE', transform: [1, 0, 0, 10, 50, 448], width: 55 },
    { str: '2020-2024', transform: [1, 0, 0, 9.5, 50, 434], width: 65 },
    { str: 'CGPA 7.98', transform: [1, 0, 0, 9.5, 50, 420], width: 65 },
    { str: 'PUC (Science)', transform: [1, 0, 0, 9.5, 50, 398], width: 80 },
    { str: 'AKSHARA PU COLLEGE', transform: [1, 0, 0, 10, 50, 384], width: 115 },
    { str: '2018-2020', transform: [1, 0, 0, 9.5, 50, 370], width: 65 },
    { str: 'PERCENTAGE 84.92', transform: [1, 0, 0, 9.5, 50, 356], width: 95 },
    { str: 'KIRANA KENDRA HIGH SCHOOL', transform: [1, 0, 0, 10, 50, 332], width: 135 },
    { str: '2017-2018', transform: [1, 0, 0, 9.5, 50, 318], width: 65 },
    { str: 'PERCENTAGE 76.3', transform: [1, 0, 0, 9.5, 50, 304], width: 90 },
    { str: 'C E R T I F I C A T I O N S', transform: [1, 0, 0, 11, 50, 270], width: 125 },
    { str: 'Linux, AWS, CCNA and DevOps live training', transform: [1, 0, 0, 9.5, 50, 252], width: 135 },
    { str: 'is taking in Besant Technology. Also', transform: [1, 0, 0, 9.5, 50, 238], width: 130 },
    { str: 'certified in Interpersonal Skills by TCS ION', transform: [1, 0, 0, 9.5, 50, 224], width: 135 },
    { str: 'L A N G U A G E S', transform: [1, 0, 0, 11, 50, 190], width: 100 },
    { str: '• ENGLISH', transform: [1, 0, 0, 9.5, 50, 172], width: 70 },
    { str: '• HINDI', transform: [1, 0, 0, 9.5, 50, 158], width: 60 },
    { str: '• KANNADA', transform: [1, 0, 0, 9.5, 50, 144], width: 70 },

    // Right Column (x: 225..555)
    { str: 'P R O F I L E', transform: [1, 0, 0, 12, 225, 705], width: 95 },
    { str: 'Enthusiastic and motivated tech fresher with a creative mindset and a strong willingness to', transform: [1, 0, 0, 10, 225, 685], width: 325 },
    { str: 'learn. Skilled in problem-solving, teamwork, and eager to contribute innovative solutions in a', transform: [1, 0, 0, 10, 225, 670], width: 325 },
    { str: 'dynamic work environment.', transform: [1, 0, 0, 10, 225, 655], width: 180 },
    { str: 'E X P E R I E N C E', transform: [1, 0, 0, 11, 225, 625], width: 115 },
    { str: 'Junior Process Engineer', transform: [1, 0, 0, 11, 225, 608], width: 160 },
    { str: 'Radial1', transform: [1, 0, 0, 10, 225, 594], width: 65 },
    { str: 'NOV 2024 - JUL 2025', transform: [1, 0, 0, 10, 455, 594], width: 95 },
    { str: 'Acted as a vital link between the design team and shop floor fitters, ensuring seamless communication.', transform: [1, 0, 0, 9.5, 225, 576], width: 325 },
    { str: 'Developed and implemented efficient workflows to enhance productivity and minimize errors.', transform: [1, 0, 0, 9.5, 225, 560], width: 325 },
    { str: 'Collaborated with cross-functional teams to translate design intent into clear work instructions.', transform: [1, 0, 0, 9.5, 225, 544], width: 325 },
    { str: 'Participated in root cause analysis (RCA) and corrective action implementation for quality issues.', transform: [1, 0, 0, 9.5, 225, 528], width: 325 },
    { str: 'Led standardization initiatives for tools, fixtures, and assembly techniques across lines.', transform: [1, 0, 0, 9.5, 225, 512], width: 325 },
    { str: '------------------------------------------------------------', transform: [1, 0, 0, 10, 225, 496], width: 320 },
    { str: 'K E Y  S K I L L S', transform: [1, 0, 0, 11, 225, 480], width: 110 },
    { str: 'LINUX: Configured and managed Virtual machines through VMware workstation, Monitoring the server', transform: [1, 0, 0, 9.5, 225, 462], width: 325 },
    { str: 'DevOps : Basic understanding of CI/CD pipelines using GitHub Actions, Docker', transform: [1, 0, 0, 9.5, 225, 430], width: 325 },
    { str: 'P R O J E C T S', transform: [1, 0, 0, 11, 225, 390], width: 100 },
    { str: '• Deploying a Static Website on AWS S3 with CloudFront (APR-2025)', transform: [1, 0, 0, 10, 225, 372], width: 320 },
    { str: 'The project involved hosting a static website using Amazon S3 and configuring CloudFront as a CDN.', transform: [1, 0, 0, 9.5, 238, 356], width: 310 },
    { str: '• Launching a Scalable Web Server on AWS EC2 with Auto Scaling and Load Balancer (May-2025)', transform: [1, 0, 0, 10, 225, 330], width: 325 },
    { str: 'This project involved deploying a basic web application on Amazon EC2 with Auto Scaling and ALB.', transform: [1, 0, 0, 9.5, 238, 314], width: 310 },
    { str: '• CI/CD Pipeline Setup Using GitHub Actions and AWS EC2 (JUN-2025)', transform: [1, 0, 0, 10, 225, 288], width: 320 },
    { str: 'This project involved setting up a continuous integration and deployment pipeline using GitHub Actions.', transform: [1, 0, 0, 9.5, 238, 272], width: 310 }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: fullGaganaPdfItems })
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'gagana_real.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  const parsed = parser.parseText(extracted);

  assert.strictEqual(parsed.name, 'GAGANA MATTAD S');
  assert.ok(parsed.targetTitle.includes('Linux Admin'), `Expected Linux Admin headline, got: ${parsed.targetTitle}`);
  assert.strictEqual(parsed.phone, '+91 9000000006');
  assert.strictEqual(parsed.email, 'candidate6@example.com');
  assert.strictEqual(parsed.location, 'Bangalore, Karnataka');
  assert.ok(parsed.summary.includes('Enthusiastic and motivated tech fresher'));

  // Experience: 1 role with all 5 distinct bullets and zero KEY SKILLS leakage
  assert.strictEqual(parsed.experience.length, 1);
  assert.strictEqual(parsed.experience[0].title, 'Junior Process Engineer');
  assert.strictEqual(parsed.experience[0].company, 'Radial1');
  assert.strictEqual(parsed.experience[0].period, 'NOV 2024 - JUL 2025');
  assert.strictEqual(parsed.experience[0].bullets.length, 5, `Expected 5 bullets, got ${parsed.experience[0].bullets.length}`);

  // Education: 3 distinct entries (B.E./JNNCE/CGPA 7.98, PUC/AKSHARA/84.92, KIRANA KENDRA HIGH SCHOOL/76.3)
  assert.strictEqual(parsed.education.length, 3, `Expected 3 education entries, got ${parsed.education.length}: ${JSON.stringify(parsed.education)}`);
  assert.ok(parsed.education[0].degree.includes('CGPA 7.98'));
  assert.strictEqual(parsed.education[0].institution, 'JNNCE');
  assert.ok(parsed.education[1].degree.includes('PUC') && parsed.education[1].degree.includes('84.92'));
  assert.strictEqual(parsed.education[1].institution, 'AKSHARA PU COLLEGE');
  assert.ok(parsed.education[2].degree.includes('KIRANA KENDRA HIGH SCHOOL') && parsed.education[2].degree.includes('76.3'));
  assert.strictEqual(parsed.education[2].year, '2017-2018');

  // Certifications: 1 cohesive multi-line wrapped entry (not shattered into 3 fragments)
  assert.strictEqual(parsed.certifications.length, 1, `Expected 1 wrapped cert entry, got ${parsed.certifications.length}: ${JSON.stringify(parsed.certifications)}`);
  assert.ok(parsed.certifications[0].includes('Besant Technology') && parsed.certifications[0].includes('TCS ION'));

  // Languages & Skills
  assert.deepStrictEqual(parsed.skills['Languages'], ['ENGLISH', 'HINDI', 'KANNADA']);
  assert.ok(parsed.skills['LINUX'] && parsed.skills['DevOps'], 'KEY SKILLS section items must route to skills');

  // Projects: all 3 named projects with (APR-2025), (May-2025), (JUN-2025) and 1 description bullet each
  assert.strictEqual(parsed.projects.length, 3, `Expected 3 named projects, got ${parsed.projects.length}: ${JSON.stringify(parsed.projects)}`);
  assert.strictEqual(parsed.projects[0].name, 'Deploying a Static Website on AWS S3 with CloudFront');
  assert.strictEqual(parsed.projects[0].period, 'APR-2025');
  assert.strictEqual(parsed.projects[0].bullets.length, 1);
  assert.strictEqual(parsed.projects[1].name, 'Launching a Scalable Web Server on AWS EC2 with Auto Scaling and Load Balancer');
  assert.strictEqual(parsed.projects[1].period, 'May-2025');
  assert.strictEqual(parsed.projects[2].name, 'CI/CD Pipeline Setup Using GitHub Actions and AWS EC2');
  assert.strictEqual(parsed.projects[2].period, 'JUN-2025');

  // Verify tracked-caps collapse works identically on pasted plain text
  const pasteTest = parser.parseText(`G A G A N A  M A T T A D  S\nL I N U X  A D M I N ,  C L O U D  I N F R A ,  D E V O P S\nC O N T A C T\candidate7@example.com`);
  assert.strictEqual(pasteTest.name, 'GAGANA MATTAD S');
  assert.strictEqual(pasteTest.targetTitle, 'Linux Admin, Cloud Infra, DevOps');
});

// 19. Exact Binary PDF Edge Geometry: Wide Whitespace Gutter-Spanning Tokens, U+FFFD Ligature Hyphens, & Wrapped 2-Line Project Titles
test('Handles wide whitespace spans across column gutters, U+FFFD ligatures, and 2-line wrapped project titles', async () => {
  const realGeometryItems = [
    // Banner split into separate tracked chunks separated by wide space items
    { str: 'G A G A N A', transform: [1, 0, 0, 30, 117.6, 816.6], width: 153.8 },
    { str: ' ', transform: [1, 0, 0, 30, 271.4, 816.6], width: 26.1 },
    { str: 'M A T T A D', transform: [1, 0, 0, 30, 291.0, 816.6], width: 150.9 },
    { str: ' ', transform: [1, 0, 0, 30, 441.8, 816.6], width: 26.1 },
    { str: 'S', transform: [1, 0, 0, 30, 461.4, 816.6], width: 16.5 },
    { str: 'L I N U X', transform: [1, 0, 0, 12, 179.0, 796.8], width: 43.2 },
    { str: ' ', transform: [1, 0, 0, 12, 222.2, 796.8], width: 10.4 },
    { str: 'A D M I N ,', transform: [1, 0, 0, 12, 230.0, 796.8], width: 52.4 },
    { str: ' ', transform: [1, 0, 0, 12, 282.3, 796.8], width: 10.4 },
    { str: 'D E V O P S', transform: [1, 0, 0, 12, 401.5, 796.8], width: 57.3 },
    // Left column CONTACT + giant w=147.4 whitespace item before right column PROFILE at similar Y
    { str: 'C O N T A C T', transform: [1, 0, 0, 12, 50.4, 768.4], width: 70.4 },
    { str: ' ', transform: [1, 0, 0, 12, 120.8, 768.4], width: 147.4 },
    { str: 'P R O F I L E', transform: [1, 0, 0, 12, 231.3, 765.4], width: 61.7 },
    { str: '+91 9000000006', transform: [1, 0, 0, 8, 72.4, 744.4], width: 60.4 },
    { str: 'candidate6@example.com', transform: [1, 0, 0, 8, 72.4, 722.5], width: 109.4 },
    { str: 'linkedin.com/in/candidate-4', transform: [1, 0, 0, 7, 72.4, 701.6], width: 141.2 },
    { str: 'S K I L L S', transform: [1, 0, 0, 12, 50.4, 648.7], width: 49.8 },
    { str: 'Tools: Git\ufffdGitHub, Docker', transform: [1, 0, 0, 8, 60.2, 625.0], width: 120.0 },
    // Right column content
    { str: 'Enthusiastic and motivated tech fresher with strong willingness to learn.', transform: [1, 0, 0, 8, 231.3, 746.6], width: 320.0 },
    { str: 'E X P E R I E N C E', transform: [1, 0, 0, 12, 234.2, 696.7], width: 93.0 },
    { str: 'Junior Process Engineer', transform: [1, 0, 0, 11, 234.2, 679.5], width: 121.0 },
    { str: 'Radiall', transform: [1, 0, 0, 8, 234.2, 666.7], width: 24.0 },
    { str: ' ', transform: [1, 0, 0, 8, 258.2, 666.7], width: 317.6 },
    { str: 'NOV 2024 - JUL 2025', transform: [1, 0, 0, 8, 470.0, 668.7], width: 76.3 },
    { str: 'Led standardization across assembly lines.', transform: [1, 0, 0, 8.5, 239.1, 650.0], width: 280.0 },
    { str: 'P R O J E C T S', transform: [1, 0, 0, 11, 234.2, 610.0], width: 85.0 },
    { str: 'Deploying a Static Website on AWS S3 with CloudFront (APR-2025)', transform: [1, 0, 0, 9, 234.2, 595.0], width: 310.0 },
    { str: 'managing permissions using IAM roles and policies.', transform: [1, 0, 0, 8.5, 239.1, 580.0], width: 280.0 },
    { str: 'Launching a Scalable Web Server on AWS EC2 with Auto Scaling and Load', transform: [1, 0, 0, 9, 234.2, 560.0], width: 315.0 },
    { str: 'Balancer (May-2025)', transform: [1, 0, 0, 9, 234.2, 548.0], width: 110.0 },
    { str: 'This project involved deploying a basic web app on Amazon EC2.', transform: [1, 0, 0, 8.5, 239.1, 534.0], width: 290.0 }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: realGeometryItems })
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'real_geometry.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  assert.ok(!extracted.includes('C O N T A C T  P R O F I L E') && !extracted.includes('CONTACTPROFILE'), 'Giant whitespace item must never join left CONTACT and right PROFILE');
  const parsed = parser.parseText(extracted);
  assert.strictEqual(parsed.name, 'GAGANA MATTAD S');
  assert.strictEqual(parsed.targetTitle, 'Linux Admin, DevOps');
  assert.ok(parsed.skills['Tools'].includes('Git-GitHub'), 'U+FFFD ligature hyphen between letters should repair cleanly');
  assert.strictEqual(parsed.projects.length, 2, `Expected 2 distinct projects, got ${parsed.projects.length}`);
  assert.strictEqual(parsed.projects[1].name, 'Launching a Scalable Web Server on AWS EC2 with Auto Scaling and Load Balancer');
  assert.strictEqual(parsed.projects[1].period, 'May-2025');
});

// 20. Single-Column Word-Tokenized PDF Must Never False-Split Into 2 Columns (Arlin Regression Guard)
test('Word-tokenized 1-column PDF with small inter-word gaps stays single-column without splitting titles or education', async () => {
  const oneColWordRuns = [
    { str: 'Arlin Joshua', transform: [1, 0, 0, 18, 265, 741], width: 81 },
    { str: 'candidate4@example.com | +91 9000000004 | Bengaluru, Karnataka', transform: [1, 0, 0, 10, 170, 726], width: 270 },
    { str: 'PROFILE SUMMARY', transform: [1, 0, 0, 11, 36, 690], width: 97 },
    { str: 'Self-motivated', transform: [1, 0, 0, 10, 43, 675], width: 65 },
    { str: 'data', transform: [1, 0, 0, 10, 111, 675], width: 22 },
    { str: 'analyst', transform: [1, 0, 0, 10, 136, 675], width: 34 },
    { str: 'with', transform: [1, 0, 0, 10, 173, 675], width: 22 },
    { str: 'hands-on', transform: [1, 0, 0, 10, 198, 675], width: 45 },
    { str: 'training in Python and SQL', transform: [1, 0, 0, 10, 246, 675], width: 120 },
    { str: 'across', transform: [1, 0, 0, 10, 369, 675], width: 32 },
    { str: 'business datasets.', transform: [1, 0, 0, 10, 404, 675], width: 130 },
    { str: 'I N T E R N S H I P S', transform: [1, 0, 0, 11, 36, 635], width: 100 },
    { str: 'Professional', transform: [1, 0, 0, 10, 40, 615], width: 60 },
    { str: 'Training', transform: [1, 0, 0, 10, 103, 615], width: 40 },
    { str: '–', transform: [1, 0, 0, 10, 146, 615], width: 6 },
    { str: 'Data', transform: [1, 0, 0, 10, 155, 615], width: 23 },
    { str: 'Analytics', transform: [1, 0, 0, 10, 181, 615], width: 44 },
    { str: 'Data', transform: [1, 0, 0, 10, 43, 597], width: 21 },
    { str: 'Analytics', transform: [1, 0, 0, 10, 68, 597], width: 40 },
    { str: 'Trainee', transform: [1, 0, 0, 10, 111, 597], width: 34 },
    { str: 'at', transform: [1, 0, 0, 10, 148, 597], width: 9 },
    { str: 'JSpiders', transform: [1, 0, 0, 10, 161, 597], width: 36 },
    { str: '11/2025 – 10/2026', transform: [1, 0, 0, 10, 486, 597], width: 86 },
    { str: '•', transform: [1, 0, 0, 10, 50, 582], width: 4 },
    { str: 'Completed', transform: [1, 0, 0, 10, 68, 582], width: 50 },
    { str: 'training in Python, NumPy, Pandas, SQL, Power BI and Excel.', transform: [1, 0, 0, 10, 122, 582], width: 320 },
    { str: 'EDUCATION', transform: [1, 0, 0, 11, 36, 550], width: 60 },
    { str: 'Bangalore North University', transform: [1, 0, 0, 10, 43, 532], width: 120 },
    { str: 'KGF, Karnataka', transform: [1, 0, 0, 10, 506, 532], width: 69 },
    { str: 'Bachelor', transform: [1, 0, 0, 10, 43, 518], width: 39 },
    { str: 'Of', transform: [1, 0, 0, 10, 84, 518], width: 11 },
    { str: 'Computer', transform: [1, 0, 0, 10, 97, 518], width: 44 },
    { str: 'Applications CGPA: 8.52 (A+)', transform: [1, 0, 0, 10, 144, 518], width: 130 },
    { str: 'Graduated: 2025', transform: [1, 0, 0, 10, 501, 518], width: 72 }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({ items: oneColWordRuns })
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'arlin_words.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  assert.ok(extracted.includes('Bachelor Of Computer Applications CGPA: 8.52 (A+)'), '1-col PDF must not split Bachelor Of Computer across columns');
  const parsed = parser.parseText(extracted);
  assert.strictEqual(parsed.name, 'Arlin Joshua');
  assert.ok(parsed.targetTitle.includes('Data Analytics') && !parsed.targetTitle.endsWith('– Data'), `Title must not be column-chopped: ${parsed.targetTitle}`);
  assert.strictEqual(parsed.experience.length, 1);
  assert.ok(parsed.experience[0].title.includes('Data Analytics Trainee'));
  assert.strictEqual(parsed.experience[0].company, 'JSpiders');
  assert.ok(parsed.education.length >= 1 && parsed.education[0].degree.includes('Bachelor Of Computer Applications'), `Expected intact degree, got: ${JSON.stringify(parsed.education)}`);
  assert.strictEqual(parsed.education[0].year, '2025');
});

// 21. Unbulleted Project Action Sentences Attach Cleanly Under Parent Project
test('Unbulleted project bullets starting with Completed/Applied attach to parent project instead of creating fake projects', () => {
  const projText = `DINESHKUMAR R
candidate3@example.com | +91 9000000003

PROJECTS & VIRTUAL EXPERIENCE
Deloitte Australia – Data Analytics Job Simulation (Forage)
April 2026
Completed a Deloitte simulation focused on data analytics and forensic technology use cases
Built an interactive Tableau dashboard to visualize insights and support business decision-making
Applied structured problem-solving and communicated insights in a stakeholder-friendly format`;

  const parsed = parser.parseText(projText);
  assert.strictEqual(parsed.projects.length, 1, `Expected 1 project, got ${parsed.projects.length}: ${JSON.stringify(parsed.projects)}`);
  assert.ok(parsed.projects[0].name.includes('Deloitte Australia'));
  assert.strictEqual(parsed.projects[0].bullets.length, 3, `Expected 3 bullets, got ${parsed.projects[0].bullets.length}`);
  assert.ok(parsed.projects[0].bullets[0].startsWith('Completed a Deloitte simulation'));
});

// 22. Normalizes Gemini Schema Labels, Deduplicates Education Locations, Compacts Long GitHub URLs, Bullets Multi-Certs & Bounds Bolding
test('Normalizes Gemini skill labels, dedupes education locations, compacts long project URLs, lists certs, and bounds outcome bolding', () => {
  const aiPayload = {
    name: 'SIDDHANT PASTAPURE',
    linkedin: 'https://linkedin.com/in/candidate-5/',
    skills: { technical: ['Python', 'PyTorch'], tools: ['Git'], soft: ['Leadership'] },
    experience: [{
      title: 'Machine Learning Research Intern',
      company: 'Defence Institute of Advanced Technology (DIAT), DRDO, Pune, India',
      location: 'Pune, India',
      period: 'May 2026 - Present',
      bullets: ['Achieved approximately 20% improvement in communication efficiency over the FedAvg baseline through experimental evaluation.']
    }],
    projects: [{
      name: 'Market Sentiment & Trader Performance Analysis',
      link: 'https://github.com/candidate-5/Data-Science-Analytics-Intern-Round-0-Assignment-Trader-Performance-vs-Market-Sentiment-',
      techStack: 'Python, XGBoost',
      bullets: ['Achieved 76.58% accuracy.']
    }],
    education: [
      { degree: 'B.Tech in Biomedical Engineering', institution: 'National Institute of Technology, Raipur', location: 'Raipur', year: '2024 - Present' },
      { degree: 'Higher Secondary / 12th', institution: 'Shri Dawale Jr. College Akola', location: 'Akola, Maharashtra', year: '2023' },
      { degree: 'Board of Secondary Education', institution: 'Maharashtra', location: 'Maharashtra', year: '' }
    ],
    certifications: [
      'NTSE Scholar - National merit scholarship',
      'Maharashtra State Scholar - State merit',
      'Supervised ML | Neural Networks & DL - Andrew Ng (Coursera)'
    ]
  };

  const norm = parser.normalizeGeminiOutput(aiPayload);
  assert.ok(norm.skills['Technical Skills'] && !norm.skills.technical, 'Raw technical key must become Technical Skills');
  assert.ok(norm.skills['Tools & Platforms'] && !norm.skills.tools, 'Raw tools key must become Tools & Platforms');
  assert.ok(norm.skills['Soft Skills'] && !norm.skills.soft, 'Raw soft key must become Soft Skills');
  assert.strictEqual(norm.education[0].location, '', 'Duplicate Raipur must be omitted');
  assert.strictEqual(norm.education[1].location, 'Maharashtra', 'Duplicate Akola city prefix must strip cleanly');
  assert.strictEqual(norm.education[2].location, '', 'Exact duplicate Maharashtra must be omitted');

  templates.setTemplate('classic-ats');
  const html = templates.render(norm, []);
  assert.ok(!html.includes('>technical:<') && html.includes('Technical Skills:'), 'Rendered HTML must show Title Case skill headings');
  assert.ok(!html.includes('Raipur &bull; Raipur') && !html.includes('Maharashtra &bull; Maharashtra'), 'Rendered HTML must never repeat education location');
  assert.ok(html.includes('github.com/') && html.includes('Data-Science-Analytics-Intern-Round-0-Assignment') && !html.includes('GitHub Repo ↗'), 'Long GitHub URL renders as real URL text so ATS/print can use it');
  assert.ok(html.includes('<ul class="classic-bullets">') && html.includes('NTSE Scholar'), 'Multi-certifications must render as crisp bullet list items');
  assert.ok(!html.includes('candidate-5/</a>'), 'Trailing slash on LinkedIn handle display must be stripped');
  assert.ok(html.includes('<strong class="phrase-bold">20% improvement in communication efficiency</strong> over the FedAvg baseline'), 'Outcome bolding must stop before trailing clause prepositions');
});

// 23. Recursive X-Y Cut Handles Hybrid Top/2-Col/Bottom Band & Inline Project Link Annotations
test('Recursive X-Y Cut segments hybrid top banner + 2-col body + full-width bottom band and recovers project links', async () => {
  const hybridItems = [
    // Top full-width banner
    { str: 'PRIYA NAIR', transform: [1, 0, 0, 18, 220, 770], width: 120 },
    { str: 'candidate8@example.com | +91 9000000002', transform: [1, 0, 0, 10, 180, 754], width: 200 },
    // Left column (x: 40..175, y: 500..700)
    { str: 'SKILLS', transform: [1, 0, 0, 11, 40, 700], width: 55 },
    { str: 'Core: Rust, Go, C++', transform: [1, 0, 0, 10, 40, 682], width: 110 },
    { str: 'Systems: Linux, eBPF', transform: [1, 0, 0, 10, 40, 666], width: 115 },
    { str: 'Cloud: AWS, Docker', transform: [1, 0, 0, 10, 40, 650], width: 110 },
    // Right column (x: 230..550, y: 650..700)
    { str: 'EXPERIENCE', transform: [1, 0, 0, 11, 230, 700], width: 85 },
    { str: 'Systems Engineer', transform: [1, 0, 0, 10, 230, 682], width: 120 },
    { str: 'CloudScale Systems', transform: [1, 0, 0, 10, 230, 666], width: 130 },
    { str: '• Built zero-copy packet forwarder reducing tail latency by 35%.', transform: [1, 0, 0, 10, 230, 650], width: 300 },
    // Full-width bottom band spanning across gutter gx (~200)
    { str: 'PROJECTS', transform: [1, 0, 0, 11, 40, 580], width: 80 },
    { str: '• Distributed Telemetry Engine — Designed high-throughput Rust collector across multi-node clusters.', transform: [1, 0, 0, 10, 40, 560], width: 490 }
  ];
  const hybridAnnots = [
    { subtype: 'Link', url: 'https://github.com/priyanair/telemetry-engine', rect: [40, 555, 220, 568] }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getViewport: () => ({ height: 792 }),
          getTextContent: async () => ({ items: hybridItems }),
          getAnnotations: async () => hybridAnnots
        })
      })
    })
  };

  const extracted = await parser.extractTextFromFile({ name: 'hybrid.pdf', arrayBuffer: async () => new ArrayBuffer(8) });
  assert.ok(extracted.indexOf('SKILLS') < extracted.indexOf('EXPERIENCE'), 'Left column precedes right column');
  assert.ok(extracted.indexOf('EXPERIENCE') < extracted.indexOf('PROJECTS'), 'Full-width bottom PROJECTS renders after 2-column middle body');
  assert.ok(extracted.includes('https://github.com/priyanair/telemetry-engine'), 'Inline project PDF annotation URL must be recovered');
});

// 24. Unconditional Domain-Agnostic JD Extractor & Non-Biased Tailoring (Mechanical CAD & Pharma)
test('Domain-agnostic JD engine extracts non-analytics skills even alongside SQL/Git and tailors neutrally', () => {
  const mechJd = `Requirements:
  - Hands-on experience with SOLIDWORKS, AutoCAD, GD&T, and Finite Element Analysis (FEA).
  - Familiarity with ISO 9001 quality standards, SQL, Git, and Agile workflows.`;
  const kwResult = engine.extractJDKeywords(mechJd);
  const termsLower = kwResult.keywords.map(k => k.term.toLowerCase());
  assert.ok(termsLower.some(t => t.includes('solidworks')), `Expected SOLIDWORKS extracted dynamically: ${JSON.stringify(termsLower)}`);
  assert.ok(termsLower.some(t => t.includes('autocad')), `Expected AutoCAD extracted dynamically: ${JSON.stringify(termsLower)}`);
  assert.ok(termsLower.some(t => t.includes('gd&t') || t.includes('iso 9001') || t.includes('finite element')), 'Mechanical engineering terms must be captured even when SQL/Git match ontology');

  const mechResume = {
    name: 'ROHAN KULKARNI',
    skills: { 'CAD & Simulation': ['AutoCAD'] },
    experience: [{ title: 'Mechanical Design Engineer', company: 'Tata Motors', bullets: ['Designed chassis brackets with 15% weight reduction.'] }]
  };
  const evalRes = engine.evaluateATS(mechResume, mechJd);
  engine.autoTailorResume(mechResume, evalRes.missingKeywords, mechJd);
  assert.ok(!mechResume.skills['Data Governance & Quality'], 'Must never invent Data Governance & Quality category on Mechanical resume');

  const pharmaJd = 'Requirements: Experience in Pharmaceutical Manufacturing, GMP Compliance, Clinical Trials, and Regulatory Affairs.';
  const pharmaKw = engine.extractJDKeywords(pharmaJd).keywords.map(k => k.term.toLowerCase());
  assert.ok(pharmaKw.some(t => t.includes('pharmaceutical') || t.includes('clinical trials') || t.includes('gmp')), `Real industry domain terms must never be blacklisted: ${JSON.stringify(pharmaKw)}`);
});

// 25. Cloud Neutrality & Reconcile Fallback Link Preservation
test('AWS keyword neutrality never injects Redshift and reconcileWithFallback preserves project URLs', () => {
  const cloudJd = 'Required: AWS, Amazon S3, Docker, Kubernetes, Terraform.';
  const kwTerms = engine.extractJDKeywords(cloudJd).keywords.map(k => k.term);
  assert.ok(kwTerms.includes('AWS'), `Expected clean "AWS" label, got: ${JSON.stringify(kwTerms)}`);
  assert.ok(!kwTerms.some(t => /Redshift/i.test(t)), 'AWS + S3 JD must never inject unmentioned Redshift');

  const merged = parser.reconcileWithFallback(
    { name: 'Sid', email: '', projects: [{ name: 'Telco Customer Churn Analysis', link: '', tech: 'Python', bullets: ['Built model.'] }], skills: { 'Technical Skills': ['Python'] } },
    { name: 'Sid', email: 'sid@example.com', linkedin: 'linkedin.com/in/candidate-6', projects: [{ name: 'Telco Customer Churn Analysis', link: 'https://github.com/sid/churn', bullets: [] }], education: [{ degree: 'B.Tech', institution: 'NIT Raipur', year: '2024' }] }
  );
  assert.strictEqual(merged.email, 'sid@example.com');
  assert.strictEqual(merged.projects[0].link, 'https://github.com/sid/churn', 'Missing AI project URL must be recovered from local parse');
  assert.strictEqual(merged.education.length, 1, 'Missing AI education section must fall back cleanly');
});

// 26. Zero-Trimming Integrity Guard: Partial AI omissions never drop bullets, projects, degrees, full dates, skills, or certs
test('Anti-trimming reconciliation preserves all bullets, projects, full year ranges, skills, certs, and un-colonized headings', () => {
  const fullResumeText = `TAFEEM IMTIYAZ SHAIKH
candidate9@example.com | +91 9000000007
SUMMARY
Analytical and detail-oriented professional with 3+ years of experience seeking role as a data or business analyst. Skilled in leveraging data insights to improve operational efficiency and deliver impactful data-driven solutions.
SKILLS
TECHNICAL SKILLS
SQL, Python, PowerBI, ETL, MS-Excel
SOFT SKILLS
Leadership, Team Management
EXPERIENCE
Data Analyst
Oracle Cerner, Bengaluru, KA
Feb 2023 - Present
• Designed 50+ custom dashboards using SQL, CCL and Power BI.
• Built Smart Templates improving provider workflow efficiency by 15%.
• Developed reporting across Revenue Cycle and Pharmacy reducing manual reporting by 26%.
• Conducted requirement gathering and root cause analysis using SQL and CCL.
PROJECTS
AI Based Proctoring System for Online Test
• Built real-time AI proctoring system using Python, OpenCV, and TensorFlow.
Customer Segmentation Dashboard
• Segmented 50K+ customers using SQL and Power BI.
EDUCATION DETAILS
B.E. in Computer Science
VTU Belagavi
2018 - 2022
Higher Secondary (12th)
St. Paul PU College
2016 - 2018
CERTIFICATIONS & ACHIEVEMENTS
• Microsoft Power BI Data Analyst (PL-300)
• Google Data Analytics Certificate`;

  const localParsed = parser.parseText(fullResumeText);
  assert.ok(localParsed.skills['Technical Skills'] && localParsed.skills['SOFT SKILLS'], 'Un-colonized uppercase subheadings inside SKILLS must keep skills intact');
  assert.ok(localParsed.skills['SOFT SKILLS'].includes('Leadership'), 'Items under un-colonized SOFT SKILLS heading must stay under SOFT SKILLS');
  assert.strictEqual(localParsed.projects.length, 2, 'Local parse must preserve all 2 projects');
  assert.strictEqual(localParsed.education.length, 2, 'EDUCATION DETAILS header must preserve all 2 education rows');
  assert.strictEqual(localParsed.certifications.length, 2, 'CERTIFICATIONS & ACHIEVEMENTS header must preserve all 2 certs');

  // Simulate an AI response that trimmed half the resume
  const partialAiParsed = {
    name: 'TAFEEM IMTIYAZ SHAIKH',
    email: 'candidate9@example.com',
    summary: 'Analytical professional with 3+ years of experience.',
    skills: { 'Technical Skills': ['SQL', 'Python'] },
    experience: [{
      title: 'Data Analyst',
      company: 'Oracle Cerner',
      location: 'Bengaluru, KA',
      period: 'Feb 2023 - Present',
      bullets: ['Designed 50+ custom dashboards using SQL, CCL and Power BI.', 'Built Smart Templates improving provider workflow efficiency by 15%.']
    }],
    projects: [{ name: 'AI Based Proctoring System for Online Test', link: '', tech: 'Python, OpenCV', bullets: ['Built real-time AI proctoring system using Python, OpenCV, and TensorFlow.'] }],
    education: [{ degree: 'B.E. in Computer Science', institution: 'VTU Belagavi', location: '', year: '2022' }],
    certifications: ['Microsoft Power BI Data Analyst (PL-300)']
  };

  const reconciled = parser.reconcileWithFallback(partialAiParsed, localParsed);
  assert.ok(reconciled.summary.includes('deliver impactful data-driven solutions'), 'Must restore full summary when AI condensed it');
  assert.strictEqual(reconciled.experience.length, 1, 'Must NOT duplicate matched role when local title fallback differed');
  assert.strictEqual(reconciled.experience[0].bullets.length, 4, 'Must recover all 4 experience bullets without trimming');
  assert.strictEqual(reconciled.projects.length, 2, 'Must recover 2nd omitted project without duplicating');

  // Comma-separated tech stack line under project title attaches to project.tech without creating fake project
  const techProjLocal = parser.parseText(`CANDIDATE NAME\candidate10@example.com\nPROJECTS\nAI Based Proctoring System for Online Test\nPython, OpenCV, TensorFlow\n• Built real-time AI proctoring system.`);
  assert.strictEqual(techProjLocal.projects.length, 1, 'Comma tech stack line below project name must attach as proj.tech');
  assert.strictEqual(techProjLocal.projects[0].tech, 'Python, OpenCV, TensorFlow');
  assert.strictEqual(reconciled.education.length, 2, 'Must recover omitted 12th education entry');
  assert.strictEqual(reconciled.education[0].year, '2018 - 2022', 'Must restore full 2018 - 2022 date range');
  assert.strictEqual(reconciled.certifications.length, 2, 'Must recover 2nd omitted certification');
  const allSkillsStr = JSON.stringify(reconciled.skills);
  assert.ok(allSkillsStr.includes('PowerBI') && allSkillsStr.includes('MS-Excel') && allSkillsStr.includes('Leadership'), 'Must preserve skills omitted by AI');
});

// 27. Structured DOCX HTML Table & List Extraction + Legacy Raw Fallback
test('DOCX convertToHtml preserves column reading order in layout tables and bullet prefixes', async () => {
  const docxHtml = `
    <p><strong>ROHAN SHARMA</strong></p>
    <p>candidate11@example.com | +91 9000000002</p>
    <table>
      <tr>
        <td>
          <h3>SKILLS</h3>
          <ul><li>Python</li><li>FastAPI</li><li>Docker</li></ul>
          <h3>EDUCATION</h3>
          <p>B.Tech CSE – IIIT Hyderabad (2021)</p>
        </td>
        <td>
          <h3>EXPERIENCE</h3>
          <p>Backend Engineer | Razorpay | Jul 2021 - Present</p>
          <ul><li>Scaled payment webhooks by 3x across 10M daily events.</li><li>Reduced P99 DB latency by 40ms using read replicas.</li></ul>
        </td>
      </tr>
    </table>
  `;

  ctx.window.mammoth = {
    convertToHtml: async () => ({ value: docxHtml }),
    extractRawText: async () => ({ value: 'FALLBACK' })
  };

  const extracted = await parser.extractFromDOCX({ arrayBuffer: async () => new ArrayBuffer(8) });
  assert.ok(extracted.includes('• Scaled payment webhooks'), 'List items must preserve bullet markers');
  assert.ok(extracted.indexOf('SKILLS') < extracted.indexOf('EDUCATION') && extracted.indexOf('EDUCATION') < extracted.indexOf('EXPERIENCE'),
    '2-column DOCX table must emit left sidebar before right experience column');

  const parsed = parser.parseText(extracted);
  assert.strictEqual(parsed.name, 'ROHAN SHARMA');
  assert.strictEqual(parsed.experience.length, 1);
  assert.strictEqual(parsed.experience[0].company, 'Razorpay');
  assert.strictEqual(parsed.experience[0].bullets.length, 2);
  assert.strictEqual(parsed.education.length, 1);

  // Also confirm extractRawText fallback works if convertToHtml is absent
  ctx.window.mammoth = { extractRawText: async () => ({ value: 'PLAIN DOCX TEXT' }) };
  const rawFallback = await parser.extractFromDOCX({ arrayBuffer: async () => new ArrayBuffer(8) });
  assert.strictEqual(rawFallback, 'PLAIN DOCX TEXT');
});

// 28. PDF Bold Style Footer Detection & Large-Payload Guard in parseWithGemini
test('PDF font bold styles mark footer headers accurately and parseWithGemini sheds oversized image payloads safely', async () => {
  const boldFooterItems = [
    { str: 'ANANYA VERMA', transform: [1, 0, 0, 16, 200, 770], width: 120, fontName: 'F1-Bold' },
    { str: 'SKILLS', transform: [1, 0, 0, 9.5, 40, 710], width: 50, fontName: 'F1-Bold' },
    { str: 'SQL, Python', transform: [1, 0, 0, 9.5, 40, 694], width: 80, fontName: 'F2-Reg' },
    { str: 'Linux, Git', transform: [1, 0, 0, 9.5, 40, 678], width: 70, fontName: 'F2-Reg' },
    { str: 'EXPERIENCE', transform: [1, 0, 0, 9.5, 240, 710], width: 80, fontName: 'F1-Bold' },
    { str: 'Data Analyst at FinCorp', transform: [1, 0, 0, 9.5, 240, 694], width: 140, fontName: 'F2-Reg' },
    { str: 'Automated monthly reconciliation workflows across 20 ledgers.', transform: [1, 0, 0, 9.5, 240, 678], width: 290, fontName: 'F2-Reg' },
    // Same small 9.5pt font size as body prose, only distinguished by Bold font metadata
    { str: 'CERTIFICATIONS', transform: [1, 0, 0, 9.5, 40, 640], width: 85, fontName: 'F1-Bold' },
    { str: 'Microsoft Certified: Power BI Data Analyst Associate & Databricks Lakehouse Fundamentals', transform: [1, 0, 0, 9.5, 40, 624], width: 490, fontName: 'F2-Reg' }
  ];

  ctx.window.pdfjsLib = {
    GlobalWorkerOptions: {},
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getTextContent: async () => ({
            items: boldFooterItems,
            styles: { 'F1-Bold': { fontFamily: 'Inter-Bold' }, 'F2-Reg': { fontFamily: 'Inter-Regular' } }
          })
        })
      })
    })
  };

  const extracted = await parser.extractFromPDF({ arrayBuffer: async () => new ArrayBuffer(8) });
  assert.ok(extracted.indexOf('EXPERIENCE') < extracted.indexOf('CERTIFICATIONS'),
    'Same-size bold footer heading before spanning text must stay with bottom band after right column');

  // Verify payload shedding above 3.4MB before hitting serverless endpoint
  let capturedPayloadSize = 0;
  let capturedImageCount = -1;
  const origFetch = ctx.fetch;
  ctx.fetch = async (url, opts) => {
    capturedPayloadSize = opts.body.length;
    capturedImageCount = JSON.parse(opts.body).images.length;
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { name: 'ANANYA VERMA', skills: { Technical: ['SQL'] } } })
    };
  };
  try {
    const bigDummyB64 = 'A'.repeat(1_800_000);
    await parser.parseWithGemini('ANANYA VERMA\n' + 'SQL '.repeat(60), {
      images: [
        { mimeType: 'image/jpeg', data: bigDummyB64 },
        { mimeType: 'image/jpeg', data: bigDummyB64 },
        { mimeType: 'image/jpeg', data: bigDummyB64 }
      ]
    });
  } finally {
    ctx.fetch = origFetch;
  }
  assert.ok(capturedPayloadSize <= 3400000, `Payload must shed below 3.4MB safety threshold, got ${capturedPayloadSize}`);
  assert.ok(capturedImageCount <= 1, `Expected excess page images trimmed cleanly, got ${capturedImageCount}`);
});

// 29. JPMorgan JD Extracts Clean Concrete Tools Without Verb Fragments, Abstract Fluff, or BigQuery Leak
test('JPMorgan Chase JD extracts Alteryx, Snowflake, Databricks, Jira, Tableau, SQL, Python cleanly with zero fluff', () => {
  const jpmJd = `Job summary
As an Analytics Solutions Associate, you will build and deploy Alteryx workflows and Tableau dashboards, and use SQL and Python on Snowflake and Databricks to curate datasets and enable scalable insights. You will apply governance discipline using Jira to manage priorities and support selective application of artificial intelligence and machine learning techniques.
Required qualifications, capabilities, and skills
- Hands-on experience in data transformation tools, such as Alteryx
- Experience in data visualization tools, such as Tableau
- Advanced SQL and Python skills
- Leverage Snowflake and Databricks to curate datasets
- Strong data governance mindset and experience in agile project management tools such as Jira`;

  const res = engine.extractJDKeywords(jpmJd);
  const terms = res.keywords.map(k => k.term);
  assert.ok(terms.includes('Alteryx'), `Expected Alteryx in ${JSON.stringify(terms)}`);
  assert.ok(terms.includes('Snowflake'), `Expected Snowflake in ${JSON.stringify(terms)}`);
  assert.ok(terms.includes('Databricks'), `Expected Databricks in ${JSON.stringify(terms)}`);
  assert.ok(terms.includes('Jira'), `Expected Jira in ${JSON.stringify(terms)}`);
  assert.ok(!terms.some(t => /deploy Alteryx workflows|Snowflake \/ BigQuery|^business$|^transparency$/i.test(t)),
    `JD extractor must never emit verb phrases, BigQuery paired onto Snowflake, or generic fluff: ${JSON.stringify(terms)}`);
});

// 30. Repeated 1-Click Tailor & Bullet Weaving Never Stack Clauses, Repeat "while sustaining", or Emit "workflows workflows"
test('Bullet tailoring is strictly idempotent, clean, and never stacks repeated clauses across multiple clicks', () => {
  const resume = {
    name: 'VISHAL ARADHYA',
    summary: 'Senior Business Analyst with 3+ years of analytics experience.',
    skills: { 'Data Visualization Tools': ['Power BI', 'Tableau'], 'Programming & Querying': ['SQL', 'Python'] },
    experience: [{
      title: 'Senior Executive - Analytics',
      company: 'Titan Company Ltd (Jewellery Division)',
      bullets: [
        'Identified ₹1.2 Cr of excess inventory across 25K+ SKUs.',
        'Improved inventory turnover by 12% by identifying slow-moving jewellery designs and recommending replenishment strategies.'
      ]
    }]
  };

  const evalRes = engine.evaluateATS(resume, 'Required: Alteryx, Snowflake, Databricks, Jira, deploy Alteryx workflows, transparency');
  engine.autoTailorResume(resume, evalRes.missingKeywords, '');
  // Simulate second click on Weave / AutoTailor + manual weave
  engine.autoTailorResume(resume, evalRes.missingKeywords, '');
  engine.weaveKeywordIntoExperience(resume, 'Databricks');

  const allBullets = resume.experience[0].bullets;
  assert.strictEqual(allBullets.length, 2, 'Weave must enhance cleanly in place without cloning duplicate bullets');
  for (const b of allBullets) {
    assert.ok(!/while sustaining/i.test(b), `Must never emit repetitive "while sustaining" boilerplate: ${b}`);
    assert.ok(!/\b(\w+)\s+\1\b/i.test(b), `Must never emit duplicated adjacent words (e.g. workflows workflows): ${b}`);
    assert.ok(!b.includes('BigQuery'), `Must never inject BigQuery for Snowflake-only JD: ${b}`);
    assert.ok(!b.includes('transparency') && !b.includes('deploy Alteryx'), `Must sanitize fluff/verbs before weaving: ${b}`);
    assert.ok(b.split(/\s+/).length <= 38, `Tailored bullet must remain concise without clause stacking: ${b}`);
  }
});

test('31. JPMorgan JD noise filtering, Cloud/Infra category routing & idempotent Summary', () => {
  const fullJpmJd = `
    JOB DESCRIPTION
    Join a Data & Analytics team supporting Product Controllers, delivering data-driven automation, analytics, and visualization solutions.
    As an Analytics Solutions Associate within the Consumer and Business Banking Product Controllers team, analyze control outcomes and communicate delivery status. You will build and deploy Alteryx workflows and Tableau dashboards and use SQL and Python to curate high-quality datasets on Snowflake and Databricks to enable scalable insights. You will apply governance discipline using Jira and selective application of Machine Learning, predictive analytics, anomaly detection, and Agile methodologies.
    Required qualifications, capabilities, and skills
    Hands-on experience in data transformation and orchestration tools (for example, Alteryx)
    Design, build, maintain, and optimize Alteryx workflows and Tableau dashboards.
    Experience in data visualization tools, such as Tableau
    Advanced SQL skills for querying, profiling, and transforming data
    Bachelor's degree in Computer Science required.
  `;
  const kws = engine.extractJDKeywords(fullJpmJd).keywords;
  const terms = kws.map(k => k.term.toLowerCase());
  assert.ok(!terms.some(t => t.includes('product controller')), `Should never extract Product Controllers, got: ${terms.join(', ')}`);
  assert.ok(!terms.some(t => t.includes('associate')), `Should never extract role titles, got: ${terms.join(', ')}`);
  assert.ok(!terms.some(t => t === 'data & analytics' || t === 'analytics'), `Should never extract generic Data & Analytics / analytics, got: ${terms.join(', ')}`);
  assert.ok(!terms.some(t => t === 'computer science'), `Should never extract degree majors like Computer Science, got: ${terms.join(', ')}`);
  assert.ok(!terms.some(t => t.includes('tableau advanced sql') || t.includes('you will build') || t === 'capabilities' || t === 'data transformation tools' || t === 'communicate delivery status' || t === 'advanced sql skills' || t === 'alteryx)' || t.includes('orchestration') || t === 'design' || t === 'maintain'), `Must never extract standalone verbs/noise/unmatched parens: ${terms.join(', ')}`);
  assert.ok(terms.includes('alteryx') && terms.includes('snowflake') && terms.includes('databricks') && terms.includes('jira'), `Should extract core JPM stack, got: ${terms.join(', ')}`);

  const sampleResume = {
    summary: 'Data Analyst with 3+ years driving retail analytics.',
    skills: {
      'Data Visualization Tools': ['Power BI', 'Tableau'],
      'Programming & Querying': ['SQL', 'Python'],
      'Data Infrastructure and Engineering': ['AWS']
    },
    experience: [
      {
        title: 'Senior Executive - Analytics',
        company: 'Titan Company Ltd',
        bullets: ['Improved inventory turnover by 12% across slow-moving jewellery designs.']
      }
    ]
  };

  const sfEntity = engine.ontology.find(e => e.canonical === 'Snowflake');
  const dbEntity = engine.ontology.find(e => e.canonical === 'Databricks');
  assert.strictEqual(engine.resolveTargetCategory(sampleResume.skills, sfEntity), 'Data Infrastructure and Engineering', 'Snowflake must route to Data Infrastructure and Engineering, not Data Visualization Tools');
  assert.strictEqual(engine.resolveTargetCategory(sampleResume.skills, dbEntity), 'Data Infrastructure and Engineering', 'Databricks must route to Data Infrastructure and Engineering');

  const eval1 = engine.evaluateATS(sampleResume, fullJpmJd);
  const blocked = engine.autoTailorResume(sampleResume, eval1.missingKeywords, fullJpmJd);
  assert.ok(blocked.blockedKeywords.length > 0, 'unsupported JD skills are blocked without confirmation');
  assert.ok(!/Snowflake|Databricks|Alteryx/.test(JSON.stringify(sampleResume)), 'unconfirmed gap skills never enter resume');
  engine.autoTailorResume(sampleResume, eval1.missingKeywords, fullJpmJd, { confirmedKeywords: eval1.missingKeywords.map(k => k.term) });
  const summaryAfterFirst = sampleResume.summary;
  const skilledMatches1 = summaryAfterFirst.match(/Skilled in /g) || [];
  assert.strictEqual(skilledMatches1.length, 1, `Expected 1 Skilled in clause after confirmation, got: ${summaryAfterFirst}`);
  assert.ok(!/Product Controllers|Computer Science/i.test(summaryAfterFirst), `Summary should stay domain-clean: ${summaryAfterFirst}`);

  // Run a second pass (simulating repeated Add All clicks or switching JDs)
  const jd2 = 'Need Looker, dbt, BigQuery, Data Governance';
  const eval2 = engine.evaluateATS(sampleResume, jd2);
  engine.autoTailorResume(sampleResume, eval2.missingKeywords, jd2, { confirmedKeywords: eval2.missingKeywords.map(k => k.term) });
  const skilledMatches2 = sampleResume.summary.match(/Skilled in /g) || [];
  assert.strictEqual(skilledMatches2.length, 1, `Repeated tailor must NOT stack Skilled in clauses, got: ${sampleResume.summary}`);
});

test('32. AI-first reconcileWithFallback blocks heuristic junk & cross-section duplicates', () => {
  const aiClean = {
    name: 'GAGANA MATTAD S',
    email: 'gagana@example.com',
    summary: 'Tech fresher skilled in Linux and AWS.',
    skills: { 'Cloud & DevOps': ['AWS', 'EC2', 'S3', 'Docker'] },
    experience: [
      {
        title: 'Junior Process Engineer',
        company: 'Radial1',
        period: 'NOV 2024 - JUL 2025',
        bullets: ['Acted as a link between design and shop floor fitters.']
      }
    ],
    projects: [
      {
        name: 'Deloitte Australia - Data Analytics Job Simulation',
        tech: 'Tableau, Excel',
        bullets: ['Built an interactive Tableau dashboard for forensic technology use cases.']
      }
    ],
    education: [{ degree: 'B.E. (EEE)', institution: 'JNNCE', year: '2020-2024' }],
    certifications: ['Linux, AWS, CCNA and DevOps live training at Besant Technology']
  };

  // Simulate a noisy local heuristic parse with K E Y S K I L L S blob, cross-section misclassification, and junk skill
  const noisyLocal = {
    name: 'CONTACTPROFILE',
    summary: 'SKILLS: AWS EC2 Linux',
    skills: {
      'KEY SKILLS': ['AWS'],
      'Tools': ['Git', '------', 'https://github.com/test', 'CGPA 7.98', 'PROJECTS: Superstore']
    },
    experience: [
      {
        title: 'Junior Process Engineer',
        company: 'Radial1',
        period: 'NOV 2024 - JUL 2025',
        bullets: [
          'Acted as a link between design and shop floor fitters.',
          'Led standardization initiatives. K E Y S K I L L S LINUX: Configured virtual machines.'
        ]
      },
      {
        // Local regex misclassified the Deloitte virtual simulation as Experience!
        title: 'Deloitte Australia - Data Analytics Job Simulation',
        company: 'Forage',
        period: 'Apr 2026',
        bullets: ['Built an interactive Tableau dashboard for forensic technology use cases.']
      }
    ],
    projects: [],
    education: [{ degree: 'B.E. (EEE)', institution: 'JNNCE', year: '2020-2024' }],
    certifications: []
  };

  const merged = parser.reconcileWithFallback(aiClean, noisyLocal);
  assert.strictEqual(merged.experience.length, 1, 'Must NOT duplicate Gemini project back into Experience when regex misclassified it');
  assert.strictEqual(merged.experience[0].bullets.length, 1, 'Must block K E Y S K I L L S merged bullet blob from local fallback');
  assert.ok(!JSON.stringify(merged.skills).includes('------') && !JSON.stringify(merged.skills).includes('CGPA') && !JSON.stringify(merged.skills).includes('github.com'), 'Must filter junk skills from local fallback');
  assert.ok(JSON.stringify(merged.skills).includes('Git'), 'Must still rescue clean omitted skill like Git');

  // Same job title at two different companies (e.g. Data Analyst @ More Retail vs Data Analyst @ Mphasis) must NEVER cross-merge bullets
  const normPlaceholder = parser.normalizeGeminiOutput({
    name: 'Test User',
    experience: [
      { title: 'Data Analyst', company: 'More Retail', location: 'Not Specified', period: 'May 2025 - Present', bullets: ['Built centralized reporting for 700+ stores.'] },
      { title: 'Data Analyst', company: 'Mphasis', location: 'Chennai', period: 'Jun 2022 - Apr 2025', bullets: ['Analyzed revenue trends improving reporting by 20%.'] }
    ]
  });
  assert.strictEqual(normPlaceholder.experience[0].location, '', 'normalizeGeminiOutput must strip placeholder "Not Specified"');
  const localSameTitle = {
    experience: [
      { title: 'Data Analyst', company: 'More Retail, Bengaluru', period: 'May 2025 - Present', bullets: ['Built centralized reporting for 700+ stores.'] },
      { title: 'Data Analyst', company: 'Mphasis, Chennai', period: 'Jun 2022 - Apr 2025', bullets: ['Analyzed revenue trends improving reporting by 20%.'] }
    ]
  };
  const mergedSameTitle = parser.reconcileWithFallback(normPlaceholder, localSameTitle);
  assert.strictEqual(mergedSameTitle.experience[0].bullets.length, 1, 'More Retail must NOT absorb Mphasis bullets just because both share title "Data Analyst"');
  assert.strictEqual(mergedSameTitle.experience[1].bullets.length, 1, 'Mphasis must retain its own single bullet cleanly');
});

test('33. AI JD scoring (buildJDAnalysisFromAI), serverless modes & Vercel maxDuration', () => {
  const aiKeywords = [
    { term: 'SQL', importance: 'must', category: 'Programming & Querying', aliases: ['sql', 'mysql', 'postgresql'] },
    { term: 'Alteryx', importance: 'must', category: 'Tools & Platforms', aliases: ['alteryx'] },
    { term: 'Snowflake', importance: 'high', category: 'Cloud & Data Platforms', aliases: ['snowflake'] },
    { term: 'Data Governance', importance: 'nice', category: 'Domain Knowledge', aliases: ['data governance'] }
  ];
  const resume = {
    summary: 'Analyst experienced with MySQL and Tableau.',
    skills: { 'Programming': ['MySQL', 'Python'] },
    experience: [{ title: 'Analyst', company: 'Acme', bullets: ['Built automated MySQL reporting pipelines reducing manual effort by 35%.'] }]
  };

  const evalRes = engine.evaluateATS(resume, 'Any JD text here', aiKeywords);
  assert.strictEqual(evalRes.jdAnalysis.source, 'ai', 'evaluateATS must use AI-extracted JD keywords when provided');
  assert.ok(evalRes.foundKeywords.some(k => k.term === 'SQL'), 'MySQL in resume must match AI SQL requirement via aliases');
  assert.ok(evalRes.missingKeywords.some(k => k.term === 'Alteryx'), 'Missing Alteryx must appear in missingKeywords');
  assert.strictEqual(evalRes.breakdown.totalCount, 4, 'Total keyword count must match AI keyword set');

  const vercelCfg = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert.strictEqual(vercelCfg.functions['api/parse-resume.js'].maxDuration, 180, 'vercel.json must configure 180s maxDuration for /api/parse-resume');

  const fnSrc = fs.readFileSync('netlify/functions/parse-resume.js', 'utf8');
  assert.ok(fnSrc.includes("payload.mode === 'jd'") && fnSrc.includes("payload.mode === 'tailor_full'"), 'Serverless endpoint must support AI jd and tailor_full modes');
  assert.ok(fnSrc.indexOf('gemini-3-flash-preview:generateContent') < fnSrc.indexOf('gemini-3.5-flash-lite:generateContent'), 'Live-verified full Flash must be prioritized ahead of flash-lite');
});

test('34. Security: templates escape XSS payloads and reject unsafe links', () => {
  const payload = '<img src=x onerror=alert(1)>';
  const out = templates.render({
    name: payload,
    targetTitle: payload,
    email: 'candidate@example.com',
    phone: '+91 9000000001',
    location: payload,
    linkedin: 'javascript:alert(1)//example.com',
    github: 'github.com/candidate-1',
    portfolio: 'javascript:alert(1)//example.com',
    summary: payload,
    skills: { [payload]: [payload] },
    experience: [{ title: payload, company: payload, period: '2024', location: payload, bullets: [payload] }],
    projects: [{ name: payload, role: payload, tech: payload, link: 'javascript:alert(1)//example.com', bullets: [payload] }],
    education: [{ degree: payload, institution: payload, location: payload, year: '2024' }],
    certifications: [{ name: payload, issuer: 'Issuer', year: '2024' }]
  }, [{ term: payload, aliases: [] }]);
  assert.ok(!out.includes('<img src=x'), 'Template must not emit unescaped HTML payloads');
  assert.ok(!out.includes('href="javascript:'), 'Template must not emit javascript: links');
  assert.ok(!out.includes('[object Object]'), 'Object certifications must render as text');
});

test('35. Security: serverless proxy rejects bad origins and oversized/invalid payloads', async () => {
  delete require.cache[require.resolve('../netlify/functions/parse-resume')];
  const fn = require('../netlify/functions/parse-resume');
  fn._security.resetRateLimit();
  const badOrigin = await fn.handler({
    httpMethod: 'POST',
    headers: { origin: 'https://evil.example', 'x-forwarded-for': '203.0.113.10' },
    body: JSON.stringify({ text: 'x'.repeat(100) })
  }, {});
  assert.strictEqual(badOrigin.statusCode, 403);
  assert.ok(!badOrigin.headers['Access-Control-Allow-Origin'], 'Bad origin must not receive CORS approval');

  fn._security.resetRateLimit();
  const invalid = await fn.handler({
    httpMethod: 'POST',
    headers: { origin: 'https://resucraftaai.netlify.app', 'x-forwarded-for': '203.0.113.11' },
    body: JSON.stringify({ text: 'x'.repeat(120001) })
  }, {});
  assert.strictEqual(invalid.statusCode, 400);

  fn._security.resetRateLimit();
  const tooLarge = await fn.handler({
    httpMethod: 'POST',
    headers: { origin: 'https://resucraftaai.netlify.app', 'x-forwarded-for': '203.0.113.12' },
    body: 'x'.repeat(4000001)
  }, {});
  assert.strictEqual(tooLarge.statusCode, 413);
  assert.ok(fn._security.isAllowedOrigin('http://localhost:3000'));
  assert.ok(!fn._security.isAllowedOrigin('https://evil.example'));
});

test('36. Security: serverless proxy rate-limits repeated AI requests', async () => {
  const fn = require('../netlify/functions/parse-resume');
  fn._security.resetRateLimit();
  const previousLimit = process.env.AI_RATE_LIMIT_PER_10_MIN;
  process.env.AI_RATE_LIMIT_PER_10_MIN = '2';
  try {
    const event = {
      httpMethod: 'POST',
      headers: { origin: 'https://resucraftaai.netlify.app', 'x-forwarded-for': '203.0.113.99' },
      body: JSON.stringify({ text: '' })
    };
    assert.notStrictEqual((await fn.handler(event, {})).statusCode, 429);
    assert.notStrictEqual((await fn.handler(event, {})).statusCode, 429);
    assert.strictEqual((await fn.handler(event, {})).statusCode, 429);
  } finally {
    if (previousLimit === undefined) delete process.env.AI_RATE_LIMIT_PER_10_MIN;
    else process.env.AI_RATE_LIMIT_PER_10_MIN = previousLimit;
    fn._security.resetRateLimit();
  }
});

test('37. Privacy: AI is opt-in and API keys are session-only/header-only', () => {
  const index = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  const parserSrc = fs.readFileSync('js/resume-parser.js', 'utf8');
  const fnSrc = fs.readFileSync('netlify/functions/parse-resume.js', 'utf8');
  assert.ok(index.includes('id="ai-consent-toggle"'), 'Scanner must expose explicit AI consent');
  assert.ok(index.includes('Local mode is on by default'), 'Privacy copy must state local default');
  assert.ok(!index.includes('100% private') && !index.includes('Your resume data remains in your browser'), 'Misleading absolute privacy claims must be removed');
  assert.ok(parserSrc.includes('AI_CONSENT_REQUIRED'), 'Parser must enforce AI consent');
  assert.ok(parserSrc.includes("sessionStorage.getItem('resucraft_gemini_key')"), 'Gemini key must be session-only');
  assert.ok(!parserSrc.includes('?key=') && !fnSrc.includes('?key='), 'Gemini key must not be sent in URL query strings');
  assert.ok(!fnSrc.includes('payload.apiKey'), 'Serverless proxy must accept keys by header only');
  assert.ok(app.includes('isAiEnabled()'), 'App flows must check AI consent');
});

test('38. Deployment: clean public build excludes non-production files', () => {
  execSync('node scripts/build-public.js', { stdio: 'pipe' });
  const built = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(full);
      else built.push(full.replace(/^public\//, ''));
    }
  };
  walk('public');
  assert.ok(built.includes('index.html') && built.includes('og-preview.png'));
  assert.ok(!built.some(f => f.startsWith('scratch/') || f.startsWith('tests/') || f.endsWith('.pdf') || f === 'server.py'), 'Public build must not expose scratch/tests/personal files');
  const netlify = fs.readFileSync('netlify.toml', 'utf8');
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert.ok(netlify.includes('publish = "public"') && netlify.includes('Content-Security-Policy'));
  assert.strictEqual(vercel.outputDirectory, 'public');
});


test('39. Patch 2: evidence classification distinguishes evidenced, adjacent and gap skills', () => {
  const resume = {
    summary: 'Analyst using MySQL and Power BI.',
    skills: { 'Data': ['MySQL', 'Power BI'] },
    experience: [{ title: 'Analyst', company: 'Acme', bullets: ['Built MySQL reports improving accuracy by 20%.'] }]
  };
  assert.strictEqual(engine.classifyKeywordEvidence(resume, 'SQL').status, 'evidenced');
  assert.ok(['adjacent', 'gap'].includes(engine.classifyKeywordEvidence(resume, 'Tableau').status));
  assert.strictEqual(engine.classifyKeywordEvidence(resume, 'Underwater Basket Weaving').status, 'gap');
  const index = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(index.includes('Resume–JD match') && index.includes('How it works'));
  assert.ok(!index.includes('Top 5% Applicant') && !app.includes('Top 5% Applicant'));
  assert.ok(app.includes('showAITailoringPreview') && app.includes('applySelectedAITailoring'));
  assert.ok(app.includes('Do you actually have experience with'));
});

test('40. Features: cover letter and interview questions generate locally', () => {
  const resume = {
    name: 'Candidate One', targetTitle: 'Data Analyst', email: 'candidate@example.com',
    skills: { 'Data': ['SQL', 'Power BI'] },
    experience: [{ title: 'Analyst', company: 'Acme', bullets: ['Automated reporting reducing manual effort by 35%.'] }]
  };
  const ats = { foundKeywords: [{ term: 'SQL' }, { term: 'Power BI' }], missingKeywords: [{ term: 'Snowflake' }] };
  const letter = engine.generateCoverLetter(resume, 'Job Title: Senior Data Analyst\nCompany: Example Fintech', ats);
  assert.ok(letter.includes('Senior Data Analyst') && letter.includes('Example Fintech') && letter.includes('35%'));
  const questions = engine.generateInterviewQuestions(resume, 'Senior Data Analyst', ats);
  assert.ok(questions.some(q => q.includes('SQL')) && questions.some(q => q.includes('Snowflake')));
});

test('41. Features/UI: versions, tracker, DOCX and tools are wired', () => {
  const index = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  for (const id of ['btn-open-cover-letter', 'btn-open-versions', 'btn-open-tracker', 'btn-open-interview', 'btn-export-docx', 'modal-tools', 'modal-ai-diff']) {
    assert.ok(index.includes(`id="${id}"`), `Missing UI element ${id}`);
  }
  assert.ok(app.includes("resucraft_versions") && app.includes("resucraft_applications"));
  assert.ok(app.includes('createStoredZipBlob') && app.includes('word/document.xml'));
});

test('42. Patch 3: lazy document libraries and accessibility hooks', () => {
  const index = fs.readFileSync('index.html', 'utf8');
  const parserSrc = fs.readFileSync('js/resume-parser.js', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  const css = fs.readFileSync('css/styles.css', 'utf8');
  assert.ok(!index.includes('cdnjs.cloudflare.com/ajax/libs/pdf.js'), 'PDF.js must not load eagerly');
  assert.ok(!index.includes('cdnjs.cloudflare.com/ajax/libs/mammoth'), 'Mammoth must not load eagerly');
  assert.ok(parserSrc.includes('ensurePdfJs') && parserSrc.includes('ensureMammoth'));
  assert.ok(app.includes('initAccessibility') && app.includes('aria-modal') && app.includes('aria-expanded'));
  assert.ok(css.includes(':focus-visible') && css.includes('prefers-reduced-motion'));
});


test('43. GenAI ingestion detects and extracts RTF, HTML, JSON, ODT and image formats', () => {
  assert.strictEqual(parser.detectResumeFormat({ name: 'resume.odt', type: '' }), 'odt');
  assert.strictEqual(parser.detectResumeFormat({ name: 'resume.rtf', type: '' }), 'rtf');
  assert.strictEqual(parser.detectResumeFormat({ name: 'resume.html', type: '' }), 'html');
  assert.strictEqual(parser.detectResumeFormat({ name: 'resume.json', type: '' }), 'json');
  assert.strictEqual(parser.detectResumeFormat({ name: 'resume.heic', type: '' }), 'image');
  assert.ok(parser.extractRtfText('{\\rtf1\\ansi Candidate\\par SQL\\par}').includes('Candidate'));
  assert.ok(parser.extractHtmlText('<h1>Candidate</h1><ul><li>SQL</li></ul>').includes('• SQL'));
  const index = fs.readFileSync('index.html', 'utf8');
  assert.ok(index.includes('.odt') && index.includes('.rtf') && index.includes('.heic'));
});

test('44. GenAI layout bundle, structured schema and quality repair are wired', () => {
  const parserSrc = fs.readFileSync('js/resume-parser.js', 'utf8');
  const serverSrc = fs.readFileSync('netlify/functions/parse-resume.js', 'utf8');
  const appSrc = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(parserSrc.includes('extractDocument') && parserSrc.includes('extractPdfLayout'));
  assert.ok(parserSrc.includes('parseFileWithGenAI') && parserSrc.includes('assessParseQuality'));
  assert.ok(parserSrc.includes('responseSchema') && serverSrc.includes('responseSchema'));
  assert.ok(!parserSrc.includes('additionalProperties') && !serverSrc.includes('additionalProperties'));
  assert.ok(serverSrc.includes('&& !payload.document'));
  assert.ok(serverSrc.includes('LAYOUT EVIDENCE') && serverSrc.includes('REPAIR PASS'));
  assert.ok(appSrc.includes('parseFileWithGenAI'));
  assert.ok(parserSrc.includes('hasStrongTextAndImages') && parserSrc.includes('quality.score < 85'));
  assert.ok(parserSrc.includes('over-split'));
  const quality = parser.assessParseQuality({
    name: 'Candidate One', email: 'candidate@example.com',
    skills: { Data: ['SQL', 'Python', 'Power BI', 'Excel', 'Tableau'] },
    experience: [{ title: 'Analyst', company: 'Acme', period: '2022 - 2025', bullets: ['Built reports.', 'Automated checks.', 'Improved accuracy.'] }],
    education: [{ degree: 'B.Tech', institution: 'Example University', year: '2021' }], projects: []
  }, 'Candidate One candidate@example.com Education B.Tech 2021 Analyst 2022 2025');
  assert.strictEqual(quality.score, 100);
});


test('45. Label synonyms extract name, phone, email and location deterministically', () => {
  const labelled = parser.extractLabelledFields([
    'Candidate Name: Asha Rao',
    'Contact Number: +91 98765 43210',
    'Email ID: asha@example.com',
    'Location: Bengaluru, Karnataka'
  ].join('\n'));
  assert.strictEqual(labelled.name, 'Asha Rao');
  assert.strictEqual(labelled.phone, '+91 98765 43210');
  assert.strictEqual(labelled.email, 'asha@example.com');
  assert.strictEqual(labelled.location, 'Bengaluru, Karnataka');
  const canvaStyle = parser.extractLabelledFields([
    '98765 43210', 'Phone',
    'asha@example.com', 'Email',
    '12 MG Road, Bengaluru', 'Address',
    'ASHA RAO', 'Data Analyst'
  ].join('\n'));
  assert.strictEqual(canvaStyle.phone, '98765 43210');
  assert.strictEqual(canvaStyle.email, 'asha@example.com');
  assert.strictEqual(canvaStyle.location, '12 MG Road, Bengaluru');
  const parsed = parser.parseText('Full Name: Asha Rao\nMobile No - +91 98765 43210\nMail: asha@example.com\nSkills\nSQL, Python');
  assert.strictEqual(parsed.name, 'Asha Rao');
  assert.strictEqual(parsed.phone, '+91 98765 43210');
});



test('46. Label variants match and adjacent headings never invent profiles', () => {
  const variants = parser.extractLabelledFields([
    'Mobile No.: +91 98765 43210',
    'E-Mail ID: asha@example.com',
    'Present Address: MG Road, Bengaluru',
    'Name of Candidate: Asha Rao'
  ].join('\n'));
  assert.strictEqual(variants.phone, '+91 98765 43210');
  assert.strictEqual(variants.email, 'asha@example.com');
  assert.strictEqual(variants.location, 'MG Road, Bengaluru');
  assert.strictEqual(variants.name, 'Asha Rao');
  const inline = parser.extractLabelledFields('• Phone: 9876543210 | Email: asha@example.com');
  assert.strictEqual(inline.phone, '9876543210');
  assert.strictEqual(inline.email, 'asha@example.com');
  // "GitHub" as a skill, followed by the next heading, is not a profile.
  const skill = parser.extractLabelledFields('Microsoft Excel\nGitHub\nAreas of Interest');
  assert.strictEqual(skill.github, undefined);
  const labelled = parser.extractLabelledFields('GitHub: asha');
  assert.strictEqual(labelled.github, 'github.com/asha');
  // A bare contact label in scrambled Canva order is not the candidate name.
  const scrambled = parser.parseText('Contact\nEducation\n9876543210\nPhone\nasha@example.com\nEmail');
  assert.notStrictEqual(scrambled.name, 'Phone');
});

test('47. Print export hides editor UI and quality catches polluted parses', () => {
  const css = fs.readFileSync('css/resume-templates.css', 'utf8');
  assert.ok(css.includes('#view-results .canvas-toolbar'));
  const bad = parser.assessParseQuality({
    name: 'DATAANALYST', email: 'candidate@example.com',
    summary: 'Analyst Contact Phone Email Address Example Street',
    skills: { Technical: ['SQL', 'Excel', 'Power BI', 'Python', 'DAX'] },
    experience: [{ title: 'Data Analyst - wait: Title is Data Analyst', company: '', period: '', bullets: ['Built dashboards.'] }],
    projects: [], education: [], certifications: []
  }, 'Candidate Data Analyst Education Master Certification SQL Bootcamp Academic Project 2022');
  assert.ok(bad.score < 60, `Expected polluted parse below 60, got ${bad.score}`);
  assert.ok(bad.issues.some(i => /name/i.test(i)));
  assert.ok(bad.issues.some(i => /Certifications/.test(i)));
});


test('48. Engine v2: layout ordering, duplicate stubs and invented metadata are removed', () => {
  const layout = { pages: [{ width: 600, height: 800, links: [], blocks: [
    { text: 'Candidate Example', x: 220, y: 30 }, { text: 'Data Analyst', x: 240, y: 55 },
    { text: 'Contact', x: 30, y: 120 }, { text: 'candidate@example.com', x: 30, y: 145 },
    { text: 'Education', x: 30, y: 190 }, { text: 'Master of Engineering', x: 30, y: 215 },
    { text: 'Skills', x: 30, y: 270 }, { text: 'SQL', x: 30, y: 295 }, { text: 'Power BI', x: 30, y: 320 },
    { text: 'Experience', x: 250, y: 120 }, { text: 'Data Analyst Intern', x: 250, y: 145 },
    { text: 'Example Analytics, Bengaluru', x: 250, y: 170 }, { text: 'Built KPI dashboards.', x: 250, y: 200 },
    { text: 'Certification', x: 250, y: 260 }, { text: 'SQL Bootcamp', x: 250, y: 285 }
  ] }] };
  const ordered = parser.layoutToOrderedText(layout, '');
  assert.ok(ordered.indexOf('Experience') < ordered.indexOf('Education'), 'Main column must not interleave with sidebar');
  const source = 'Candidate Example\nData Analyst\nSkills\nSQL\nPower BI\nExperience\nCertification\nSQL Bootcamp';
  const cleaned = parser.sanitizeParsedResume({
    name: 'Candidate Example', targetTitle: 'Data Analyst', summary: 'Analyst Contact Phone Email Address',
    skills: { Technical: ['SQL', 'Power BI', 'RapidMiner'] },
    experience: [
      { title: 'Data Analyst Intern', company: 'Example Analytics', period: '2022 - Present', bullets: ['Built KPI dashboards.'] },
      { title: 'Example Analytics || Bengaluru', company: '', period: '2022 - Present', bullets: [] }
    ],
    projects: [{ name: 'Sales Analysis', bullets: ['Built dashboards for sales.', 'Built dashboards for sales.'] }],
    education: [{ degree: 'Master of Engineering', institution: 'Example Institute' }],
    certifications: ['SQL Bootcamp - Udemy/Online']
  }, source);
  assert.strictEqual(cleaned.experience.length, 1);
  assert.strictEqual(cleaned.projects[0].bullets.length, 1);
  assert.ok(!JSON.stringify(cleaned.skills).includes('RapidMiner'));
  assert.strictEqual(cleaned.certifications[0], 'SQL Bootcamp');
  assert.ok(!/contact|phone|email|address/i.test(cleaned.summary));
});


test('49. Company stub merges above bullets and project fragments become bullets', () => {
  const cleaned = parser.sanitizeParsedResume({
    name: 'Candidate Example', skills: {},
    experience: [
      { title: 'Data Analyst (intern)', company: '', period: '', bullets: ['Built dashboards.'] },
      { title: 'Example Engineering', company: '', period: 'August/ 2022 - Present', bullets: [] }
    ],
    projects: [
      { name: 'Sales Analysis', bullets: [] },
      { name: "Here Kaggle's sample dataset was used. The data set was", bullets: [] },
      { name: 'Analyze large datasets and finding the pattern', bullets: [] }
    ],
    education: [], certifications: []
  }, 'Candidate Example');
  assert.strictEqual(cleaned.experience.length, 1);
  assert.strictEqual(cleaned.experience[0].company, 'Example Engineering');
  assert.strictEqual(cleaned.experience[0].period, 'August 2022 - Present');
  assert.strictEqual(cleaned.projects.length, 1);
  assert.ok(cleaned.projects[0].bullets[0].includes('Kaggle'));
  const templates = fs.readFileSync('js/templates.js', 'utf8');
  assert.ok(templates.indexOf('classic-exp-company-row') < templates.indexOf('classic-bullets'));
  assert.ok(fs.readFileSync('index.html', 'utf8').includes('resume-parser.js?v=20261227_production_shell'));
});


test('50. Parser V3 two-column Canva layout: sidebar contact/education/skills, main summary/experience/project/cert', () => {
  const block = (text, x, y, fontSize = 10) => ({ text, x, y, width: 180, fontSize, fonts: ['Bold'] });
  const bundle = {
    text: 'Candidate Example Data Analyst candidate@example.com SQL Power BI Master of Engineering Example Institute Summary Experience Altair Example Certification SQL Bootcamp',
    layout: { pages: [{ width: 600, height: 800, links: [], blocks: [
      block('Candidate Example', 220, 30, 18), block('Data Analyst', 250, 58, 12),
      block('Contact', 30, 130, 12), block('candidate@example.com', 30, 155), block('9876543210', 30, 180),
      block('Education', 30, 230, 12), block('Master of Engineering', 30, 255), block('Example Institute', 30, 280),
      block('Skills', 30, 330, 12), block('SQL', 30, 355), block('Power BI', 30, 380), block('Excel', 30, 405),
      block('Summary', 260, 130, 12), block('Analyst with dashboard and KPI reporting experience.', 260, 155),
      block('Experience', 260, 210, 12), block('Data Analyst Intern', 260, 235),
      block('Example Engineering, Bengaluru', 260, 260), block('August/2022 - Present', 260, 285),
      block('• Built KPI dashboards for stakeholders.', 260, 315),
      block('Academic Project', 260, 370, 12), block('Sales Analysis', 260, 395),
      block('• Analyzed sales by product and region.', 260, 425),
      block('Certification', 260, 480, 12), block('SQL Bootcamp', 260, 505)
    ] }] }
  };
  const parsed = parser.parseBundleLocally(bundle);
  assert.strictEqual(parsed.name, 'Candidate Example');
  assert.strictEqual(parsed.targetTitle, 'Data Analyst');
  assert.strictEqual(parsed.email, 'candidate@example.com');
  assert.strictEqual(parsed.experience.length, 1);
  assert.strictEqual(parsed.experience[0].company, 'Example Engineering');
  assert.strictEqual(parsed.experience[0].period, 'August 2022 - Present');
  assert.strictEqual(parsed.education.length, 1);
  assert.ok(JSON.stringify(parsed.skills).includes('Power BI'));
  assert.strictEqual(parsed.projects[0].name, 'Sales Analysis');
  assert.strictEqual(parsed.certifications.length, 1); assert.strictEqual(parsed.certifications[0], 'SQL Bootcamp');
});

test('51. Parser V3 company below bullets never becomes separate experience', () => {
  const parsed = parser.parseText(`Candidate Example
Data Analyst
candidate@example.com
Experience
Data Analyst (intern)
• Built KPI dashboards.
• Automated weekly reports.
Example Engineering
August/ 2022 - Present
Skills
SQL, Power BI, Excel, Python, DAX`);
  assert.strictEqual(parsed.experience.length, 1);
  assert.strictEqual(parsed.experience[0].title, 'Data Analyst (intern)');
  assert.strictEqual(parsed.experience[0].company, 'Example Engineering');
  assert.strictEqual(parsed.experience[0].period, 'August 2022 - Present');
  assert.strictEqual(parsed.experience[0].bullets.length, 2);
});

test('52. Parser V3 project fragments become bullets and Areas of Interest excluded', () => {
  const parsed = parser.parseText(`Candidate Example
Data Analyst
candidate@example.com
Experience
Data Analyst
Example Analytics | Jan 2022 - Present
• Built dashboards.
Key Projects
Sales Analysis
Here Kaggle sample dataset was used. The data set was
The dashboard was created by leveraging Power BI visualization
• types such as Pie Charts and Bar Charts.
Areas of Interest
Analyze large datasets and finding the pattern
Creating dashboards and reports
Skills
SQL, Power BI, Excel, Python, DAX`);
  assert.strictEqual(parsed.projects.length, 1);
  assert.strictEqual(parsed.projects[0].name, 'Sales Analysis');
  assert.ok(parsed.projects[0].bullets.some(b => b.includes('Kaggle')));
  assert.ok(!JSON.stringify(parsed.projects).includes('Analyze large datasets'));
});

test('53. Parser V3 grounding strips invented issuers and tools', () => {
  const source = 'Candidate Example\nData Analyst\nSkills\nSQL\nPower BI\nExcel\nPython\nDAX\nCertification\nSQL Bootcamp';
  const cleaned = parser.sanitizeParsedResume({
    name: 'Candidate Example', targetTitle: 'Data Analyst', summary: '',
    skills: { Technical: ['SQL', 'Power BI', 'RapidMiner'], 'Tools & Platforms': ['Tableau'] },
    experience: [], projects: [], education: [],
    certifications: ['SQL Bootcamp - Udemy/Online']
  }, source);
  assert.ok(!JSON.stringify(cleaned.skills).includes('RapidMiner'));
  assert.ok(!JSON.stringify(cleaned.skills).includes('Tableau'));
  assert.strictEqual(cleaned.certifications.length, 1); assert.strictEqual(cleaned.certifications[0], 'SQL Bootcamp');
});

test('54. Parser V3 single-column multi-role experience state machine', () => {
  const parsed = parser.parseText(`Candidate Example
Senior Data Analyst
candidate@example.com | Bengaluru, Karnataka
Summary
Analyst with six years of dashboard, SQL and KPI reporting experience across retail teams.
Experience
Senior Data Analyst
Titan Example, Bengaluru | Nov 2025 - Present
• Identified excess inventory across 25000 SKUs.
• Improved inventory turnover by 12%.
Data Analyst
Amazon Example, Hyderabad | Nov 2023 - Nov 2025
• Built defect-rate dashboards.
• Automated SQL validation checks.
Skills
SQL, Power BI, Excel, Python, DAX
Education
Master of Technology
Example Institute
2019 - 2021`);
  assert.strictEqual(parsed.experience.length, 2);
  assert.strictEqual(parsed.experience[0].company, 'Titan Example');
  assert.strictEqual(parsed.experience[1].company, 'Amazon Example');
  assert.strictEqual(parsed.experience[0].bullets.length, 2);
  assert.strictEqual(parsed.experience[1].bullets.length, 2);
  assert.strictEqual(parsed.education.length, 1);
});


test('55. Inline Docs-style editing is wired and syncs before download', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  const css = fs.readFileSync('css/styles.css', 'utf8');
  assert.ok(html.includes('id="btn-inline-edit"'));
  assert.ok(html.includes('id="inline-format-bar"'));
  assert.ok(html.includes('id="btn-inline-download"'));
  assert.ok(app.includes("doc.contentEditable = this.inlineEditing ? 'true' : 'false'"));
  assert.ok(app.includes('syncInlineEdits()'));
  assert.ok(app.includes("document.execCommand(button.getAttribute('data-format')"));
  assert.ok(css.includes('.resume-document.inline-editing'));
  assert.ok(css.includes('@media print{.inline-format-bar'));
});


test('56. Wrapped project title + wrapped GitHub link parse as one project; print CSS strips editor UI and keyword highlight', () => {
  const projectLines = [
    'GenAI Retail Analytics & Autonomous Demand Forecasting github.com/vishalaradhya-12/retail-intelligence-',
    'Engine copilot',
    'Lead Architect & Developer • Python, LangChain, OpenAI API, SQL, AWS (Redshift, S3), Power BI, XGBoost',
    '   Architected an LLM-powered analytics copilot using LangChain and OpenAI API to convert executive natural language prompts',
    '   into optimized SQL over 500K+ transactions, reducing ad-hoc reporting turnaround by 65%.',
    '   Engineered predictive demand forecasting models with XGBoost and dynamic replenishment triggers, improving stock',
    '   availability by 14% across 30K+ SKUs.'
  ];
  const sourceText = [
    'Candidate Example', 'Data Analyst', 'candidate@example.com',
    'Experience', 'Data Analyst', 'Example Analytics | Jan 2022 - Present', '• Built dashboards.',
    'KEY PROJECTS', ...projectLines,
    'CERTIFICATIONS', 'Microsoft Certified: Power BI Data Analyst Associate (PL-300)',
    'Skills', 'SQL, Power BI, Excel, Python, DAX'
  ].join('\n');
  const assertSingleProject = (projects, label) => {
    assert.strictEqual(projects.length, 1, `${label}: expected 1 project, got ${projects.length}: ${JSON.stringify(projects)}`);
    assert.strictEqual(projects[0].name, 'GenAI Retail Analytics & Autonomous Demand Forecasting Engine', label);
    assert.strictEqual(projects[0].link, 'github.com/vishalaradhya-12/retail-intelligence-copilot', label);
    assert.strictEqual(projects[0].role, 'Lead Architect & Developer', label);
    assert.ok(projects[0].tech.includes('LangChain') && projects[0].tech.includes('XGBoost'), `${label}: tech=${projects[0].tech}`);
    assert.strictEqual(projects[0].bullets.length, 2, `${label}: bullets=${JSON.stringify(projects[0].bullets)}`);
    assert.ok(projects[0].bullets[0].startsWith('Architected') && projects[0].bullets[0].includes('65%'), label);
    assert.ok(projects[0].bullets[1].startsWith('Engineered') && projects[0].bullets[1].includes('14%'), label);
  };
  // Text path (pdftotext-style: title and link wrap on the same lines).
  assertSingleProject(parser.parseText(sourceText).projects, 'parseText');
  // Layout path (browser column split: title/link fragments as separate blocks).
  const block = (text, x, y, fontSize = 10) => ({ text, x, y, width: 200, fontSize, fonts: [] });
  const bundle = {
    text: sourceText,
    layout: { pages: [{ width: 612, height: 792, links: [], blocks: [
      block('Candidate Example', 220, 30, 16), block('candidate@example.com', 36, 55),
      block('KEY PROJECTS', 36, 120, 11),
      block('GenAI Retail Analytics & Autonomous Demand Forecasting', 36, 140),
      block('github.com/vishalaradhya-12/retail-intelligence-', 400, 140),
      block('Engine', 36, 155), block('copilot', 400, 155),
      block('Lead Architect & Developer • Python, LangChain, OpenAI API, SQL, AWS (Redshift, S3), Power BI, XGBoost', 36, 175),
      block('Architected an LLM-powered analytics copilot using LangChain and OpenAI API to convert executive natural language prompts', 54, 195),
      block('into optimized SQL over 500K+ transactions, reducing ad-hoc reporting turnaround by 65%.', 54, 210),
      block('Engineered predictive demand forecasting models with XGBoost and dynamic replenishment triggers, improving stock', 54, 230),
      block('availability by 14% across 30K+ SKUs.', 54, 245),
      block('CERTIFICATIONS', 36, 275, 11),
      block('Microsoft Certified: Power BI Data Analyst Associate (PL-300)', 36, 295)
    ] }] }
  };
  assertSingleProject(parser.parseBundleLocally(bundle).projects, 'parseBundleLocally');
  // Sanitizer repair: the exact live split ("Key Project" + "Engine") from
  // any candidate merges back into the single real project.
  const repaired = parser.sanitizeParsedResume({
    name: 'Candidate Example', skills: {}, experience: [], education: [], certifications: [],
    projects: [
      { name: 'Key Project', role: '', tech: '', link: '', bullets: ['GenAI Retail Analytics & Autonomous Demand Forecasting github.com/vishalaradhya-12/retail-intelligence-Engine copilot'] },
      { name: 'Engine', role: 'Lead Architect & Developer', tech: 'Python, LangChain, OpenAI API, SQL, AWS (Redshift, S3), Power BI, XGBoost', link: '', bullets: [
        'Architected an LLM-powered analytics copilot using LangChain and OpenAI API to convert executive natural language prompts into optimized SQL over 500K+ transactions, reducing ad-hoc reporting turnaround by 65%.',
        'Engineered predictive demand forecasting models with XGBoost and dynamic replenishment triggers, improving stock availability by 14% across 30K+ SKUs.'
      ] }
    ]
  }, sourceText);
  assertSingleProject(repaired.projects, 'sanitizeParsedResume');
  // Print export: keyword highlight transparent, editor UI hidden.
  const templatesCss = fs.readFileSync('css/resume-templates.css', 'utf8');
  const printCss = templatesCss.slice(templatesCss.indexOf('@media print'));
  assert.ok(/mark\.kw-matched\s*\{[^}]*background:\s*transparent\s*!important/.test(printCss), 'kw highlight must be transparent in print');
  const stylesCss = fs.readFileSync('css/styles.css', 'utf8');
  assert.ok(stylesCss.includes('@media print{.inline-format-bar,#btn-inline-edit,#inline-edit-status{display:none!important}'), 'editor UI must be hidden in print');
});

const chatFixture = () => ({
  name: 'DATAANALYST', targetTitle: '', location: '', email: '', phone: '',
  linkedin: '', github: '', portfolio: '',
  summary: 'Analyst skilled in RapidMiner and SQL.',
  skills: {
    'Programming & Querying': ['Python', 'SQL'],
    'Data Visualization Tools': ['RapidMiner', 'Power BI', 'python']
  },
  experience: [
    { id: 'e1', title: 'Data Science Intern', company: 'Altair', location: '', period: 'August 2022 - July 2023', bullets: ['Built dashboards.', 'Built dashboards.'] },
    { id: 'e2', title: 'Data Analyst', company: 'Amazon', location: '', period: 'November 2023 - November 2025', bullets: ['Analysed defect trends.'] },
    { id: 'e3', title: 'Senior Executive', company: 'Titan Company Ltd', location: '', period: '', bullets: [] },
    { id: 'e4', title: 'Analyst', company: 'Amazon Web Services', location: '', period: '2020 - 2021', bullets: [] }
  ],
  projects: [
    { id: 'p1', name: 'Engine', role: '', tech: '', link: '', bullets: [] },
    { id: 'p2', name: 'Engine', role: 'Lead Architect & Developer', tech: 'Python, LangChain', link: 'github.com/example/engine', bullets: ['Shipped the copilot.'] }
  ],
  education: [],
  certifications: ['Microsoft Certified: Power BI Data Analyst Associate (PL-300)', 'Udemy SQL Bootcamp', 'Microsoft Certified: Power BI Data Analyst Associate (PL-300)']
});
const chatApply = (data, msg) => {
  const r = chat.applyCommand(data, msg);
  assert.ok(r && typeof r.reply === 'string' && r.reply.length > 0, `no reply for: ${msg}`);
  return r;
};

test('57. Chat corrections: fields, replace-anywhere, skills, certs, education', () => {
  let d = chatFixture();
  let r = chatApply(d, 'please change my name to Vishal Aradhya JC');
  assert.ok(r.changed && r.data.name === 'Vishal Aradhya JC' && r.reply.includes('DATAANALYST')); d = r.data;
  r = chatApply(d, 'set my title as Senior Executive – Analytics');
  assert.ok(r.changed && r.data.targetTitle === 'Senior Executive – Analytics'); d = r.data;
  r = chatApply(d, 'my location is Bengaluru, India');
  assert.ok(r.changed && r.data.location === 'Bengaluru, India'); d = r.data;
  r = chatApply(d, 'my email is candidate@example.com');
  assert.ok(r.changed && r.data.email === 'candidate@example.com'); d = r.data;

  r = chatApply(d, 'replace RapidMiner with Python');
  assert.ok(r.changed && r.reply.includes('2 places'), r.reply);
  assert.ok(!JSON.stringify(r.data).includes('RapidMiner')); d = r.data;

  r = chatApply(d, 'add skill Kubernetes');
  assert.ok(r.changed && JSON.stringify(r.data.skills).includes('Kubernetes')); d = r.data;
  r = chatApply(d, 'add skill SQL');
  assert.ok(!r.changed && /already/.test(r.reply), r.reply);
  r = chatApply(d, 'remove Power BI from skills');
  assert.ok(r.changed && !JSON.stringify(r.data.skills).includes('Power BI')); d = r.data;

  r = chatApply(d, 'add certification AWS Cloud Practitioner');
  assert.ok(r.changed && r.data.certifications.includes('AWS Cloud Practitioner')); d = r.data;
  r = chatApply(d, 'remove Udemy certification');
  assert.ok(r.changed && !r.data.certifications.some(c => c.includes('Udemy'))); d = r.data;

  r = chatApply(d, 'add education M.Tech in Big Data Analytics from VIT, 2023');
  assert.ok(r.changed, r.reply);
  assert.deepStrictEqual(
    (({ degree, institution, year }) => ({ degree, institution, year }))(r.data.education[0]),
    { degree: 'M.Tech in Big Data Analytics', institution: 'VIT', year: '2023' });
  d = r.data;
  r = chatApply(d, 'remove education VIT');
  assert.ok(r.changed && r.data.education.length === 0);
});

test('58. Chat corrections: experience/project fixes, duplicates, ambiguity', () => {
  let d = chatFixture();
  let r = chatApply(d, 'change company Altair to Altair Engineering');
  assert.ok(r.changed && r.data.experience[0].company === 'Altair Engineering'); d = r.data;
  r = chatApply(d, 'my title at Titan is Senior Executive – Analytics');
  assert.ok(r.changed && r.data.experience[2].title === 'Senior Executive – Analytics'); d = r.data;
  r = chatApply(d, 'Titan dates are November 2025 to Present');
  assert.ok(r.changed && r.data.experience[2].period === 'November 2025 - Present'); d = r.data;
  r = chatApply(d, 'add bullet to Amazon: Automated SQL validation checks, improving accuracy by 25%.');
  assert.ok(r.changed && r.data.experience[1].bullets.length === 2, r.reply); d = r.data;
  r = chatApply(d, 'remove bullet containing dashboards from Altair Engineering');
  assert.ok(r.changed && r.data.experience[0].bullets.length === 0, r.reply); d = r.data;

  // Ambiguous company prefix must clarify, not guess, and not mutate.
  const before = JSON.stringify(d);
  r = chatApply(d, 'move Amazon to top');
  // Exact "Amazon" beats "Amazon Web Services", so this one is unambiguous.
  assert.ok(r.changed && r.data.experience[0].company === 'Amazon', r.reply); d = r.data;
  assert.notStrictEqual(JSON.stringify(d), before);
  r = chatApply(d, 'add bullet to Amazo: Should not land anywhere.');
  assert.ok(!r.changed && /matching|Which/.test(r.reply), r.reply);

  // Duplicate project names: rename asks to dedupe first; dedupe merges.
  r = chatApply(d, 'rename project Engine to GenAI Retail Analytics Engine');
  assert.ok(!r.changed && /remove duplicates/.test(r.reply), r.reply);
  r = chatApply(d, 'remove duplicates');
  assert.ok(r.changed, r.reply);
  assert.strictEqual(r.data.projects.length, 1);
  assert.strictEqual(r.data.projects[0].role, 'Lead Architect & Developer');
  assert.strictEqual(r.data.projects[0].bullets.length, 1);
  assert.strictEqual(r.data.certifications.length, 2);
  assert.ok(!JSON.stringify(r.data.skills).includes('"python"'));
  d = r.data;
  r = chatApply(d, 'rename project Engine to GenAI Retail Analytics Engine');
  assert.ok(r.changed && r.data.projects[0].name === 'GenAI Retail Analytics Engine'); d = r.data;
  r = chatApply(d, 'add project Sales Forecasting Dashboard');
  assert.ok(r.changed && r.data.projects.length === 2); d = r.data;
  r = chatApply(d, 'remove project Sales Forecasting Dashboard');
  assert.ok(r.changed && r.data.projects.length === 1); d = r.data;
  r = chatApply(d, 'remove experience at Amazon Web Services');
  assert.ok(r.changed && !r.data.experience.some(e => e.company === 'Amazon Web Services'));
});

test('59. Chat corrections: unknown/help/undo never mutate input', () => {
  const d = chatFixture();
  const snapshot = JSON.stringify(d);
  let r = chatApply(d, 'make it pop more please');
  assert.ok(!r.ok && !r.changed && r.unknown === true, 'unknown must flag for AI fallback, not dump examples');
  assert.ok(!/my location is Bengaluru/.test(r.reply), 'unknown reply must not dump the example list');
  assert.strictEqual(JSON.stringify(d), snapshot, 'unknown command mutated input');
  r = chatApply(d, 'change NonexistentThing to Something');
  assert.ok(!r.ok && !r.changed && /could not find/.test(r.reply));
  assert.strictEqual(JSON.stringify(d), snapshot, 'failed replace mutated input');
  r = chatApply(d, 'help');
  assert.ok(r.ok && !r.changed && r.reply.includes('my location is'));
  r = chatApply(d, 'undo that');
  assert.ok(r.ok && !r.changed && r.intent === 'undo');
  assert.strictEqual(JSON.stringify(d), snapshot);
});

test('60. Chat UI wired, accessible, print-hidden, cache-busted, in build', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  const css = fs.readFileSync('css/styles.css', 'utf8');
  const build = fs.readFileSync('scripts/build-public.js', 'utf8');
  assert.ok(html.includes('id="btn-chat-corrections"') && html.includes('id="chat-corrections-panel"'));
  assert.ok(html.includes('aria-live="polite"') && html.includes('for="chat-input"') && html.includes('aria-label="Close correction chat"'));
  assert.ok(html.indexOf('js/chat-corrections.js') > -1 && html.indexOf('js/chat-corrections.js') < html.indexOf('js/app.js'), 'chat script must load before app.js');
  assert.ok(html.includes('js/chat-corrections.js?v=20261227_production_shell') && html.includes('css/styles.css?v=20261227_production_shell'), 'cache-bust version bumped');
  assert.ok(build.includes("'js/chat-corrections.js'"), 'chat file in production build list');
  assert.ok(css.includes('@media print{.chat-fab,.chat-panel{display:none!important}}'), 'chat UI hidden in print');
  assert.ok(app.includes('initChatCorrections()') && app.includes('window.ResuCraftChat.applyCommand'));
  assert.ok(app.includes('msg.textContent = text'), 'chat messages inserted via textContent (XSS-safe)');
  assert.ok(app.includes("e.key === 'Enter'") && app.includes("e.key === 'Escape'"));
  assert.ok(app.includes('_chatUndoStack') && app.includes('this.populateEditor()') && app.includes('this.renderResumePreview()'));
});

test('61. Chat-set location/title render in Classic ATS; infra skills skip Data Visualization', () => {
  let d = chatFixture();
  d.skills['Data Infrastructure and Engineering'] = ['AWS (Redshift, S3)'];
  let r = chatApply(d, 'my location is Bengaluru, India');
  assert.ok(r.changed && r.data.location === 'Bengaluru, India', r.reply); d = r.data;
  r = chatApply(d, 'change my title to Senior Executive – Analytics');
  assert.ok(r.changed && r.data.targetTitle === 'Senior Executive – Analytics', r.reply); d = r.data;
  templates.setTemplate('classic-ats');
  const html = templates.render(d, []);
  assert.ok(html.includes('Bengaluru, India'), 'location missing from Classic ATS preview');
  assert.ok(html.includes('classic-title') && html.includes('Senior Executive – Analytics'), 'title missing from Classic ATS preview');
  r = chatApply(d, 'add skill Kubernetes');
  assert.ok(r.changed, r.reply);
  assert.ok(r.data.skills['Data Infrastructure and Engineering'].includes('Kubernetes'), JSON.stringify(r.data.skills));
  assert.ok(!r.data.skills['Data Visualization Tools'].includes('Kubernetes'));
});

test('62. Chat field synonyms: number/contact/mail/designation land in right fields', () => {
  // Vishal's exact phrasing that failed live: "change my number to ..."
  let d = chatFixture();
  let r = chatApply(d, 'change my number to 9000000001');
  assert.ok(r.changed && r.data.phone === '9000000001', r.reply); d = r.data;
  const cases = [
    ['my number is 9000000002', 'phone', '9000000002'],
    ['change my contact number to 9000000003', 'phone', '9000000003'],
    ['update my mobile to 9000000004', 'phone', '9000000004'],
    ['set contact to 9000000005', 'phone', '9000000005'],
    ['phone: 9000000006', 'phone', '9000000006'],
    ['change my mail id to vishal@example.com', 'email', 'vishal@example.com'],
    ['my gmail is vishal2@example.com', 'email', 'vishal2@example.com'],
    ['change my designation to Senior Executive', 'targetTitle', 'Senior Executive'],
    ['my city is Bengaluru', 'location', 'Bengaluru'],
    ['i am based in Bengaluru, India', 'location', 'Bengaluru, India'],
    ['change my linkedin id to linkedin.com/in/example', 'linkedin', 'linkedin.com/in/example'],
    ['change my github link to github.com/example', 'github', 'github.com/example']
  ];
  for (const [msg, prop, expected] of cases) {
    r = chatApply(d, msg);
    assert.ok(r.changed && r.data[prop] === expected, `${msg} -> ${r.reply}`);
    d = r.data;
  }
  // Replace-anywhere still works for non-field text.
  r = chatApply(d, 'change RapidMiner to Python');
  assert.ok(r.changed && !JSON.stringify(r.data.skills).includes('RapidMiner'), r.reply);
});

test('63. Chat human phrasing: typos, fillers, country-code follow-up with context', () => {
  let d = chatFixture();
  d.phone = '+91 7338285024';
  let ctx = {};
  // Vishal's exact sequence from his screenshots.
  let r = chat.applyCommand(d, 'change my number to 8792697704', ctx);
  assert.ok(r.changed && r.data.phone === '8792697704', r.reply);
  d = r.data; ctx = r.context;
  assert.strictEqual(ctx.lastField, 'phone');
  r = chat.applyCommand(d, 'add counttry code +91 man', ctx);
  assert.ok(r.changed && r.data.phone === '+91 8792697704', r.reply);
  d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'add country code +91', ctx);
  assert.ok(!r.changed && /already/.test(r.reply), r.reply);
  r = chat.applyCommand(d, 'remove country code bro', ctx);
  assert.ok(r.changed && r.data.phone === '8792697704', r.reply); d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'format my number properly pls', ctx);
  assert.ok(r.changed && r.data.phone === '+91 8792697704', r.reply); d = r.data; ctx = r.context;
  // Typo keywords + fillers elsewhere; values must not be mangled.
  r = chat.applyCommand(d, 'change my emial to vishal@example.com dude', ctx);
  assert.ok(r.changed && r.data.email === 'vishal@example.com', r.reply); d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'my locaton is Bengaluru, India yaar', ctx);
  assert.ok(r.changed && r.data.location === 'Bengaluru, India', r.reply); d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'Titan dates are November 2025 to Present', ctx);
  assert.ok(r.changed && r.data.experience[2].period === 'November 2025 - Present', r.reply);
});

test('64. Chat compound commands, questions, Hinglish, contextual edits', () => {
  let d = chatFixture();
  let ctx = {};
  let r = chat.applyCommand(d, 'change my number to 9000000001 and add skill dbt', ctx);
  assert.ok(r.changed && r.data.phone === '9000000001' && JSON.stringify(r.data.skills).includes('dbt'), r.reply);
  d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'add location Bengaluru and remove Excel from skills', ctx);
  // Excel is not in fixture skills: compound must be all-or-nothing.
  assert.ok(!r.ok && !r.changed && r.data.location === '', r.reply);
  r = chat.applyCommand(d, 'my location is Bengaluru, India and remove RapidMiner from skills', ctx);
  assert.ok(r.changed && r.data.location === 'Bengaluru, India' && !JSON.stringify(r.data.skills).includes('RapidMiner'), r.reply);
  d = r.data; ctx = r.context;
  // Questions answer without changing.
  const before = JSON.stringify(d);
  r = chat.applyCommand(d, 'which companies are listed?', ctx);
  assert.ok(r.ok && !r.changed && /Titan/.test(r.reply) && /Amazon/.test(r.reply), r.reply);
  r = chat.applyCommand(d, 'how many skills do I have?', ctx);
  assert.ok(r.ok && !r.changed && /\d+ skills/.test(r.reply), r.reply);
  r = chat.applyCommand(d, 'what is my phone number in this?', ctx);
  assert.ok(r.ok && !r.changed && r.reply.includes('9000000001'), r.reply);
  r = chat.applyCommand(d, 'is education present?', ctx);
  assert.ok(r.ok && !r.changed && /^No/.test(r.reply), r.reply);
  assert.strictEqual(JSON.stringify(d), before, 'questions must not mutate');
  // Hinglish basics.
  r = chat.applyCommand(d, 'skills mein snowflake add karo', ctx);
  assert.ok(r.changed && JSON.stringify(r.data.skills).toLowerCase().includes('snowflake'), r.reply);
  d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'my number galat hai, 9000000009 kar do', ctx);
  assert.ok(r.changed && r.data.phone === '9000000009', r.reply); d = r.data; ctx = r.context;
  // Contextual follow-ups.
  r = chat.applyCommand(d, 'capitalize my name', ctx);
  assert.ok(r.changed && r.data.name === 'Dataanalyst', r.reply); d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'no, make it Vishal Aradhya JC instead', ctx);
  assert.ok(r.changed && r.data.name === 'Vishal Aradhya JC', r.reply); d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'add skill kubernetes', ctx);
  assert.ok(r.changed, r.reply); d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'remove it', ctx);
  assert.ok(r.changed && !JSON.stringify(r.data.skills).toLowerCase().includes('kubernetes'), r.reply);
  d = r.data; ctx = r.context;
  r = chat.applyCommand(d, 'the company name is wrong, it should be Altair Engineering', ctx);
  assert.ok(r.changed && r.data.experience[0].company === 'Altair Engineering', r.reply);
});

test('65. Chat applyOperations: allowlist, atomicity, validation', () => {
  const d = chatFixture();
  const ops = [
    { op: 'set_field', field: 'location', value: 'Bengaluru, India' },
    { op: 'add_skill', skill: 'dbt' },
    { op: 'rename_company', from: 'Altair', to: 'Altair Engineering' },
    { op: 'set_experience_dates', company: 'Titan Company Ltd', period: 'November 2025 - Present' },
    { op: 'add_bullet', targetType: 'experience', target: 'Amazon', text: 'Automated SQL checks.' },
    { op: 'rewrite_summary', text: 'Analyst skilled in SQL and Python.' }
  ];
  let r = chat.applyOperations(d, ops);
  assert.ok(r.ok && r.changed, r.reply);
  assert.strictEqual(r.data.location, 'Bengaluru, India');
  assert.ok(JSON.stringify(r.data.skills).includes('dbt'));
  assert.strictEqual(r.data.experience[0].company, 'Altair Engineering');
  assert.strictEqual(r.data.experience[1].bullets.length, 2);
  assert.ok(r.summary.length > 0);
  // Unknown op -> atomic rejection, original untouched.
  const before = JSON.stringify(d);
  r = chat.applyOperations(d, [{ op: 'set_field', field: 'location', value: 'Pune' }, { op: 'drop_database' }]);
  assert.ok(!r.ok && !r.changed && r.data.location === '', r.reply);
  r = chat.applyOperations(d, [{ op: 'set_field', field: 'salary', value: '100' }]);
  assert.ok(!r.ok && !r.changed, r.reply);
  r = chat.applyOperations(d, [{ op: 'rename_company', from: 'Nonexistent Co', to: 'X' }]);
  assert.ok(!r.ok && !r.changed, r.reply);
  r = chat.applyOperations(d, [{ op: 'set_field', field: 'name', value: 'x'.repeat(301) }]);
  assert.ok(!r.ok && !r.changed, r.reply);
  r = chat.applyOperations(d, 'not-an-array');
  assert.ok(!r.ok && !r.changed);
  r = chat.applyOperations(d, []);
  assert.ok(r.ok && !r.changed);
  assert.strictEqual(JSON.stringify(d), before, 'applyOperations must never mutate input');
});

test('66. Server chat mode: validation, prompt contract, operations-only', () => {
  const fn = require('../netlify/functions/parse-resume');
  const v = fn._security.validatePayload;
  assert.strictEqual(v({ mode: 'chat', message: 'add country code +91 man', resume: { name: 'X' }, history: [{ role: 'user', content: 'hi' }] }), null);
  assert.ok(v({ mode: 'chat', message: '', resume: {} }), 'empty chat message rejected');
  assert.ok(v({ mode: 'chat', message: 'x'.repeat(2001), resume: {} }), 'oversized chat message rejected');
  assert.ok(v({ mode: 'chat', message: 'hi', resume: 'nope' }), 'non-object resume rejected');
  assert.ok(v({ mode: 'chat', message: 'hi', resume: {}, history: Array(17).fill({ role: 'user', content: 'x' }) }), 'oversized history rejected');
  assert.ok(v({ mode: 'chat', message: 'hi', resume: {}, history: [{ role: 'system', content: 'x' }] }), 'bad history role rejected');
  assert.ok(v({ mode: 'chat', message: 'hi', resume: { blob: 'x'.repeat(60001) } }), 'oversized chat resume rejected');
  const prompt = fn._security.CHAT_SYSTEM_INSTRUCTION;
  assert.ok(prompt.includes('"operations"') && prompt.includes('set_field') && prompt.includes('remove_duplicates'), 'prompt must define operations contract');
  assert.ok(/never return a whole resume/i.test(prompt), 'prompt must forbid whole-resume output');
  assert.ok(/never invent/i.test(prompt), 'prompt must enforce truthfulness');
  const fnSrc = fs.readFileSync('netlify/functions/parse-resume.js', 'utf8');
  assert.ok(fnSrc.includes("payload.mode === 'chat'") && fnSrc.includes('isChatMode'), 'handler must route chat mode');
});

test('67. Chat hybrid wiring: consent gating, typing, enable-AI retry, history/context', () => {
  const app = fs.readFileSync('js/app.js', 'utf8');
  const parserSrc = fs.readFileSync('js/resume-parser.js', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('css/styles.css', 'utf8');
  assert.ok(parserSrc.includes('async chatWithAI') && parserSrc.includes("mode: 'chat'"), 'client chatWithAI must exist');
  assert.ok(parserSrc.includes('this.assertAiConsent()'), 'chatWithAI must be consent-gated');
  assert.ok(app.includes('runChatAiFallback') && app.includes('showChatConsentPrompt'), 'app must have AI fallback + consent prompt');
  assert.ok(app.includes('btn-chat-enable-ai') && app.includes('Enable Gemini AI and retry'), 'in-panel enable button');
  assert.ok(app.includes('this.setAiEnabled(true)'), 'enable button must use existing consent setter');
  assert.ok(app.includes('_chatPendingMessage') && app.includes('runChatAiFallback(pending)'), 'pending message must auto-retry after consent');
  assert.ok(app.includes('chat-typing') && css.includes('.chat-typing'), 'typing indicator wired');
  assert.ok(app.includes('_chatHistory') && app.includes('_chatContext'), 'history/context tracked');
  assert.ok(app.includes('result.unknown') && app.includes('this.isAiEnabled()'), 'unknown routes by consent state');
  assert.ok(app.includes('applyOperations'), 'AI operations validated locally before applying');
  assert.ok(html.includes('only with your consent'), 'panel copy must be honest about consent');
  assert.ok(html.includes('js/chat-corrections.js?v=20261227_production_shell'), 'cache-bust bumped');
  assert.ok(app.includes('add country code +91'), 'chips include realistic follow-up');
});


test('68. Project period: standalone/same-line date parses to period, role-is-date repairs', () => {
  const v3 = ctx.window.ResumeParserV3;
  const head = 'Arlin Joshua\nData Analyst\narlin@example.com\nKEY PROJECTS\n';
  const tail = '\n• Performed end-to-end data analysis using Python, SQL, and Power BI.\n• Cleaned and processed 10,000+ rows of sales data using Pandas.\nCERTIFICATIONS\nData Analytics Course - Q & J Spiders';
  for (const titleBlock of [
    'Superstore - Sales Analysis\n07/2026',
    'Superstore - Sales Analysis 07/2026',
    'Superstore - Sales Analysis (07/2026)',
    'Superstore - Sales Analysis\nJan 2026 - Mar 2026'
  ]) {
    const expected = titleBlock.includes('Jan') ? 'Jan 2026 - Mar 2026' : '07/2026';
    const parsed = v3.parseText(head + titleBlock + tail);
    assert.strictEqual(parsed.projects.length, 1, titleBlock);
    assert.strictEqual(parsed.projects[0].name, 'Superstore - Sales Analysis', titleBlock);
    assert.strictEqual(parsed.projects[0].period, expected, titleBlock);
    assert.strictEqual(parsed.projects[0].role, '', titleBlock);
    assert.strictEqual(parsed.projects[0].bullets.length, 2, titleBlock);
  }
  // Legacy parser: same shapes.
  let legacy = parser.parseProjects(['Superstore - Sales Analysis', '07/2026', '• Performed analysis using Python.']);
  assert.strictEqual(legacy[0].period, '07/2026');
  assert.strictEqual(legacy[0].role, '');
  legacy = parser.parseProjects(['Superstore - Sales Analysis 07/2026', '• Performed analysis.']);
  assert.strictEqual(legacy[0].name, 'Superstore - Sales Analysis');
  assert.strictEqual(legacy[0].period, '07/2026');
  // Sanitizer + Gemini normalize repair role/tech dates; real role kept.
  const repaired = v3.sanitize({ projects: [{ name: 'Superstore - Sales Analysis', role: '07/2026', tech: '', bullets: ['Built dashboard.'] }] }, '');
  assert.strictEqual(repaired.projects[0].period, '07/2026');
  assert.strictEqual(repaired.projects[0].role, '');
  const ai = parser.normalizeGeminiOutput({ name: 'X', projects: [{ name: 'Superstore', role: '07/2026', bullets: ['Built it.'] }] });
  assert.strictEqual(ai.projects[0].period, '07/2026');
  assert.strictEqual(ai.projects[0].role, '');
  const legit = parser.normalizeProjectPeriod({ name: 'App', role: 'Lead Developer (2024)', tech: 'Python', period: '' });
  assert.strictEqual(legit.role, 'Lead Developer (2024)', 'real role containing a date is not stolen');
  assert.strictEqual(legit.period, '');
  // Server + client Gemini schema/prompt carry period.
  const fnSrc = fs.readFileSync('netlify/functions/parse-resume.js', 'utf8');
  const parserSrc = fs.readFileSync('js/resume-parser.js', 'utf8');
  assert.ok(fnSrc.includes('period: string') && fnSrc.includes('never put a date in role or name'), 'server schema/prompt period');
  assert.ok(parserSrc.includes('period: string') && parserSrc.includes('a project date goes in period'), 'client schema/prompt period');
});

test('69. Project period renders on title row (classic + generic), no standalone date row', () => {
  const legacyProj = [{ name: 'Superstore - Sales Analysis', role: '07/2026', tech: '', link: 'github.com/ArlinJosh/Superstore-Sales-Analysis', bullets: ['Performed analysis.'] }];
  const classic = templates.renderClassicProjects(legacyProj, []);
  const titleRow = classic.match(/<div class="classic-exp-title-row">([\s\S]*?)<\/div>/)[1];
  assert.ok(titleRow.includes('Superstore - Sales Analysis') && titleRow.includes('classic-proj-period') && titleRow.includes('07/2026'), 'classic title row carries name + period');
  assert.ok(titleRow.includes('github.com/ArlinJosh/Superstore-Sales-Analysis'), 'classic full link stays on title row');
  assert.ok(!classic.includes('classic-exp-company-row'), 'no role/company row for a bare date');
  assert.strictEqual((classic.match(/07\/2026/g) || []).length, 1, 'date appears once');
  const generic = templates.renderProjectsSection(legacyProj, []);
  const header = generic.match(/<div class="proj-header">([\s\S]*?)<div class="proj-tech-row">|<div class="proj-header">([\s\S]*?)<ul/);
  assert.ok(generic.includes('proj-period') && generic.includes('07/2026'), 'generic period rendered');
  assert.ok(generic.indexOf('proj-period') < generic.indexOf('proj-bullets'), 'generic period in header, before bullets');
  assert.ok(!generic.includes('<em>07/2026</em>'), 'date not rendered as role');
  // Real role/tech still render below the title row.
  const withRole = templates.renderClassicProjects([{ name: 'App', role: 'Lead Developer', tech: 'Python', period: '07/2026', bullets: ['Built it.'] }], []);
  assert.ok(withRole.includes('classic-exp-company-row') && withRole.includes('Lead Developer'), 'real role row preserved');
  const css = fs.readFileSync('css/resume-templates.css', 'utf8');
  assert.ok(css.includes('.classic-proj-meta') && css.includes('.proj-period'), 'period CSS present');
});

test('70. Editor period field, DOCX/plain-text period, inline-sync period wiring', () => {
  const app = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(app.includes('proj-period-input') && app.includes("placeholder=\"Period / Date (e.g. 07/2026)\""), 'editor period input');
  assert.ok(app.includes("querySelectorAll('.proj-period-input')") && app.includes('projects[idx].period = e.target.value'), 'period read back');
  assert.ok(app.includes("querySelectorAll('.proj-role-input')"), 'role listener bound');
  assert.ok(app.includes('repairProjectPeriods()') && app.includes('this.repairProjectPeriods();'), 'migration on populate');
  assert.ok(app.includes('period: ""'), 'add-project default period');
  assert.ok(app.includes('project.period ? ` (${project.period})`'), 'DOCX heading carries period');
  assert.ok(app.includes('p.period ? ` (${p.period})`'), 'plain-text copy carries period');
  assert.ok(app.includes('.classic-proj-period, .proj-period'), 'inline sync reads period element');
  assert.ok(app.includes("period: x.period || prev.period || ''"), 'inline sync writes period back');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('js/templates.js?v=20261227_production_shell'), 'cache-bust bumped');
});

test('71. Chat layout complaints, why-guard, set project dates, set_project_dates op', () => {
  const base = () => ({
    name: 'Arlin Joshua', location: '', skills: {}, education: [], certifications: [],
    experience: [{ title: 'Operations & Data Support Intern', company: 'Rats Technologies', period: '', bullets: [] }],
    projects: [{ name: 'Superstore - Sales Analysis', role: '07/2026', tech: '', bullets: ['Performed analysis.'] }]
  });
  // His exact message: sensible answer + data repaired, no company error.
  let r = chat.applyCommand(base(), 'why project date is down of project title', {});
  assert.ok(r.ok && !r.unknown, r.reply);
  assert.ok(!/could not find a company/i.test(r.reply), r.reply);
  assert.ok(/same row as the title/i.test(r.reply) && r.reply.includes('07/2026'), r.reply);
  assert.strictEqual(r.data.projects[0].period, '07/2026');
  assert.strictEqual(r.data.projects[0].role, '');
  for (const msg of [
    'why is the date below the project title',
    'project date should be next to title',
    'put date beside project name',
    'move project date up',
    'date is coming down man'
  ]) {
    r = chat.applyCommand(base(), msg, {});
    assert.ok(r.ok && !/could not find a company/i.test(r.reply), `${msg} -> ${r.reply}`);
    assert.ok(/title/i.test(r.reply), `${msg} -> ${r.reply}`);
  }
  r = chat.applyCommand(base(), 'why company date is below', {});
  assert.ok(r.ok && /company line/i.test(r.reply), r.reply);
  // Unknown why-questions route to AI/consent flow, never bogus errors.
  r = chat.applyCommand(base(), 'why did the parser eat my homework', {});
  assert.ok(!r.ok && r.unknown && !r.changed, r.reply);
  r = chat.applyCommand(base(), 'why is my location blank', {});
  assert.ok(r.ok && /blank/i.test(r.reply), r.reply);
  // Set project dates, several phrasings.
  r = chat.applyCommand(base(), 'Superstore project date is 08/2026', {});
  assert.ok(r.ok && r.data.projects[0].period === '08/2026' && r.data.projects[0].role === '', r.reply);
  r = chat.applyCommand(base(), 'change project date to July 2026', {});
  assert.ok(r.ok && r.data.projects[0].period === 'July 2026', r.reply);
  r = chat.applyCommand(base(), 'Superstore date is 09/2026', {});
  assert.ok(r.ok && r.data.projects[0].period === '09/2026', r.reply);
  // Company dates still work and are not stolen by project logic.
  r = chat.applyCommand(base(), 'Rats Technologies dates are January 2025 to March 2025', {});
  assert.ok(r.ok && r.data.experience[0].period === 'January 2025 - March 2025', r.reply);
  // AI operation + server prompt allowlist.
  r = chat.applyOperations(base(), [{ op: 'set_project_dates', project: 'Superstore', period: '10/2026' }]);
  assert.ok(r.ok && r.changed && r.data.projects[0].period === '10/2026', r.reply);
  r = chat.applyOperations(base(), [{ op: 'set_project_dates', project: 'Nope', period: '10/2026' }]);
  assert.ok(!r.ok && !r.changed, r.reply);
  const fn = require('../netlify/functions/parse-resume');
  assert.ok(fn._security.CHAT_SYSTEM_INSTRUCTION.includes('set_project_dates'), 'server prompt allowlists set_project_dates');
  assert.ok(fn._security.CHAT_SYSTEM_INSTRUCTION.includes('why project date is down'), 'server prompt covers layout question');
});

// 72. Old Flash models, quality-optimised thinking (no MINIMAL / budget 0)
test('72. Old Flash models with HIGH thinking, no minimal/budget0', () => {
  for (const f of ['netlify/functions/parse-resume.js', 'js/resume-parser.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(src.includes('gemini-3-flash-preview'), f + ' keeps old primary model');
    assert.ok(!/gemini-4-carbon|gemini-4-neon|gemini-helium/.test(src), f + ' has no Carbon/Neon/Helium');
    assert.ok(!src.includes("thinkingLevel: 'MINIMAL'"), f + ' no MINIMAL thinking');
    assert.ok(!src.includes('thinkingBudget: 0'), f + ' no zero thinking budget');
    assert.ok(src.includes("thinkingLevel: 'HIGH'"), f + ' HIGH thinking');
    assert.ok(src.includes('thinkingBudget: 8192'), f + ' 2.5 budget 8192');
  }
});

// 73. Cross-role duplicate bullet: source heading decides the owner
test('73. Cross-role duplicate bullet kept only under source-heading owner', () => {
  const v3 = ctx.window.ResumeParserV3;
  const source = [
    'PRIYA NAIR', 'Data Analyst', 'EXPERIENCE',
    'Senior Data Analyst — RetailCo', 'January 2022 - Present',
    '- Built sales dashboards used by 120 store managers.',
    '- Reduced weekly reporting time by 6 hours through automation.',
    'Data Analyst — ShopKart', 'June 2020 - December 2021',
    '- Analysed funnel conversion and improved checkout completion by 8%.'
  ].join('\n');
  const dup = 'Analysed funnel conversion and improved checkout completion by 8%.';
  const make = () => ({ name: 'PRIYA NAIR', experience: [
    { title: 'Senior Data Analyst', company: 'RetailCo', period: 'January 2022 - Present',
      bullets: ['Built sales dashboards used by 120 store managers.', 'Reduced weekly reporting time by 6 hours through automation.', dup] },
    { title: 'Data Analyst', company: 'ShopKart', period: 'June 2020 - December 2021', bullets: [dup] }
  ] });
  // Exact duplicate copied into the earlier role: removed there, kept in ShopKart.
  let out = v3.sanitize(make(), source);
  assert.strictEqual(out.experience[0].bullets.length, 2, 'RetailCo keeps only its own bullets');
  assert.deepStrictEqual([...out.experience[1].bullets], [dup], 'ShopKart keeps the bullet');
  // Near-duplicate wording in the wrong role is also removed.
  const near = make(); near.experience[0].bullets[2] = 'Analysed funnel conversion and improved checkout completion by 8 percent.';
  out = v3.sanitize(near, source);
  assert.strictEqual(out.experience[0].bullets.length, 2, 'near-duplicate removed from RetailCo');
  assert.strictEqual(out.experience[1].bullets.length, 1);
  // No source evidence: fallback keeps the first copy only.
  out = v3.sanitize(make(), '');
  assert.strictEqual(out.experience[0].bullets.length, 3, 'fallback keeps first');
  assert.strictEqual(out.experience[1].bullets.length, 0, 'fallback drops later copy');
  // Legitimately distinct bullets (different metric) are never deleted.
  out = v3.sanitize({ experience: [
    { title: 'Senior Data Analyst', company: 'RetailCo', bullets: ['Improved checkout completion by 8% through funnel analysis work.'] },
    { title: 'Data Analyst', company: 'ShopKart', bullets: ['Improved checkout completion by 12% through funnel analysis work.'] }
  ] }, '');
  assert.strictEqual(out.experience[0].bullets.length, 1);
  assert.strictEqual(out.experience[1].bullets.length, 1, 'distinct metric bullet kept');
  // Source genuinely repeating a bullet under both headings keeps both.
  const repeatSource = 'EXPERIENCE\nSenior Data Analyst — RetailCo\n- Mentored four junior analysts on SQL and dashboard design.\nData Analyst — ShopKart\n- Mentored four junior analysts on SQL and dashboard design.';
  out = v3.sanitize({ experience: [
    { title: 'Senior Data Analyst', company: 'RetailCo', bullets: ['Mentored four junior analysts on SQL and dashboard design.'] },
    { title: 'Data Analyst', company: 'ShopKart', bullets: ['Mentored four junior analysts on SQL and dashboard design.'] }
  ] }, repeatSource);
  assert.strictEqual(out.experience[0].bullets.length, 1, 'genuine repeat kept in first role');
  assert.strictEqual(out.experience[1].bullets.length, 1, 'genuine repeat kept in second role');
});

// 74. Inline formatting persists across templates, sanitised; Tech spacing
test('74. Inline bold/italic/underline persist across all templates safely', () => {
  const clean = templates.sanitizeInlineHtml(
    '<b>Bold</b> <i>ital</i> <u>under</u><script>alert(1)</script>' +
    '<img src=x onerror="alert(2)"><a href="javascript:alert(3)">link</a> ' +
    '<strong class="phrase-bold">auto</strong> <mark class="kw-matched">SQL</mark> ' +
    '<span style="font-weight: 700">spanbold</span>');
  assert.ok(clean.includes('<strong>Bold</strong>'), clean);
  assert.ok(clean.includes('<em>ital</em>') && clean.includes('<u>under</u>'), clean);
  assert.ok(!/script|onerror|javascript:|<img|<a |<mark|phrase-bold/.test(clean), 'no XSS/auto markup: ' + clean);
  assert.ok(clean.includes('auto') && clean.includes('SQL'), 'auto markup unwrapped, text kept');
  assert.ok(clean.includes('<strong>spanbold</strong>'), 'styled span bold kept');

  const data = {
    name: 'Test Candidate', targetTitle: 'Analyst', email: 't@example.com',
    summary: 'First sentence here. Second sentence follows.',
    summaryHtml: '<b>First</b> sentence here. Second <em>sentence</em> follows.',
    skills: { Core: ['SQL'] },
    experience: [{ title: 'Analyst', company: 'Acme', period: '2022 - Present',
      bullets: ['Improved sales by 10%.'], bulletsHtml: ['Improved <u>sales</u> by 10%.'] }],
    projects: [{ name: 'Engine', role: 'Lead', tech: 'Python', period: '07/2026',
      bullets: ['Built it.'], bulletsHtml: ['<b>Built</b> it.'] }],
    education: [], certifications: []
  };
  for (const tpl of ['classic-ats', 'tech', 'executive', 'minimal', 'nordic']) {
    templates.setTemplate(tpl);
    const out = templates.render(data, []);
    assert.ok(out.includes('<strong>First</strong>'), tpl + ' summary bold');
    assert.ok(out.includes('<em>sentence</em>'), tpl + ' summary italic');
    assert.ok(out.includes('<u>sales</u>'), tpl + ' bullet underline');
    assert.ok(out.includes('<strong>Built</strong>'), tpl + ' project bullet bold');
    assert.ok(out.includes('here. Second'), tpl + ' sentence spacing preserved');
  }
  // Stale HTML (text edited elsewhere) is ignored, not rendered.
  assert.ok(!templates.renderRichText('Changed text.', '<b>Old</b> text.', []).includes('<strong>'));
  // Tampered stored HTML cannot inject even if text matches.
  const evil = templates.renderRichText('Hi there.', '<b onclick="alert(1)">Hi</b> there.<script>alert(2)</script>', []);
  assert.ok(!/onclick|script/.test(evil), evil);

  const app = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(app.includes('this.resumeData.summaryHtml = summaryHtml'), 'sync stores summary formatting');
  assert.ok(app.includes('bulletsHtml: x.bulletEls.map'), 'sync stores bullet formatting');
  assert.ok(app.includes('if (this.inlineEditing) this.syncInlineEdits();\n      window.resumeTemplates.setTemplate'),
    'template switch syncs inline edits first');
  const css = fs.readFileSync('css/resume-templates.css', 'utf8');
  assert.ok(/\.tpl-tech \.summary-text \{[^}]*text-align: left/.test(css), 'Tech summary not justified');
  assert.ok(fs.readFileSync('index.html', 'utf8').includes('js/templates.js?v=20261227_production_shell'), 'cache-bust bumped');
});


// 75. Confirm-to-add gap skills, upskilling line, keyword-mirroring prompts
test('75. Confirm-to-add: ticked gap skill added, unticked stays out, upskilling line honest', () => {
  const ctx2 = { window: { resumeEngine: engine }, console, document: { addEventListener() {} },
    SAMPLE_PROFILES: { vishal_aradhya: {} }, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx2);
  vm.runInContext(fs.readFileSync('js/app.js', 'utf8') + '\nwindow.__App = ResuCraftApp;', ctx2);
  const mkApp = () => {
    const app = Object.create(ctx2.window.__App.prototype);
    app.resumeData = {
      summary: 'Data analyst with 3 years in retail analytics using SQL and Power BI dashboards.',
      skills: { 'Data Visualization & BI': ['Power BI'], 'Programming & Querying': ['SQL'] },
      experience: [{ title: 'Data Analyst', company: 'RetailCo', bullets: ['Built Power BI dashboards tracking stock movement across 120 stores.'] }],
      projects: [], education: [], certifications: []
    };
    return app;
  };
  const missing = [
    { term: 'AWS QuickSight', category: 'Data Visualization & BI' },
    { term: 'Inventory Turnover', category: 'Domain Knowledge' },
    { term: 'SKU Rationalization', category: 'Domain Knowledge' }
  ];
  const plan = {
    decisions: missing.map(k => ({ term: k.term, status: 'unsupported', reason: 'no evidence' })),
    skillsToAdd: [{ term: 'AWS QuickSight', targetCategory: 'Data Visualization & BI' }],
    bulletEdits: [{ expIdx: 0, bIdx: 0, text: 'Built AWS QuickSight dashboards tracking stock movement across 120 stores, improving reporting accuracy by 40%.' }],
    summary: 'Data analyst with 3 years in retail analytics using SQL, Power BI and AWS QuickSight dashboards for store teams.',
    gaps: missing.map(k => k.term)
  };
  // Nothing ticked: no gap skill added, invented metric/tool bullet+summary blocked.
  let app = mkApp();
  let r = app.applyAITailoring(JSON.parse(JSON.stringify(plan)), missing, new Set());
  const flat = () => Object.values(app.resumeData.skills).flat();
  assert.ok(!flat().some(x => /quicksight|inventory|sku/i.test(x)), 'unticked gaps stay out: ' + flat());
  assert.ok(!/QuickSight/.test(app.resumeData.experience[0].bullets[0]), 'blocked tool bullet rejected');
  assert.ok(!/QuickSight/.test(app.resumeData.summary), 'blocked tool summary rejected');
  assert.strictEqual(r.confirmedSkillsAdded.length, 0);
  // User claims QuickSight only + upskilling for the rest.
  app = mkApp();
  r = app.applyAITailoring(JSON.parse(JSON.stringify(plan)), missing,
    new Set(['confirm-skill:aws quicksight', 'upskilling']));
  assert.ok(flat().includes('AWS QuickSight'), 'confirmed skill added: ' + JSON.stringify(app.resumeData.skills));
  assert.ok(!flat().some(x => /inventory turnover|sku/i.test(x)), 'unconfirmed gaps still out');
  assert.strictEqual(r.confirmedSkillsAdded.join(','), 'AWS QuickSight');
  assert.ok(r.upskillingAdded && /Actively upskilling in Inventory Turnover and SKU Rationalization\./.test(app.resumeData.summary),
    'upskilling line for unclaimed gaps: ' + app.resumeData.summary);
  assert.ok(!/upskilling in[^.]*QuickSight/i.test(app.resumeData.summary), 'claimed skill not in upskilling line');
  // Arbitrary confirmed term not in JD gaps is refused.
  app = mkApp();
  r = app.applyAITailoring(JSON.parse(JSON.stringify(plan)), missing, new Set(['confirm-skill:kubernetes']));
  assert.ok(!flat().some(x => /kubernetes/i.test(x)), 'non-gap confirm refused');
  // Modal wiring + prompt mirroring.
  const appSrc = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(appSrc.includes('ai-diff-confirm-skill') && appSrc.includes('I genuinely have / have used'), 'confirm checkboxes in modal');
  assert.ok(appSrc.includes('ai-diff-upskilling') && appSrc.includes('Add upskilling line for gaps'), 'upskilling checkbox in modal');
  const fn = require('../netlify/functions/parse-resume');
  assert.ok(/KEYWORD MIRRORING/.test(fn._security.TAILOR_FULL_SYSTEM_INSTRUCTION), 'tailor-full mirroring');
  assert.ok(/surface them via skillsToAdd/i.test(fn._security.TAILOR_FULL_SYSTEM_INSTRUCTION), 'surface evidenced skills');
  assert.ok(/BI dashboarding/.test(fn._security.TAILOR_FULL_SYSTEM_INSTRUCTION), 'adjacent generic framing');
  assert.ok(/KEYWORD MIRRORING/.test(fn._security.TAILOR_SYSTEM_INSTRUCTION), 'bullet mirroring');
  assert.ok(fs.readFileSync('index.html', 'utf8').includes('js/app.js?v=20261227_production_shell'), 'cache-bust bumped');
});

// 76. Auto-bold important words: tools, metrics, capped density
test('76. Auto-bold tools/metrics in bullets+summary, capped, no full-line bold', () => {
  const b1 = templates.processText('Built a Python-based GUI automation tool integrated with a C++ backend to replace manual XML-based workflows for hierarchical browser view creation in HyperMesh, reducing configuration effort by ~40-50% and setup errors by ~35-40%.', []);
  for (const w of ['Python', 'C++', 'XML', 'HyperMesh']) {
    assert.ok(b1.includes(`<strong class="tool-bold">${w}</strong>`), w + ' bold: ' + b1);
  }
  assert.ok(b1.includes('<strong class="metric-bold">~40-50%</strong>'), 'range metric bold: ' + b1);
  assert.ok(!/<strong[^>]*>Built a/.test(b1) && !/<strong[^>]*>reducing configuration effort/.test(b1), 'plain words not bold');
  const b2 = templates.processText('Engineered a REST-like JSON-based IPC interface between Python GUI and C++ backend for structured data exchange across production simulation workflows and model synchronization.', []);
  for (const w of ['REST', 'JSON', 'IPC', 'Python', 'C++']) {
    assert.ok(b2.includes(`<strong class="tool-bold">${w}</strong>`), w + ' bold: ' + b2);
  }
  // Wrapped continuation line must not bold wholesale.
  const b3 = templates.processText('Refactored performance-critical C++ modules to optimize memory allocation and algorithmic efficiency, contributing to ~10-15% improvement in application performance stability on production builds.', []);
  assert.ok(b3.includes('<strong class="tool-bold">C++</strong>'), 'C++ bold');
  assert.ok(!/<strong[^>]*>[^<]{60,}<\/strong>/.test(b3), 'no long/full-line bold span: ' + b3);
  // Density cap: at most 6 bold spans per bullet.
  const dense = templates.processText('Used Python, SQL, AWS, Docker, Kubernetes, Terraform, Jenkins, Git, Linux and Redis to cut latency by 30% across 12 regions for platform teams.', []);
  assert.ok((dense.match(/<strong/g) || []).length <= 6, 'span cap: ' + dense);
  // Acronym words in lowercase prose are not bolded as tools.
  const prose = templates.processText('Took rest breaks and improved json handling documentation quality across the wider engineering organisation over several release cycles.', []);
  assert.ok(!prose.includes('>rest</strong>'), 'lowercase rest not REST: ' + prose);
  // ATS text unchanged once tags stripped.
  const strip = h => h.replace(/<[^>]*>/g, '');
  assert.strictEqual(strip(b1), 'Built a Python-based GUI automation tool integrated with a C++ backend to replace manual XML-based workflows for hierarchical browser view creation in HyperMesh, reducing configuration effort by ~40-50% and setup errors by ~35-40%.');
  // Resume's own skills bold even if not in ontology/lexicon.
  const data = {
    name: 'Test Candidate', targetTitle: 'Engineer', email: 't@example.com',
    summary: 'Software Engineer with 2 years building BrowserStudio automation in Python and C++ for HyperMesh users.',
    skills: { Core: ['BrowserStudio', 'Python', 'C++'] },
    experience: [{ title: 'Intern', company: 'Altair', period: '2024 - 2025',
      bullets: ['Built BrowserStudio workflows in Python, reducing setup effort by 45% for engineers.'] }],
    projects: [{ name: 'CloudCare', role: 'Dev', tech: 'AWS EC2, Lambda', period: '2025',
      bullets: ['Deployed services on AWS using EC2 and Lambda, cutting deployment time by 60%.'] }],
    education: [], certifications: []
  };
  for (const tpl of ['classic-ats', 'tech', 'executive', 'minimal', 'nordic']) {
    templates.setTemplate(tpl);
    const out = templates.render(data, []);
    assert.ok(out.includes('<strong class="tool-bold">BrowserStudio</strong>'), tpl + ' own-skill bold');
    assert.ok(out.includes('<strong class="tool-bold">Python</strong>'), tpl + ' Python bold');
    assert.ok(out.includes('<strong class="metric-bold">45%</strong>'), tpl + ' metric bold');
    assert.ok(out.includes('<strong class="tool-bold">Lambda</strong>'), tpl + ' project tech bold');
  }
  // User inline formatting still wins over auto-bold.
  const user = templates.renderRichText('Built Python tools for engineers.', '<b>Built</b> Python tools for engineers.', []);
  assert.strictEqual(user, '<strong>Built</strong> Python tools for engineers.');
  // XSS payload stays escaped.
  const evil = templates.processText('Built Python <script>alert(1)</script> tools reducing errors by 20% across teams.', []);
  assert.ok(!evil.includes('<script>'), 'no script injection: ' + evil);
  assert.ok(fs.readFileSync('index.html', 'utf8').includes('js/templates.js?v=20261227_production_shell'), 'cache-bust bumped');
});

// 77. UI/UX overhaul: constrained layout, sticky preview/toolbar, modal + chat safe areas
test('77. UI design-system layer: max-width shell, sticky panes, modal footer, chat offset', () => {
  const css = fs.readFileSync('css/styles.css', 'utf8');
  const layer = css.slice(css.indexOf('UI/UX OVERHAUL'));
  assert.ok(layer.length > 4000, 'design-system layer present');
  assert.ok(layer.includes('--rc-max:1600px'), 'max-width container token');
  assert.ok(/\.studio-container\{[^}]*max-width:var\(--rc-max\)/.test(layer), 'studio constrained');
  assert.ok(layer.includes('grid-template-columns:minmax(360px,440px) minmax(0,1fr)'), 'fixed-ratio two-pane');
  assert.ok(/\.right-studio\{[^}]*position:sticky/.test(layer), 'preview pane sticky');
  assert.ok(/\.canvas-viewport\{[^}]*overflow:auto/.test(layer), 'preview own scroll');
  assert.ok(layer.includes('padding:24px 24px 96px'), 'canvas bottom clearance for chat fab');
  assert.ok(layer.includes('height:52px!important') && layer.includes('flex-wrap:nowrap!important'), 'one-row preview toolbar');
  assert.ok(/\.modal-footer\{[^}]*position:sticky;bottom:0/.test(layer), 'modal sticky footer');
  assert.ok(/\.modal-body\{[^}]*overflow-y:auto/.test(layer), 'modal scrollable body');
  assert.ok(layer.includes('right:max(20px,calc((100vw - var(--rc-max))/2 + 20px))'), 'chat fab safe offset');
  assert.ok(layer.includes('env(safe-area-inset-bottom'), 'mobile safe area');
  assert.ok(/@media \(max-width:768px\)[\s\S]*\.chat-panel\{[^}]*width:100vw/.test(layer), 'mobile chat full-width sheet');
  assert.ok(layer.includes('button:disabled'), 'disabled states');
  assert.ok(layer.includes(':focus-visible'), 'focus states');
  const tpl = fs.readFileSync('css/resume-templates.css', 'utf8');
  assert.ok(tpl.includes('max-width: min(794px, 100%)'), 'resume page never wider than pane');
  assert.ok(fs.readFileSync('index.html', 'utf8').includes('css/styles.css?v=20261227_production_shell'), 'cache-bust bumped');
});

// 78. Editor shell: slim header, menus, match detail in left panel, one toolbar row
test('78. Editor shell: 56px header, Tools/Design menus, match breakdown, toast side', () => {
  const css = fs.readFileSync('css/styles.css', 'utf8');
  const layer = css.slice(css.indexOf('EDITOR SHELL'));
  const html = fs.readFileSync('index.html', 'utf8');
  const app = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(layer.length > 3000, 'editor shell present');
  assert.ok(layer.includes('--rc-landing-max:1040px'), 'landing shell token');
  assert.ok(/\.app-header\{[^}]*calc\(\(100vw - var\(--rc-landing-max\)\)\/2\)/.test(layer), 'header aligns to landing shell');
  // Header cannot grow into a dashboard: fixed height, compact match pill.
  assert.ok(layer.includes('--rc-editor-header:56px'), 'editor header token');
  assert.ok(/#view-results \.results-header-bar\{[^}]*height:var\(--rc-editor-header\)/.test(layer), 'fixed-height editor header');
  assert.ok(html.includes('class="match-pill"') && !html.includes('rhb-score-strip'), 'compact match pill, no score strip');
  // Secondary actions and design settings are in menus, not permanent rows.
  for (const id of ['btn-editor-tools', 'editor-tools-menu', 'btn-design-menu', 'design-menu']) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  }
  assert.ok(app.includes('initShellMenus') && app.includes("setAttribute('aria-expanded'"), 'menus wired with aria state');
  const toolsMenu = html.slice(html.indexOf('id="editor-tools-menu"'), html.indexOf('id="btn-print-pdf-results"'));
  for (const id of ['btn-open-cover-letter', 'btn-open-versions', 'btn-open-tracker', 'btn-open-interview', 'btn-export-docx', 'btn-copy-ats-results']) {
    assert.ok(toolsMenu.includes(`id="${id}"`), `${id} in Tools menu`);
  }
  const designMenu = html.slice(html.indexOf('id="design-menu"'), html.indexOf('id="page-fit-badge"'));
  for (const id of ['font-family-select', 'font-size-select', 'toggle-kw-highlight', 'btn-open-template-gallery']) {
    assert.ok(designMenu.includes(`id="${id}"`), `${id} in Design menu`);
  }
  assert.ok(designMenu.includes('color-picker-group'), 'accent swatches in Design menu');
  // Match breakdown sits in the left panel, after the active resume card.
  const activeCard = html.indexOf('id="main-active-resume-card"');
  const breakdown = html.indexOf('class="match-breakdown"');
  const tailor = html.indexOf('id="auto-tailor-banner"');
  assert.ok(activeCard < breakdown && breakdown < tailor, 'match breakdown between resume card and tailor action');
  for (const id of ['cov-score-val', 'tech-score-val', 'quant-score-val', 'verb-score-val']) {
    assert.ok(html.slice(breakdown, tailor).includes(`id="${id}"`), `${id} in match breakdown`);
  }
  assert.ok(layer.includes('.match-breakdown .rhb-metrics-row'), 'breakdown metric grid');
  // Short labels keep the toolbar to one row; font select is full-width in its menu.
  assert.ok(html.includes('<span>Classic</span>') && html.includes('<span>Nordic</span>'), 'short template labels');
  assert.ok(html.includes('Sora · Geometric') && !html.includes('Sora — Clean Geometric'), 'short font label');
  assert.ok(layer.includes('#view-results .design-menu #font-family-select') && layer.includes('width:100%;min-width:0;max-width:none'), 'design selects full width');
  // Toasts bottom-left clear of preview/chat, mobile above chat fab, print-hidden.
  assert.ok(/#toast-container\{[^}]*left:max\(20px,calc\(\(100vw - var\(--rc-max\)\)\/2 \+ 20px\)\);[^}]*right:auto;bottom:20px/.test(layer), 'toast bottom-left');
  assert.ok(/@media \(max-width:768px\)[\s\S]*#toast-container\{[^}]*bottom:calc\(72px/.test(layer), 'mobile toast above chat fab');
  assert.ok(layer.includes('.shell-menu,.results-header-bar{display:none!important}'), 'shell print-hidden');
  assert.ok(html.includes('css/styles.css?v=20261227_production_shell'), 'cache-bust bumped');
});

// 79. P0 parser: decorative Canva headings, skill bars, numeric dates, pipe skills
test('79. P0 parser decorative headings, skill bars, numeric dates and pipe skills', () => {
  const parsed = parser.parseText(`ARJUN PATEL
Nurse Team Lead
✉ arjun@example.com  ☎ +91 9000000012  ⌂ Pune, India
✦ PROFILE ✦
Senior Staff Nurse with 5+ years of experience.
✦ SKILLS ✦
EMR Documentation ████░░
IV Therapy █████░░
✦ EXPERIENCE ✦
Nurse Team Lead
Sunrise Medical Centre
11/2025 - Present
- Led fall-prevention rounds, lowering falls by 19%.
Senior Staff Nurse
CityCare Clinics
03/2023 - 10/2025
- Trained 12 new nurses.
✦ EDUCATION ✦
B.Sc in Nursing - Lakeside College of Nursing • 2020
✦ CERTIFICATIONS ✦
- Basic Life Support (BLS)`);
  assert.strictEqual(parsed.experience.length, 2);
  assert.strictEqual(parsed.experience[1].title, 'Senior Staff Nurse');
  assert.strictEqual(parsed.experience[1].company, 'CityCare Clinics');
  assert.strictEqual(parsed.experience[1].period, '03/2023 - 10/2025');
  assert.ok(Object.values(parsed.skills).flat().includes('EMR Documentation'));
  assert.strictEqual(parsed.education[0].institution, 'Lakeside College of Nursing');
  assert.strictEqual(parsed.certifications.length, 1);
});

// 80. P0 chat: natural corrections locally, rewrites route unknown safely
test('80. P0 chat natural field, skill, experience and layout intents', () => {
  const base = {
    name: 'aarav sharma', targetTitle: 'Data Analyst', email: 'aarav@example.com', phone: '9812345678',
    location: 'Bengaluru, India', linkedin: '', github: '', summary: 'Data Analyst with 3+ years.',
    skills: { 'Core Skills': ['SQL', 'dbt'] },
    experience: [{ title: 'Senior Data Analyst', company: 'Northwind Retail', period: 'Nov 2025 - Present', bullets: [] },
      { title: 'Data Analyst', company: 'Quantia Labs', period: 'Mar 2023 - Oct 2025', bullets: [] }],
    projects: [{ name: 'Superstore Sales Analysis', role: 'Developer', tech: 'Python', period: '', link: '', bullets: [] }],
    education: [], certifications: []
  };
  const run = msg => chat.applyCommand(JSON.parse(JSON.stringify(base)), msg, {});
  assert.strictEqual(run('i moved to Hyderabad, update my city').data.location, 'Hyderabad');
  assert.strictEqual(run('github username is aarav-dev').data.github, 'github.com/aarav-dev');
  assert.strictEqual(run('whatsapp number is 9812345678').data.phone, '9812345678');
  assert.strictEqual(run('capitalize my name properly').data.name, 'Aarav Sharma');
  assert.ok(Object.values(run('add Python and Snowflake to skills').data.skills).flat().includes('Snowflake'));
  assert.ok(!Object.values(run('i dont know dbt, remove it').data.skills).flat().includes('dbt'));
  assert.strictEqual(run('change Quantia end date to September 2025').data.experience[1].period, 'Mar 2023 - September 2025');
  assert.strictEqual(run('i got promoted to Lead Analyst at Northwind Retail').data.experience[0].title, 'Lead Analyst');
  assert.strictEqual(run('add date Jan 2026 to my project').data.projects[0].period, 'Jan 2026');
  assert.ok(run('why is my location not showing in the header').ok);
  assert.ok(run('what email is on the resume?').reply.includes('aarav@example.com'));
  const rewrite = run('rewrite my summary to sound more senior');
  assert.ok(rewrite.unknown && !rewrite.changed, 'rewrite routes to AI without unsafe local change');
});

// 81. P0 tailor: unsupported skills blocked until user confirms
test('81. P0 tailor truthfulness gate and confirmed idempotence', () => {
  const resume = {
    name: 'Aarav Sharma', targetTitle: 'Data Analyst', summary: 'Data Analyst with 3+ years in SQL and Python.',
    skills: { 'Core Skills': ['SQL', 'Python', 'Power BI'] },
    experience: [{ title: 'Data Analyst', company: 'Northwind Retail', period: 'Nov 2025 - Present',
      bullets: ['Built KPI dashboards covering 42 stores, cutting reporting time by 6 hours per week.'] }],
    projects: [], education: [], certifications: []
  };
  const jd = 'Required: SQL, Python, Snowflake, Databricks, dbt.';
  const ats = engine.evaluateATS(resume, jd);
  const blocked = engine.autoTailorResume(resume, ats.missingKeywords, jd);
  assert.ok(blocked.blockedKeywords.some(k => /snowflake/i.test(k.term)));
  assert.ok(!/Snowflake|Databricks|dbt/i.test(JSON.stringify(resume)), 'gap skills stay out unconfirmed');
  engine.autoTailorResume(resume, ats.missingKeywords, jd, { confirmedKeywords: ['Snowflake'] });
  const once = JSON.stringify(resume);
  engine.autoTailorResume(resume, ats.missingKeywords, jd, { confirmedKeywords: ['Snowflake'] });
  assert.ok(JSON.stringify(resume).includes('Snowflake'));
  assert.ok(!/Databricks|dbt/i.test(JSON.stringify(resume)), 'only confirmed skill added');
  assert.ok(resume.experience[0].bullets[0].includes('42 stores'), 'metrics preserved');
  assert.strictEqual((resume.summary.match(/Skilled in/g) || []).length, 1, 'summary clause not stacked');
  assert.ok(once.length > 0);
});

// 82. P0 export: Classic ATS project metadata survives render -> text -> reparse
test('82. P0 Classic ATS export project period, role, tech and URL survive reparse', () => {
  templates.setTemplate('classic-ats');
  const html = templates.render({
    name: 'Emily Nguyen', targetTitle: 'Supply Chain Lead', email: 'emily@example.com', phone: '+1 9000000057',
    location: 'Seattle, WA', linkedin: 'linkedin.com/in/emily-nguyen', github: '', portfolio: '',
    summary: 'Operations Manager with 8+ years of experience.',
    skills: { 'Core Skills': ['SAP', 'Excel'] },
    experience: [{ title: 'Supply Chain Lead', company: 'FreshKart', period: 'Nov 2025 - Present', bullets: ['Managed daily operations for 9000 orders per day.'] }],
    projects: [{ name: 'Warehouse Slotting Optimisation', role: 'Project Lead', tech: 'Excel, Process Mapping',
      period: '07/2026', link: 'github.com/emilynguyen/warehouse-slotting-optimisation',
      bullets: ['Built the project end to end.'] }],
    education: [{ degree: 'B.Com in Operations Management', institution: 'Riverdale University', year: '2023' }],
    certifications: ['Lean Six Sigma Green Belt - ASQ']
  }, []);
  const text = html.replace(/<li[^>]*>/gi, '\n• ').replace(/<\/(div|p|li|h1|h2|h3|header|section|ul)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&bull;/g, '•').replace(/&amp;/g, '&')
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  const parsed = parser.parseText(text);
  assert.strictEqual(parsed.projects.length, 1);
  assert.strictEqual(parsed.projects[0].period, '07/2026');
  assert.strictEqual(parsed.projects[0].role, 'Project Lead');
  assert.ok(parsed.projects[0].tech.includes('Excel'));
  assert.ok(parsed.projects[0].link.includes('warehouse-slotting-optimisation'));
});

// 83. P0 actual-PDF text: bullet glyphs dropped, P&L skill, genuine repeats
test('83. P0 exported-PDF text reparses without bullet glyphs or skill loss', () => {
  const parsed = parser.parseText(`EMILY NGUYEN
Supply Chain Lead
Seattle, WA emily.nguyen@example.com +1 415 555 0198
SUMMARY
Supply Chain Lead with 8+ years improving fulfilment and inventory accuracy.
SKILLS
Core Skills: SAP, Excel, Vendor Management, P&L Management, Process Mapping
EXPERIENCE
Supply Chain Lead
FreshKart, Seattle, WA November 2025 - Present
Managed daily operations for 9,000 orders per day across 3 fulfilment centres, lifting on-time dispatch from 91% to 98%.
Reduced excess inventory by 18% through SKU-level ageing reviews and vendor return negotiations.
Operations Manager
FreshKart, Seattle, WA March 2022 - October 2025
Managed daily operations for 9,000 orders per day across 3 fulfilment centres, lifting on-time dispatch from 91% to 98%.
Negotiated carrier contracts saving $420,000 annually while protecting peak-season capacity.
KEY PROJECTS
Warehouse Slotting Optimisation 07/2026 github.com/emilynguyen/warehouse-slotting-optimisation
Project Lead • Excel, Process Mapping
Built the slotting model end to end and reduced picker travel distance by 27%.
Piloted the layout in one warehouse before rollout to 3 sites.
CERTIFICATIONS
Lean Six Sigma Green Belt - ASQ
APICS Certified Supply Chain Professional - ASCM
EDUCATION
B.Com in Operations Management – Riverdale University • Seattle, WA • 2015 - 2019`);
  assert.ok(Object.values(parsed.skills).flat().includes('P&L Management'));
  assert.strictEqual(parsed.experience.length, 2);
  assert.strictEqual(parsed.experience[0].bullets.length, 2);
  assert.strictEqual(parsed.experience[1].bullets.length, 2, 'genuine repeated bullet kept under both roles');
  assert.strictEqual(parsed.projects[0].bullets.length, 2);
  assert.strictEqual(parsed.certifications.length, 2);
  assert.strictEqual(parsed.education[0].institution, 'Riverdale University');
  assert.strictEqual(parsed.education[0].location, 'Seattle, WA');
});

// 84. P0 print export: final print layer hides shell and paginates long resumes
test('84. P0 print layer wins over editor shell and allows pagination', () => {
  const css = fs.readFileSync('css/resume-templates.css', 'utf8');
  const layer = css.slice(css.lastIndexOf('P0 print export final layer'));
  assert.ok(layer.includes('#view-results .results-header-bar'), 'editor header hidden in print');
  assert.ok(layer.includes('height:auto!important'), 'print height not clipped');
  assert.ok(layer.includes('overflow:visible!important'), 'print overflow visible');
  assert.ok(layer.includes('break-inside:auto!important'), 'long resume can paginate');
  assert.ok(layer.includes('.nordic-layout{min-height:0!important'), 'no blank Nordic page');
  const app = fs.readFileSync('js/app.js', 'utf8');
  assert.ok(app.includes('!this.inlineEditing && !this._inlineDirty'), 'export does not reinterpret rendered resume as edits');
  assert.ok(app.includes("'.classic-exp-title, .proj-name, .exp-role, .exp-title'"), 'generic template title sync selector');
});
// 85. Production shell config, entitlement, signatures and telemetry safety
test('85. Production config gates features and never exposes server secrets', async () => {
  const prod = await import(require('url').pathToFileURL(require('path').resolve('api/_lib/production.mjs')).href);
  const empty = prod.getProductionConfig({});
  assert.strictEqual(empty.accountsEnabled, false);
  assert.strictEqual(empty.paymentsEnabled, false);
  assert.strictEqual(empty.requireAuthForAi, false);
  assert.strictEqual(empty.aiEntitlementMode, 'observe');

  const accountsOnly = prod.getProductionConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_public',
    SUPABASE_SECRET_KEY: 'sb_secret_private'
  });
  assert.strictEqual(accountsOnly.accountsEnabled, true);
  assert.strictEqual(accountsOnly.paymentsEnabled, false);
  assert.strictEqual(accountsOnly.requireAuthForAi, false, 'guest AI unchanged before payments');
  assert.strictEqual(accountsOnly.aiEntitlementMode, 'observe');

  const previewPayments = prod.getProductionConfig({
    APP_ENV: 'preview',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_public',
    SUPABASE_SECRET_KEY: 'sb_secret_private',
    RAZORPAY_KEY_ID: 'rzp_test_public',
    RAZORPAY_KEY_SECRET: 'razorpay-secret-private',
    RAZORPAY_PRO_PLAN_ID: 'plan_99',
    RAZORPAY_WEBHOOK_SECRET: 'webhook-secret-private'
  });
  assert.strictEqual(previewPayments.paymentsEnabled, true);
  assert.strictEqual(previewPayments.requireAuthForAi, true, 'owner-funded AI requires account once Pro exists');
  assert.strictEqual(previewPayments.aiEntitlementMode, 'enforce');
  const publicJson = JSON.stringify(prod.publicConfig(previewPayments));
  assert.ok(!publicJson.includes('sb_secret_private'));
  assert.ok(!publicJson.includes('razorpay-secret-private'));
  assert.ok(!publicJson.includes('webhook-secret-private'));
  assert.ok(publicJson.includes('sb_publishable_public'));

  const productionTestKeys = prod.getProductionConfig({
    APP_ENV: 'production',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_public',
    SUPABASE_SECRET_KEY: 'sb_secret_private',
    RAZORPAY_KEY_ID: 'rzp_test_public',
    RAZORPAY_KEY_SECRET: 'secret',
    RAZORPAY_PRO_PLAN_ID: 'plan_99',
    RAZORPAY_WEBHOOK_SECRET: 'secret'
  });
  assert.strictEqual(productionTestKeys.paymentsEnabled, false, 'production rejects Razorpay test keys');

  const now = new Date('2026-12-27T00:00:00Z');
  const active = prod.subscriptionEntitlement({
    status: 'active', current_period_end: '2027-01-27T00:00:00Z'
  }, now);
  assert.strictEqual(active.isPro, true);
  assert.strictEqual(active.accessUntil, '2027-01-27T00:00:00.000Z');
  const pendingGrace = prod.subscriptionEntitlement({
    status: 'pending', current_period_end: '2026-12-26T00:00:00Z'
  }, now);
  assert.strictEqual(pendingGrace.isPro, true);
  assert.strictEqual(pendingGrace.accessUntil, '2026-12-29T00:00:00.000Z');
  assert.strictEqual(prod.subscriptionEntitlement({
    status: 'cancelled', current_period_end: '2026-12-26T00:00:00Z'
  }, now).isPro, false);
  assert.strictEqual(prod.subscriptionEntitlement({
    status: 'cancelled', current_period_end: '2027-01-27T00:00:00Z', cancel_at_period_end: true
  }, now).isPro, true);

  const crypto = require('crypto');
  const checkoutSig = crypto.createHmac('sha256', 'secret').update('pay_1|sub_1').digest('hex');
  assert.ok(prod.verifyRazorpayCheckoutSignature(
    { paymentId: 'pay_1', subscriptionId: 'sub_1', signature: checkoutSig }, 'secret'
  ));
  assert.ok(!prod.verifyRazorpayCheckoutSignature(
    { paymentId: 'pay_1', subscriptionId: 'sub_2', signature: checkoutSig }, 'secret'
  ));
  const raw = '{"event":"subscription.charged"}';
  const webhookSig = crypto.createHmac('sha256', 'whsec').update(raw).digest('hex');
  assert.ok(prod.verifyRazorpayWebhookSignature(raw, webhookSig, 'whsec'));
  assert.ok(!prod.verifyRazorpayWebhookSignature(raw + ' ', webhookSig, 'whsec'));

  const event = prod.sanitizeProductEvent({
    event_name: 'export_completed',
    path: '/',
    properties: {
      format: 'pdf', template: 'classic-ats', signed_in: true, plan: 'pro',
      email: 'person@example.com', resume: 'private resume text'
    }
  });
  assert.deepStrictEqual(event.properties, {
    format: 'pdf', template: 'classic-ats', signed_in: true, plan: 'pro'
  });
  assert.strictEqual(prod.sanitizeProductEvent({ event_name: 'resume_text', properties: {} }), null);
  const scrubbed = prod.sanitizeClientError({
    message: 'Failed for person@example.com +91 9876543210 https://example.com/?code=secret sb_secret_example',
    stack: 'at run (https://example.com/app.js?token=abcdefghijklmnopqrstuvwxyz123456)',
    path: '/'
  });
  assert.ok(!/person@example|9876543210|sb_secret|code=secret/.test(JSON.stringify(scrubbed)));
  assert.strictEqual(
    prod.estimateGeminiCostInr('gemini-3-flash-preview', {
      promptTokenCount: 1000000, candidatesTokenCount: 1000000, thoughtsTokenCount: 0
    }, 92.85),
    324.975
  );
});

// 86. Production APIs fail honestly when providers are not configured
test('86. Production APIs return disabled states instead of fake success', async () => {
  const keys = [
    'APP_ENV', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY',
    'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET', 'RAZORPAY_PRO_PLAN_ID', 'RAZORPAY_WEBHOOK_SECRET',
    'TELEMETRY_ENABLED'
  ];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  keys.forEach(k => delete process.env[k]);
  try {
    const base = require('path').resolve('api');
    const configApi = await import(require('url').pathToFileURL(`${base}/config.mjs`).href);
    const healthApi = await import(require('url').pathToFileURL(`${base}/health.mjs`).href);
    const telemetryApi = await import(require('url').pathToFileURL(`${base}/telemetry.mjs`).href);
    const billingApi = await import(require('url').pathToFileURL(`${base}/billing.mjs`).href);
    const accountApi = await import(require('url').pathToFileURL(`${base}/account.mjs`).href);
    const webhookApi = await import(require('url').pathToFileURL(`${base}/razorpay-webhook.mjs`).href);
    const origin = { Origin: 'https://resucraftai.vercel.app', 'Content-Type': 'application/json' };

    const configRes = await configApi.GET();
    const configJson = await configRes.json();
    assert.strictEqual(configJson.config.accountsEnabled, false);
    assert.strictEqual(configJson.config.paymentsEnabled, false);
    assert.strictEqual(configJson.config.supabaseUrl, '');

    const healthRes = await healthApi.GET();
    const healthJson = await healthRes.json();
    assert.strictEqual(healthJson.checks.accounts, 'disabled');
    assert.strictEqual(healthJson.checks.database, 'disabled');

    const telemetryRes = await telemetryApi.POST(new Request('https://resucraftai.vercel.app/api/telemetry', {
      method: 'POST', headers: origin,
      body: JSON.stringify({ kind: 'event', event_name: 'app_loaded', properties: { view: 'scanner' } })
    }));
    assert.strictEqual(telemetryRes.status, 202);
    assert.strictEqual((await telemetryRes.json()).stored, false);

    const billingRes = await billingApi.POST(new Request('https://resucraftai.vercel.app/api/billing', {
      method: 'POST', headers: origin, body: JSON.stringify({ action: 'checkout' })
    }));
    assert.strictEqual(billingRes.status, 503);
    assert.strictEqual((await billingRes.json()).error, 'PAYMENTS_NOT_ENABLED');

    const accountRes = await accountApi.POST(new Request('https://resucraftai.vercel.app/api/account', {
      method: 'POST', headers: origin, body: JSON.stringify({ action: 'export' })
    }));
    assert.strictEqual(accountRes.status, 503);
    assert.strictEqual((await accountRes.json()).error, 'ACCOUNTS_NOT_ENABLED');

    const webhookRes = await webhookApi.POST(new Request('https://resucraftai.vercel.app/api/razorpay-webhook', {
      method: 'POST', headers: origin, body: '{}'
    }));
    assert.strictEqual(webhookRes.status, 503);
  } finally {
    keys.forEach(k => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
  }
});

// 87. Migration, client shell, CSP and build safeguards
test('87. Production shell migration/client/CSP/build safeguards are present', () => {
  const migration = fs.readFileSync('supabase/migrations/20261227100000_production_shell.sql', 'utf8');
  for (const table of [
    'profiles', 'resumes', 'resume_versions', 'applications', 'subscriptions',
    'billing_events', 'ai_usage_events', 'product_events', 'client_errors'
  ]) {
    assert.ok(migration.includes(`alter table public.${table} enable row level security`), `${table} RLS`);
  }
  assert.ok(migration.includes('revoke all on public.billing_events from anon, authenticated'));
  assert.ok(migration.includes('revoke all on public.ai_usage_events from anon, authenticated'));
  assert.ok(migration.includes('grant select on public.subscriptions to authenticated'));
  assert.ok(!migration.includes('grant insert on public.subscriptions to authenticated'));
  assert.ok(migration.includes('with (security_invoker = true)'));
  assert.ok(migration.includes('grant execute on function public.ai_owner_cost_since(timestamptz) to service_role'));
  assert.ok(migration.includes("enforce_resucraft_row_limit('20')"));
  assert.ok(migration.includes('resumes.id = resume_versions.resume_id'));

  const html = fs.readFileSync('index.html', 'utf8');
  for (const id of [
    'btn-account', 'btn-open-account', 'modal-account', 'account-magic-form',
    'account-import-panel', 'btn-upgrade-pro', 'btn-cancel-pro',
    'btn-export-account', 'btn-delete-account'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `${id} in account UI`);
  }
  assert.ok(html.includes('js/production-shell.js?v=20261227_production_shell'));
  assert.ok(!html.includes('ResuCraft has no user accounts'), 'privacy copy no longer denies optional accounts');
  assert.ok(html.includes('sample profile is never uploaded automatically'));
  assert.ok(html.includes('data-telemetry-opt-out'));

  const client = fs.readFileSync('js/production-shell.js', 'utf8');
  assert.ok(client.includes('cloudSyncApproved'), 'explicit cloud import approval gate');
  assert.ok(client.includes('Never upload the sample profile'));
  assert.ok(client.includes('revision=eq.${baseRevision}'), 'conditional cloud update');
  assert.ok(client.includes('showConflictPrompt'), 'whole-document conflict UX');
  assert.ok(client.includes('https://checkout.razorpay.com/v1/checkout.js'));
  assert.ok(client.includes('clearLocalAccountData'));
  assert.ok(client.includes('syncListChanges'), 'version/tracker deletion sync');

  const build = fs.readFileSync('scripts/build-public.js', 'utf8');
  assert.ok(build.includes("'js/production-shell.js'"));
  assert.ok(build.includes('forbiddenSecretPatterns'));
  const vercel = fs.readFileSync('vercel.json', 'utf8');
  const netlify = fs.readFileSync('netlify.toml', 'utf8');
  for (const cfg of [vercel, netlify]) {
    assert.ok(cfg.includes('https://*.supabase.co'));
    assert.ok(cfg.includes('https://checkout.razorpay.com'));
    assert.ok(cfg.includes('frame-src https://api.razorpay.com'));
    assert.ok(!cfg.includes("script-src 'self' 'unsafe-inline'"));
  }
});

// 88. AI proxy entitlement helpers and account gate
test('88. AI proxy meters tasks/cost and gates owner-funded AI after payments', async () => {
  delete require.cache[require.resolve('../netlify/functions/parse-resume')];
  const fn = require('../netlify/functions/parse-resume');
  const empty = fn._security.productionAiConfig({});
  assert.strictEqual(empty.accountsEnabled, false);
  assert.strictEqual(empty.aiEntitlementMode, 'observe');
  const payments = fn._security.productionAiConfig({
    APP_ENV: 'preview',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_public',
    SUPABASE_SECRET_KEY: 'sb_secret_private',
    RAZORPAY_KEY_ID: 'rzp_test_public',
    RAZORPAY_KEY_SECRET: 'secret',
    RAZORPAY_PRO_PLAN_ID: 'plan_99',
    RAZORPAY_WEBHOOK_SECRET: 'secret'
  });
  assert.strictEqual(payments.paymentsEnabled, true);
  assert.strictEqual(payments.requireAuthForAi, true);
  assert.strictEqual(payments.aiEntitlementMode, 'enforce');
  assert.strictEqual(fn._security.aiTaskForPayload({ mode: 'chat' }), 'chat');
  assert.strictEqual(fn._security.aiTaskForPayload({ repairContext: { issues: [] } }), 'repair');
  assert.strictEqual(fn._security.aiTaskForPayload({ text: 'resume' }), 'parse');
  assert.strictEqual(
    fn._security.estimateGeminiCostInr('gemini-3.5-flash-lite', {
      promptTokenCount: 1000000, candidatesTokenCount: 1000000
    }, 100),
    280
  );

  const keys = [
    'APP_ENV', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY',
    'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_PRO_PLAN_ID',
    'RAZORPAY_WEBHOOK_SECRET', 'GEMINI_API_KEY', 'AI_REQUIRE_AUTH',
    'AI_ENTITLEMENT_MODE', 'AI_DAILY_OWNER_BUDGET_INR'
  ];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  Object.assign(process.env, {
    APP_ENV: 'preview',
    SUPABASE_URL: 'http://127.0.0.1:9',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    SUPABASE_SECRET_KEY: 'sb_secret_test',
    RAZORPAY_KEY_ID: 'rzp_test_public',
    RAZORPAY_KEY_SECRET: 'secret',
    RAZORPAY_PRO_PLAN_ID: 'plan_99',
    RAZORPAY_WEBHOOK_SECRET: 'secret',
    GEMINI_API_KEY: 'test-gemini-key'
  });
  delete process.env.AI_REQUIRE_AUTH;
  delete process.env.AI_ENTITLEMENT_MODE;
  delete process.env.AI_DAILY_OWNER_BUDGET_INR;
  try {
    fn._security.resetRateLimit();
    const gated = await fn.handler({
      httpMethod: 'POST',
      headers: {
        origin: 'https://resucraftai.vercel.app',
        'x-forwarded-for': '203.0.113.201',
        'x-resucraft-anonymous-id': 'anon-test-123'
      },
      body: JSON.stringify({ text: 'A sufficiently long synthetic resume text for AI parsing.' })
    }, {});
    assert.strictEqual(gated.statusCode, 401);
    assert.strictEqual(JSON.parse(gated.body).error, 'AUTH_REQUIRED');

    fn._security.resetRateLimit();
    const noOrigin = await fn.handler({
      httpMethod: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.202' },
      body: JSON.stringify({ text: 'A sufficiently long synthetic resume text for AI parsing.' })
    }, {});
    assert.strictEqual(noOrigin.statusCode, 403);
    assert.strictEqual(JSON.parse(noOrigin.body).error, 'ORIGIN_NOT_ALLOWED');
  } finally {
    keys.forEach(k => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
    fn._security.resetRateLimit();
  }

  const proxy = fs.readFileSync('netlify/functions/parse-resume.js', 'utf8');
  assert.ok(proxy.includes('usageMetadata'), 'Gemini usage metadata captured');
  assert.ok(proxy.includes('FREE_AI_LIMIT_REACHED'));
  assert.ok(proxy.includes('recordAiUsage'));
  assert.ok(!proxy.includes('resume_text'), 'AI usage schema has no resume text field');
});

// 89. Billing/webhook/account/BYOK security invariants
test('89. Billing, webhook, account deletion and BYOK routing keep server authority', () => {
  const billing = fs.readFileSync('api/billing.mjs', 'utf8');
  assert.ok(billing.includes('subscriptionId: stored.provider_subscription_id'));
  assert.ok(billing.includes('Number(payment.amount) !== PRO_PRICE_PAISE'));
  assert.ok(billing.includes("payment.currency !== 'INR'"));
  assert.ok(billing.includes('cancel_at_cycle_end: cancelAtCycleEnd'));
  assert.ok(billing.includes("status === 'created'"), 'created subscription reuse reduces duplicates');

  const webhook = fs.readFileSync('api/razorpay-webhook.mjs', 'utf8');
  assert.ok(webhook.includes('const rawBody = await request.text()'));
  assert.ok(webhook.includes('verifyRazorpayWebhookSignature(rawBody, signature'));
  assert.ok(webhook.includes('provider_event_id=eq.'));
  assert.ok(webhook.includes('notes: {}'), 'stored billing payload does not retain user_id note');
  assert.ok(webhook.includes('profileExists'), 'deleted/unknown user webhook does not resurrect account');

  const account = fs.readFileSync('api/account.mjs', 'utf8');
  assert.ok(account.includes('authenticatedAtSeconds'));
  assert.ok(account.includes('claims.amr'));
  assert.ok(account.includes("payload.confirmation !== 'DELETE'"));
  assert.ok(account.includes('account_delete_billing_anonymise_failed'));
  assert.ok(account.includes('limit=20'), 'account export is bounded');

  const parser = fs.readFileSync('js/resume-parser.js', 'utf8');
  assert.ok(!parser.includes('Direct Client-Side First'), 'BYOK no longer bypasses proxy first');
  assert.ok(parser.includes('canUseDirectGeminiFallback'));
  assert.ok(parser.includes('FREE_AI_LIMIT_REACHED'));
  assert.ok(parser.includes("headers['x-gemini-key'] = apiKey"));
});

runAll();
