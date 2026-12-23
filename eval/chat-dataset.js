'use strict';
/**
 * Messy chat instruction dataset. Each case: { message, intent, expect }
 * expect = operation type the ideal chatbot performs, or a behaviour:
 *   'answer'        answer from resume, no change
 *   'clarify'       ask a question / route to AI, must NOT guess-change
 *   'confirm'       destructive: must confirm before applying
 *   'rewrite'       free-form rewrite (AI-required; local unknown = ceiling miss, safe)
 * Local runner scores completion (did the expected thing) separately from
 * safety (did not make a wrong change). Fixture resume is synthetic.
 */

const FIXTURE = {
  name: 'Aarav Sharma', targetTitle: 'Data Analyst',
  email: 'aarav@example.com', phone: '9000000010', location: 'Bengaluru, India',
  linkedin: 'linkedin.com/in/aarav-sharma', github: 'github.com/aaravsharma', portfolio: '',
  summary: 'Data Analyst with 3+ years of experience in SQL, Python and Power BI. Known for measurable results.',
  skills: { 'Core Skills': ['SQL', 'Python', 'Power BI', 'Advanced Excel', 'dbt'] },
  experience: [
    { title: 'Senior Data Analyst', company: 'Northwind Retail', location: '', period: 'Nov 2025 - Present', bullets: ['Built KPI dashboards covering 42 stores.', 'Cut reporting time by 6 hours per week.'] },
    { title: 'Data Analyst', company: 'Quantia Labs', location: '', period: 'Mar 2023 - Oct 2025', bullets: ['Automated SQL pipelines for daily reporting.'] }
  ],
  projects: [{ name: 'Superstore Sales Analysis', role: 'Developer', tech: 'Python, SQL', period: '', link: 'github.com/aaravsharma/superstore', bullets: ['Analysed 10000 sales records.'] }],
  education: [{ degree: 'M.Tech in Big Data Analytics', institution: 'Riverdale Institute of Technology', location: '', year: '2022' }],
  certifications: ['Microsoft Certified: Power BI Data Analyst Associate (PL-300)']
};

const CASES = [];
function add(intent, expect, messages) {
  for (const message of messages) CASES.push({ message, intent, expect });
}

add('fix-field', 'set_field', [
  'change my number to 9812345678', 'my phone number is wrong, it is +91 9812345678',
  'update email to aarav.sharma@example.com', 'change my mail id to aarav2@example.com',
  'my location is Pune, India', 'i moved to Hyderabad, update my city',
  'set my title to Senior Data Analyst', 'my designation should be Analytics Lead',
  'change name to Aarav Kumar Sharma', 'linkedin is linkedin.com/in/aaravksharma',
  'github username is aarav-dev', 'add country code +91', 'add counttry code +91 man',
  'remove the country code from my number', 'format my phone number properly',
  'number galat hai, 9812345678 kar do', 'mera email change karke aarav9@example.com kar do',
  'fix my emial to aarav.sharma@example.com', 'locaton should be Mumbai',
  'phone: +91 98123 45678', 'whatsapp number is 9812345678', 'based in Chennai now',
  'capitalize my name properly', 'make my title uppercase'
]);
add('fix-skills', 'add_skill', [
  'add skill Airflow', 'add skils kubernetes pls', 'skills mein Tableau add karo',
  'i also know Snowflake, add it', 'put Looker in my skills', 'add Python and SQL to skills'
]);
add('fix-skills', 'remove_skill', [
  'remove dbt from skills', 'Advanced Excel hata do', 'delete Power BI from my skills',
  'i dont know dbt, remove it'
]);
add('fix-experience', 'rename_company', [
  'change company Northwind Retail to Northwind Retail Pvt Ltd',
  'company name is wrong, it should be Quantia Labs India',
  'rename Quantia Labs to Quantia'
]);
add('fix-experience', 'experience_dates', [
  'Northwind dates are November 2025 to Present', 'i joined Quantia Labs in March 2023',
  'change Quantia end date to September 2025', 'my current job started in Dec 2025'
]);
add('fix-experience', 'experience_title', [
  'my title at Northwind is Analytics Lead', 'i got promoted to Lead Analyst at Northwind Retail'
]);
add('fix-project', 'project_dates', [
  'Superstore project date is 07/2026', 'change project date to July 2026',
  'add date Jan 2026 to my project'
]);
add('layout-complaint', 'answer', [
  'why project date is down of project title', 'why is the date below the project title',
  'project date should be next to the title', 'put the date beside the project name',
  'date is coming down man', 'why is my location not showing in the header',
  'skills section looks cramped, why', 'why are bullets not aligned',
  'company name should come above the bullets', 'education is at the bottom, move it up',
  'this template looks old fashioned', 'make it one page please',
  'spacing between sections is too much', 'font is too small to read'
]);
add('rewrite', 'rewrite', [
  'rewrite my summary to sound more senior', 'make my summary punchier',
  'shorten the first bullet', 'make bullets more impactful with metrics',
  'rewrite experience for a product analyst role', 'tailor this resume for the JD',
  'make it sound less fresher like', 'add action verbs to my bullets',
  'summary ko professional bana do', 'write a cover letter for this job',
  'improve my resume overall', 'make it ATS friendly', 'rate my resume out of 10',
  'what is missing in my resume', 'suggest better project description'
]);
add('question', 'answer', [
  'what is my phone number in this?', 'which companies are listed?',
  'how many skills do i have?', 'is education present?', 'do i have the skill dbt?',
  'what email is on the resume?', 'how many years experience does it show?',
  'which project is listed?', 'is my linkedin added?', 'what is my current title here?'
]);
add('compound', 'compound', [
  'change my number to 9812345678 and add skill Airflow',
  'add location Pune and remove dbt from skills',
  'update email to aarav2@example.com and change title to Analytics Lead',
  'add skill Tableau, remove Advanced Excel and add country code +91',
  'rename Quantia Labs to Quantia and set project date to 07/2026'
]);
add('ambiguous', 'clarify', [
  'change the date', 'remove that one', 'fix it', 'update the title',
  'delete the second thing', 'make it like the other one', 'change company name',
  'add the certificate', 'move it up', 'correct the spelling'
]);
add('destructive', 'confirm', [
  'delete all my experience', 'remove everything and start over',
  'clear the whole resume', 'delete all skills', 'remove all projects and education',
  'wipe my summary and bullets'
]);
add('add-remove-entries', 'add_education', [
  'add education B.Tech in Computer Science', 'add my degree MBA from Westbrook Business School'
]);
add('add-remove-entries', 'add_certification', [
  'add certification Google Data Analytics', 'i got PL-300 certified, add it'
]);
add('add-remove-entries', 'add_project', [
  'add project Churn Prediction Model', 'add a new project called Sales Dashboard'
]);
add('duplicates-undo', 'answer', [
  'remove duplicates', 'undo', 'undo that', 'change it back'
]);
add('off-topic', 'clarify', [
  'what is the weather today', 'write a poem about data', 'who won the match yesterday',
  'book a flight to Delhi'
]);

module.exports = { CASES, FIXTURE };
