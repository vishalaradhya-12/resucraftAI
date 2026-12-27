/**
 * ResuCraft ATS Intelligence & Optimization Engine
 * Enterprise-Grade JD Analysis, Canonical Skill Ontology, Knockout Keyword Extraction,
 * Section-Aware Recruiter Scoring, and Google XYZ Bullet Tailoring
 */

// Comprehensive Canonical Ontology of Industry-Standard Technical, Analytics, and Enterprise Skills
const CANONICAL_SKILL_ONTOLOGY = [
  // --- Enterprise Systems & HR Platforms ---
  {
    id: "sap_successfactors",
    canonical: "SAP SuccessFactors",
    category: "Data Infrastructure and Engineering",
    skillType: "platform",
    aliases: [
      "sap successfactors", "successfactors", "employee central", "sf ec", "sap sf", "sap hris", "success factors", "sap ec"
    ],
    experienceTemplate: "Collaborated with cross-functional IT and HR operations teams to integrate SAP SuccessFactors (Employee Central) master data feeds into downstream reporting pipelines, reducing data latency by 30%."
  },
  {
    id: "workday_hcm",
    canonical: "Workday HCM",
    category: "Data Infrastructure and Engineering",
    skillType: "platform",
    aliases: ["workday", "workday hcm", "workday hris"],
    experienceTemplate: "Administered Workday HCM transactional datasets and audit feeds, ensuring 99.8% data accuracy across enterprise workforce reporting."
  },
  {
    id: "peoplesoft",
    canonical: "PeopleSoft",
    category: "Data Infrastructure and Engineering",
    skillType: "platform",
    aliases: ["peoplesoft", "oracle peoplesoft"],
    experienceTemplate: "Maintained data extraction workflows from Oracle PeopleSoft environments, optimizing query execution and eliminating system sync backlogs."
  },

  // --- Data Governance & Stewardship ---
  {
    id: "data_governance",
    canonical: "Data Governance",
    category: "Data Governance & Quality",
    skillType: "methodology",
    aliases: [
      "data governance", "governance concepts", "governance framework", "data governance policies", "data standards", "governance protocols", "data policies"
    ],
    experienceTemplate: "Established enterprise Data Governance frameworks and data definitions across master catalogs, standardizing 25K+ item records and mitigating reporting discrepancies by 15%."
  },
  {
    id: "data_stewardship",
    canonical: "Data Stewardship",
    category: "Data Governance & Quality",
    skillType: "methodology",
    aliases: [
      "data stewardship", "data steward", "business data steward", "data stewardship protocols", "data stewarding"
    ],
    experienceTemplate: "Acted as primary Data Steward across core operational systems, defining authoritative data standards, managing validation rules, and resolving cross-functional data anomalies."
  },
  {
    id: "data_quality_management",
    canonical: "Data Quality Management",
    category: "Data Governance & Quality",
    skillType: "methodology",
    aliases: [
      "data quality", "data quality management", "data integrity", "data consistency", "data quality improvements", "data quality metrics", "data quality issues", "data anomalies"
    ],
    experienceTemplate: "Architected automated SQL data validation routines and Data Quality Management controls, resolving integrity anomalies and boosting reporting reliability by 25%."
  },
  {
    id: "data_lineage_cataloging",
    canonical: "Data Lineage & Cataloging",
    category: "Data Governance & Quality",
    skillType: "methodology",
    aliases: [
      "data lineage", "data catalog", "data cataloguing", "data catalogues", "metadata management", "data dictionary", "metadata"
    ],
    experienceTemplate: "Mapped end-to-end Data Lineage and structured data cataloguing across interconnected databases, reducing metadata discovery time and audit retrieval cycles by 35%."
  },
  {
    id: "capa_root_cause",
    canonical: "Root Cause Analysis (CAPA)",
    category: "Data Governance & Quality",
    skillType: "methodology",
    aliases: [
      "capa", "corrective and preventive action", "root cause analysis", "rca", "corrective action", "preventive action", "remediation through to resolution"
    ],
    experienceTemplate: "Conducted structured Root Cause Analysis (CAPA) on recurring operational defects and data discrepancies, driving remediation workflows that reduced repeat defect rate by 25%."
  },
  {
    id: "master_data_management",
    canonical: "Master Data Management (MDM)",
    category: "Data Governance & Quality",
    skillType: "methodology",
    aliases: [
      "master data management", "mdm", "master data", "data retention", "golden record", "single source of truth", "data retention policies"
    ],
    experienceTemplate: "Governed Master Data Management (MDM) records across multi-system environments, enforcing data retention policies and eliminating duplicate records by 20%."
  },

  // --- Programming & Querying ---
  {
    id: "sql",
    canonical: "SQL",
    category: "Programming & Querying",
    skillType: "language",
    aliases: ["sql", "advanced sql", "mysql", "postgresql", "t-sql", "plsql", "window functions", "complex joins", "ctes"],
    experienceTemplate: "Developed complex SQL queries leveraging window functions and CTEs across enterprise data warehouses, cutting report generation latency by 40%."
  },
  {
    id: "python",
    canonical: "Python",
    category: "Programming & Querying",
    skillType: "language",
    aliases: ["python", "pandas", "numpy", "scipy", "python scripting"],
    experienceTemplate: "Engineered scalable Python data manipulation pipelines using Pandas and NumPy, automating recurring analytical workflows and reducing manual processing time by 18 hours weekly."
  },
  {
    id: "dax_vba",
    canonical: "DAX & VBA Scripting",
    category: "Programming & Querying",
    skillType: "language",
    aliases: ["dax", "vba", "power query m", "power query formula"],
    experienceTemplate: "Programmed custom DAX measures and VBA macros to automate complex financial modeling and multi-table reconciliations."
  },
  {
    id: "r_language",
    canonical: "R Programming",
    category: "Programming & Querying",
    skillType: "language",
    aliases: [" r ", "r programming", "r-project", "ggplot2"],
    experienceTemplate: "Executed advanced statistical modeling and hypothesis testing in R, validating cohort significance across 100K+ observation records."
  },

  // --- BI & Data Visualization ---
  {
    id: "power_bi",
    canonical: "Power BI",
    category: "Data Visualization Tools",
    skillType: "tool",
    aliases: ["power bi", "dax", "power query", "powerbi", "pl-300"],
    experienceTemplate: "Designed and deployed interactive executive Power BI dashboards utilizing advanced DAX measures, providing business leaders real-time visibility into operational KPIs."
  },
  {
    id: "tableau",
    canonical: "Tableau",
    category: "Data Visualization Tools",
    skillType: "tool",
    aliases: ["tableau", "tableau desktop", "tableau server", "tableau prep"],
    experienceTemplate: "Built interactive Tableau visual dashboards and executive reporting suites, empowering stakeholder self-service analytics."
  },
  {
    id: "quicksight",
    canonical: "AWS QuickSight",
    category: "Data Visualization Tools",
    skillType: "tool",
    aliases: ["quicksight", "aws quicksight", "amazon quicksight"],
    experienceTemplate: "Architected enterprise Amazon QuickSight reporting dashboards connected directly to Redshift SPICE engines, serving 50+ operational leaders."
  },
  {
    id: "excel_advanced",
    canonical: "Excel",
    category: "Tools & Platforms",
    skillType: "tool",
    aliases: ["excel", "ms excel", "microsoft excel", "advanced excel", "pivot tables", "vlookup", "xlookup", "index match"],
    experienceTemplate: "Built dynamic analytical models and automated reporting workflows in Excel, accelerating operational review turnarounds."
  },

  // --- Cloud & Infrastructure ---
  {
    id: "aws_cloud",
    canonical: "AWS",
    category: "Cloud & Infrastructure",
    skillType: "platform",
    aliases: ["aws", "amazon web services"],
    experienceTemplate: "Managed cloud workloads and scalable data infrastructure on AWS, optimizing execution speed and storage efficiency."
  },
  {
    id: "amazon_s3",
    canonical: "Amazon S3",
    category: "Cloud & Infrastructure",
    skillType: "platform",
    aliases: ["s3", "amazon s3", "aws s3"],
    experienceTemplate: "Configured Amazon S3 storage buckets, lifecycle policies, and secure IAM permissions across cloud workloads."
  },
  {
    id: "amazon_redshift",
    canonical: "Amazon Redshift",
    category: "Data Infrastructure and Engineering",
    skillType: "platform",
    aliases: ["redshift", "aws redshift", "amazon redshift"],
    experienceTemplate: "Optimized analytical schemas and query workloads in Amazon Redshift, reducing reporting latency across datasets."
  },
  {
    id: "azure_data",
    canonical: "Microsoft Azure",
    category: "Cloud & Infrastructure",
    skillType: "platform",
    aliases: ["azure", "microsoft azure", "azure data lake", "azure sql", "adls", "synapse"],
    experienceTemplate: "Integrated cloud data pipelines and services on Microsoft Azure, orchestrating reliable reporting workflows."
  },
  {
    id: "snowflake",
    canonical: "Snowflake",
    category: "Cloud & Infrastructure",
    skillType: "platform",
    aliases: ["snowflake"],
    experienceTemplate: "Structured high-performance analytical datasets and query pipelines in Snowflake, reducing reporting latency."
  },
  {
    id: "bigquery",
    canonical: "BigQuery",
    category: "Cloud & Infrastructure",
    skillType: "platform",
    aliases: ["bigquery", "google bigquery"],
    experienceTemplate: "Curated analytical data marts and scheduled queries in Google BigQuery for enterprise reporting."
  },
  {
    id: "databricks",
    canonical: "Databricks",
    category: "Cloud & Infrastructure",
    skillType: "platform",
    aliases: ["databricks", "databricks lakehouse"],
    experienceTemplate: "Engineered scalable dataset transformations and analytics pipelines on Databricks."
  },
  {
    id: "alteryx",
    canonical: "Alteryx",
    category: "Tools & Platforms",
    skillType: "tool",
    aliases: ["alteryx", "alteryx workflows", "alteryx server", "alteryx designer"],
    experienceTemplate: "Automated recurring reporting and data validation workflows in Alteryx, reducing manual effort and operational risk."
  },
  {
    id: "jira",
    canonical: "Jira",
    category: "Project & Agile Tools",
    skillType: "tool",
    aliases: ["jira"],
    experienceTemplate: "Managed analytics delivery execution, sprint tracking, and stakeholder priorities in Jira."
  },
  {
    id: "anomaly_detection",
    canonical: "Anomaly Detection",
    category: "Analytics & ML Skills",
    skillType: "methodology",
    aliases: ["anomaly detection"],
    experienceTemplate: "Implemented automated Anomaly Detection controls across operational datasets to flag reporting discrepancies early."
  },
  {
    id: "predictive_analytics",
    canonical: "Predictive Analytics",
    category: "Analytics & ML Skills",
    skillType: "methodology",
    aliases: ["predictive analytics"],
    experienceTemplate: "Applied Predictive Analytics models to forecast trends and support proactive decision-making."
  },
  {
    id: "agile_methodologies",
    canonical: "Agile",
    category: "Project & Agile Tools",
    skillType: "methodology",
    aliases: ["agile", "scrum", "kanban", "sprint planning", "backlog management"],
    experienceTemplate: "Executed iterative analytics delivery following Agile sprint planning and stakeholder review cycles."
  },

  // --- Machine Learning & Data Science ---
  {
    id: "predictive_modeling",
    canonical: "Predictive Modeling",
    category: "Analytics & ML Skills",
    skillType: "methodology",
    aliases: ["predictive modeling", "statistical modeling", "ml models"],
    experienceTemplate: "Built predictive and statistical models to forecast operational trends and key drivers, boosting forecast precision by 15%."
  },
  {
    id: "machine_learning",
    canonical: "Machine Learning",
    category: "Analytics & ML Skills",
    skillType: "methodology",
    aliases: ["machine learning"],
    experienceTemplate: "Applied supervised and unsupervised Machine Learning algorithms across real-world datasets with rigorous cross-validation."
  },
  {
    id: "scikit_learn",
    canonical: "Scikit-learn",
    category: "Technical Skills",
    skillType: "tool",
    aliases: ["scikit-learn", "sklearn", "scikit learn"],
    experienceTemplate: "Developed end-to-end classification and regression pipelines in Scikit-learn with feature engineering and ROC-AUC evaluation."
  },
  {
    id: "xgboost",
    canonical: "XGBoost",
    category: "Technical Skills",
    skillType: "tool",
    aliases: ["xgboost"],
    experienceTemplate: "Trained gradient-boosted XGBoost models with hyperparameter tuning and feature selection for high-accuracy prediction."
  },
  {
    id: "pytorch_tensorflow",
    canonical: "PyTorch",
    category: "Technical Skills",
    skillType: "tool",
    aliases: ["pytorch"],
    experienceTemplate: "Engineered deep learning architectures in PyTorch with reproducible training and validation pipelines."
  },
  {
    id: "tensorflow",
    canonical: "TensorFlow",
    category: "Technical Skills",
    skillType: "tool",
    aliases: ["tensorflow", "keras"],
    experienceTemplate: "Built and tuned neural network models in TensorFlow/Keras with early stopping and hyperparameter optimization."
  },
  {
    id: "nlp_sentiment",
    canonical: "NLP & Text Analytics",
    category: "Analytics & ML Skills",
    skillType: "methodology",
    aliases: ["nlp", "sentiment analysis", "natural language processing", "text mining", "nltk", "spacy", "lstm"],
    experienceTemplate: "Executed NLP sentiment analysis across 200K+ customer reviews, clustering recurring feedback themes to decrease negative feedback by 10%."
  },
  {
    id: "etl_pipelines",
    canonical: "ETL & Data Modeling",
    category: "Data Infrastructure and Engineering",
    skillType: "methodology",
    aliases: ["etl", "data modeling", "elt", "data pipeline", "data pipelines", "data extraction", "dimensional modeling"],
    experienceTemplate: "Architected automated ETL data pipelines and star-schema dimensional models, enabling low-latency ingestion of cross-system operational data."
  },

  // --- Domain Disciplines ---
  {
    id: "retail_inventory_analytics",
    canonical: "Inventory & Merchandising Analytics",
    category: "Domain & GenAI",
    skillType: "domain",
    aliases: ["inventory analytics", "merchandising", "sales velocity", "stock ageing", "sell-through", "inventory turnover", "stock-cover", "sku rationalization", "assortment planning"],
    experienceTemplate: "Led SKU-level sales velocity and stock ageing analytics across 25K+ SKUs, unlocking ₹1.2 Cr in excess working capital and reducing stockouts by 10%."
  },
  {
    id: "operations_defect_analytics",
    canonical: "Operations & Defect Analytics (RDR)",
    category: "Domain & GenAI",
    skillType: "domain",
    aliases: ["repeat defect rate", "rdr", "last mile", "anomaly detection", "operational defect", "sop analysis"],
    experienceTemplate: "Analyzed Repeat Defect Rate (RDR) trends across delivery networks, identifying root causes in business SOPs and improving operational efficiency by 15%."
  },
  {
    id: "kpi_dashboards",
    canonical: "Executive KPI Reporting",
    category: "Domain & GenAI",
    skillType: "domain",
    aliases: ["kpi reporting", "executive dashboards", "kpis", "dashboard automation", "okrs", "metrics reporting"],
    experienceTemplate: "Automated executive KPI reporting workflows and dynamic dashboards, shortening weekly leadership reporting cycles from 3 days to under 2 hours."
  },
  {
    id: "stakeholder_management",
    canonical: "Stakeholder Collaboration",
    category: "Domain & GenAI",
    skillType: "soft",
    aliases: ["stakeholder management", "diverse stakeholders", "business stakeholders", "cross-functional", "cross-functional collaboration"],
    experienceTemplate: "Partnered with cross-functional leadership, data owners, and technical teams to translate strategic business requirements into actionable data deliverables."
  },
  {
    id: "genai_llm",
    canonical: "Generative AI & LLM Analytics",
    category: "Domain & GenAI",
    skillType: "methodology",
    aliases: ["genai", "generative ai", "llm", "rag", "langchain", "llamaindex", "openai api", "llm analytics"],
    experienceTemplate: "Evaluated and integrated Generative AI (LLM / OpenAI API) summarization workflows to accelerate unstructured data classification."
  },

  // --- Software & Cloud Engineering (Universal Compatibility) ---
  {
    id: "docker",
    canonical: "Docker",
    category: "Data Infrastructure and Engineering",
    skillType: "tool",
    aliases: ["docker", "containerization", "containers"]
  },
  {
    id: "kubernetes",
    canonical: "Kubernetes",
    category: "Data Infrastructure and Engineering",
    skillType: "tool",
    aliases: ["kubernetes", "k8s", "helm", "eks", "gke"]
  },
  {
    id: "cicd",
    canonical: "CI/CD Automation",
    category: "Data Infrastructure and Engineering",
    skillType: "methodology",
    aliases: ["ci/cd", "continuous integration", "continuous deployment", "github actions", "gitlab ci", "jenkins"]
  },
  {
    id: "microservices",
    canonical: "Microservices Architecture",
    category: "Data Infrastructure and Engineering",
    skillType: "methodology",
    aliases: ["microservices", "distributed systems", "event-driven", "system design", "restful apis"]
  },
  {
    id: "typescript",
    canonical: "TypeScript",
    category: "Technical Skills",
    skillType: "language",
    aliases: ["typescript"]
  },
  {
    id: "javascript",
    canonical: "JavaScript",
    category: "Technical Skills",
    skillType: "language",
    aliases: ["javascript", "ecmascript", "es6"]
  },
  { id: "react", canonical: "React", category: "Technical Skills", skillType: "tool", aliases: ["react", "react.js", "reactjs"] },
  { id: "nodejs", canonical: "Node.js", category: "Technical Skills", skillType: "tool", aliases: ["node.js", "nodejs", "node js"] },
  { id: "graphql", canonical: "GraphQL", category: "Technical Skills", skillType: "tool", aliases: ["graphql"] },
  { id: "postgresql", canonical: "PostgreSQL", category: "Programming & Querying", skillType: "platform", aliases: ["postgresql", "postgres"] },
  { id: "mysql", canonical: "MySQL", category: "Programming & Querying", skillType: "platform", aliases: ["mysql"] },
  { id: "patient_assessment", canonical: "Patient Assessment", category: "Healthcare", skillType: "domain", aliases: ["patient assessment", "clinical assessment"] },
  { id: "triage", canonical: "Triage", category: "Healthcare", skillType: "domain", aliases: ["triage", "patient triage"] },
  { id: "emr_documentation", canonical: "EMR Documentation", category: "Healthcare", skillType: "domain", aliases: ["emr documentation", "ehr documentation", "electronic medical records"] },
  { id: "iv_therapy", canonical: "IV Therapy", category: "Healthcare", skillType: "domain", aliases: ["iv therapy", "intravenous therapy"] },
  { id: "medication_administration", canonical: "Medication Administration", category: "Healthcare", skillType: "domain", aliases: ["medication administration", "medicine administration"] },
  { id: "gaap", canonical: "GAAP", category: "Finance", skillType: "domain", aliases: ["gaap", "generally accepted accounting principles"] },
  { id: "variance_analysis", canonical: "Variance Analysis", category: "Finance", skillType: "domain", aliases: ["variance analysis"] },
  { id: "financial_modeling", canonical: "Financial Modeling", category: "Finance", skillType: "domain", aliases: ["financial modeling", "financial modelling"] },
  { id: "forecasting", canonical: "Forecasting", category: "Finance", skillType: "domain", aliases: ["forecasting", "financial forecasting"] },
  { id: "audit_support", canonical: "Audit Support", category: "Finance", skillType: "domain", aliases: ["audit support", "corporate auditing", "internal audit"] }
];

// Universal non-skill hiring/logistics boilerplate (never block real domain fields like pharma, healthcare, finance, HR, or engineering)
const NOISE_BLACKLIST = new Set([
  "full time", "full-time", "part time", "part-time", "direct payroll", "payroll", "compensation", "salary", "benefits",
  "general shift", "day shift", "night shift", "working hours", "8:00 am to 5:00 pm", "8:00 am", "5:00 pm",
  "hybrid", "remote", "on-site", "onsite", "interview mode", "permanent", "temporary", "contract", "notice period", "work arrangement",
  "job description", "position overview", "who you are", "your role", "what you bring", "about the role", "about us", "what you do",
  "responsibilities", "qualifications", "preferred skills", "preferred qualifications", "mandatory skills", "key skills", "key responsibilities",
  "required skills", "requirements", "must have", "nice to have", "equal opportunity", "equal opportunity employer",
  "bachelors degree", "bachelor's degree", "master degree", "master's degree", "equivalent combination", "years of experience",
  "strong understanding", "solid understanding", "hands-on exposure", "attention to detail", "verbal communication", "clear written",
  "computer science", "information technology", "analytics", "data & analytics", "data and analytics", "product controllers",
  "business banking", "consumer and business banking", "analytics solutions", "analytics framework", "product delivery",
  "capabilities", "control outcomes", "scalable insights", "reporting efficiency", "data transformation tools", "visualization tools",
  "data visualization tools", "job", "description", "summary", "ist", "profiling", "querying", "transforming data", "analyze", "analyse",
  "orchestration tools", "orchestration"
]);

class ResumeEngine {
  constructor() {
    this.ontology = CANONICAL_SKILL_ONTOLOGY;
    this.actionVerbs = this.initActionVerbs();
  }

  initActionVerbs() {
    return {
      strong: [
        "identified", "uncovered", "improved", "reduced", "analysed", "analyzed", "performed",
        "architected", "spearheaded", "engineered", "orchestrated", "scaled", "automated",
        "accelerated", "pioneered", "refactored", "optimized", "formulated", "delivered",
        "mentored", "streamlined", "eliminated", "championed", "built", "designed", "deployed"
      ],
      weak: [
        "assisted", "helped", "worked on", "responsible for", "participated in",
        "handled", "attempted", "contributed to", "involved in", "did"
      ]
    };
  }

  /**
   * Intelligently parses a Job Description using an ontology of canonical industry skills.
   * Calculates section-weighted recruiter importance (Knockout vs High-Priority).
   * Aggressively eliminates boilerplate, perks, shifts, and random buzzwords.
   */
  extractJDKeywords(jdText) {
    if (!jdText || typeof jdText !== 'string' || jdText.trim().length === 0) {
      return { keywords: [], categories: {} };
    }

    const textRaw = jdText;
    const textLower = jdText.toLowerCase();

    // 1. Segment JD into Weighted Sections
    // Mandatory / Requirements sections carry 3.0x weight; Responsibilities carry 1.8x; Overview carries 0.8x
    const sections = this.segmentJDText(textRaw);

    const scoredEntities = new Map();

    // 2. Match JD against Canonical Skill Ontology
    this.ontology.forEach(entity => {
      let totalWeightedScore = 0;
      let totalRawCount = 0;
      let matchedAlias = "";

      entity.aliases.forEach(alias => {
        // Strict word boundary regex check
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(^|[^a-zA-Z0-9])${escaped}([^a-zA-Z0-9]|$)`, 'gi');

        sections.forEach(sec => {
          const matches = sec.content.match(regex);
          if (matches && matches.length > 0) {
            const count = matches.length;
            totalRawCount += count;
            totalWeightedScore += count * sec.weight;
            if (!matchedAlias) matchedAlias = alias;
          }
        });
      });

      if (totalWeightedScore > 0) {
        // Boost priority for technical tools and enterprise platforms
        const typeBoost = (entity.skillType === 'platform' || entity.skillType === 'tool' || entity.skillType === 'language') ? 1.4 : 1.1;
        const finalScore = totalWeightedScore * typeBoost;

        scoredEntities.set(entity.id, {
          id: entity.id,
          term: entity.canonical,
          category: entity.category,
          skillType: entity.skillType,
          aliases: entity.aliases,
          frequency: totalRawCount,
          weight: Math.round(finalScore * 10) / 10,
          matchedAlias: matchedAlias,
          experienceTemplate: entity.experienceTemplate
        });
      }
    });

    const sqlEntity = scoredEntities.get('sql');
    if (sqlEntity && ['postgresql', 'mysql'].includes(String(sqlEntity.matchedAlias || '').toLowerCase()) &&
        (scoredEntities.has('postgresql') || scoredEntities.has('mysql'))) {
      scoredEntities.delete('sql');
    }

    // 2b. Unconditional Domain-Agnostic Statistical & Syntactic JD Extractor
    // Extracts real tools, delimited list competencies, domain phrases, and acronyms for ANY profession
    const genericStopWords = new Set([
      'role', 'hiring', 'seeking', 'looking', 'experienced', 'experience', 'required', 'requirements',
      'skills', 'ability', 'strong', 'excellent', 'minimum', 'year', 'years', 'team', 'teams', 'work', 'working',
      'candidate', 'candidates', 'including', 'using', 'based', 'knowledge', 'understanding', 'good', 'great', 'plus',
      'preferred', 'qualifications', 'responsibilities', 'company', 'organization', 'across', 'within',
      'various', 'multiple', 'complex', 'solutions', 'solution', 'projects', 'project', 'support', 'proven', 'track', 'record',
      'business', 'transparency', 'efficiency', 'outcomes', 'outcome', 'delivery', 'status', 'shift', 'impact',
      'framework', 'frameworks', 'strategy', 'strategies', 'approach', 'effort', 'efforts', 'techniques', 'technique',
      'process', 'processes', 'control', 'controls', 'need', 'needs', 'existing', 'new', 'ongoing', 'practical',
      'selective', 'basic', 'relevant', 'related', 'successful', 'sustainable', 'risk', 'risks', 'scope',
      'priority', 'priorities', 'adoption', 'reuse', 'evolution', 'management', 'leadership', 'concepts',
      'tools', 'insights', 'environment', 'standards', 'principles', 'communication', 'workflows', 'workflow',
      'dashboards', 'dashboard', 'datasets', 'dataset', 'reports', 'reporting', 'prototypes', 'applications',
      'issues', 'bottlenecks', 'inefficiencies', 'fixes', 'enablement',
      'and', 'the', 'for', 'with', 'you', 'your', 'are', 'our', 'who', 'all', 'any', 'not', 'can', 'may', 'etc'
    ]);
    const stopPhrases = new Set([
      'role overview', 'key responsibilities', 'requirements', 'qualifications', 'about us',
      'who you are', 'what you bring', 'must have', 'nice to have', 'preferred qualifications',
      'job description', 'job summary', 'job responsibilities', 'equal opportunity', 'full time', 'part time', 'hybrid', 'remote',
      'problem-solving skills', 'communication skills', 'interpersonal skills', 'strong communication skills',
      'best practices', 'decision making', 'decision-making', 'manual effort', 'operational risk'
    ]);
    const leadingActionVerbRe = /^(?:to\s+)?(?:build|deploy|curate|apply|automate|design|develop|maintain|optimize|manage|perform|leverage|identify|assess|mitigate|drive|execute|partner|gather|define|deliver|promote|support|establish|integrate|use|using|implement|enable|improve|reduce|translate|publish|enhance|identify|propose|follow|follows|lead|leading|closely)\s+/i;
    const coveredAliases = new Set();
    const matchedCanonicalNames = new Set();
    for (const existing of scoredEntities.values()) {
      coveredAliases.add(existing.term.toLowerCase());
      matchedCanonicalNames.add(existing.term.toLowerCase());
      (existing.aliases || []).forEach(a => coveredAliases.add(a.toLowerCase().trim()));
    }

    const addDynamicTerm = (rawTerm, sectionWeight = 1.2) => {
      let raw = String(rawTerm || '').trim();
      const colon = raw.match(/^(.{2,60}?)\s*:\s*(.{2,60})$/);
      if (colon && /\b(required|requirements?|skills?|qualifications?|experience|role|position|title|analyst|engineer|nurse|teacher|developer|designer|consultant|specialist|executive|manager|officer|associate|director|lead|head)\b/i.test(colon[1])) {
        raw = colon[2].trim();
      }
      let clean = raw
        .replace(/^(?:[-•*]\s*)?(?:(?:hands[- ]on|proven|strong|solid|working|extensive|deep)\s+)?(?:role|position|title|skills?|tools?|requirements?|qualifications?|must have|familiarity|experience|exposure|knowledge|proficiency|background|expertise)\s*(?:[:\-–]|(?:in|with|of|on|using)\b)?\s*/i, '')
        .replace(/^[,.;:()\[\]•\-–—]+|[,.;:[\]•\-–—]+$/g, '')
        .trim();
      // Strip leading verb prefixes repeatedly (e.g. "build and deploy Alteryx workflows" / "deploy Alteryx workflows" -> "Alteryx workflows")
      for (let pass = 0; pass < 3 && leadingActionVerbRe.test(clean); pass++) {
        clean = clean.replace(leadingActionVerbRe, '').replace(/^and\s+/i, '').trim();
      }
      // Strip trailing generic filler nouns when attached to a recognized tool/entity (e.g. "Alteryx workflows" -> "Alteryx")
      clean = clean.replace(/\s+(?:workflows?|dashboards?|tools?|techniques?|concepts?|frameworks?|capabilities|solutions?|processes|metrics)$/i, (m) => {
        const prefix = clean.slice(0, clean.length - m.length).toLowerCase().trim();
        return (coveredAliases.has(prefix) || matchedCanonicalNames.has(prefix)) ? '' : m;
      }).trim();
      // Repair unmatched trailing/leading parentheses (e.g. "Finite Element Analysis (FEA" -> "Finite Element Analysis")
      if ((clean.match(/\(/g) || []).length > (clean.match(/\)/g) || []).length) {
        clean = clean.replace(/\([^)]*$/, '').trim();
      }
      while ((clean.match(/\)/g) || []).length > (clean.match(/\(/g) || []).length) {
        if (/\)$/.test(clean)) clean = clean.replace(/\)$/, '').trim();
        else clean = clean.replace(/\)/, '').trim();
      }
      clean = clean.replace(/\s+/g, ' ').replace(/^[^a-zA-Z0-9.+]+|[,.;:\s]+$/g, '').trim();
      clean = clean.replace(/^(?:such\s+as|for\s+example|e\.g\.?|i\.e\.?|including|like|across|through|using|with)\s+/i, '').trim();
      // Strip trailing filler nouns like "methodologies" or "skills" if prefix is already a matched canonical entity ("Agile methodologies" -> "Agile", "Advanced SQL skills" -> "SQL")
      clean = clean.replace(/\s+(?:workflows?|dashboards?|tools?|techniques?|concepts?|frameworks?|capabilities|solutions?|processes|metrics|methodologies|skills?)$/i, (m) => {
        const prefix = clean.slice(0, clean.length - m.length).toLowerCase().trim();
        return (coveredAliases.has(prefix) || matchedCanonicalNames.has(prefix)) ? '' : m;
      }).trim();
      const lower = clean.toLowerCase();
      if (clean.length < 2 || clean.length > 42) return;
      if (/^\d+$/.test(clean) || /^https?:\/\//i.test(clean) || /\.\s+/.test(clean)) return;
      if (genericStopWords.has(lower) || stopPhrases.has(lower) || NOISE_BLACKLIST.has(lower)) return;
      if (coveredAliases.has(lower)) return;
      // Block hiring headers, pronoun/modal prose ("you will build"), and gerund sentence clauses ("delivering ...")
      if (/\bjob\s+(?:description|summary|responsibilit|qualif)\b/i.test(lower)) return;
      if (/^(?:you|we|they|our|your|this|that|who|what|which|will|can|must|should|ability)\b/i.test(lower)) return;
      if (/^(?:delivering|supporting|applying|helping|enabling|identifying|translating|managing|evaluating|implementing|including|following|driving|building|designing|developing|maintaining|performing|leveraging|promoting|proposing|improving|ensuring|reducing|curating|joining|analyz(?:e|ing)|analys(?:e|ing)|transforming|profiling|querying|curate|build|deploy|monitor|enable|propose|assess|mitigate|communicat(?:e|ing)|design|maintain|enhance|publish|optimize|automate|execute|deliver|support|manage|develop|establish|lead|partner|collaborate|coordinate|identify)\b/i.test(lower)) {
        if (!/\s/.test(lower) || /^(?:delivering|supporting|applying|helping|enabling|identifying|translating|managing|evaluating|implementing|including|following|driving|building|designing|developing|maintaining|performing|leveraging|promoting|proposing|improving|ensuring|reducing|curating|joining|analyz(?:e|ing)|analys(?:e|ing)|transforming|profiling|querying|curate|build|deploy|monitor|enable|propose|assess|mitigate|communicat(?:e|ing)|maintain|optimize|enhance|publish|establish|coordinate)/i.test(lower)) return;
      }
      if (/^(?:visualization|reporting|analytics|business|data)\s+(?:solutions|efficiency|outcomes|needs|deliverables|controls)$/i.test(lower)) return;
      // Block prose wrapper clauses that already encapsulate a matched canonical skill (e.g. "governance discipline using jira")
      if (/\b(?:using|with|via|for|of|in|on|across|within|through|to)\b/i.test(lower)) {
        const hasCanonicalInside = Array.from(matchedCanonicalNames).some(cn => cn.length >= 2 && new RegExp(`\\b${cn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower));
        if (hasCanonicalInside) return;
      }
      // Block role titles, org/team/department names, degree majors, and shift/hiring boilerplate
      if (/\b(?:associate|controllers?|director|manager|officer|president|vp|team|teams|department|division|consumer\s+and\s+business|digital\s+banking|wealth\s+management|asset\s+management|program\s+management|job\s+summary|analytics\s+solutions|analytics\s+framework|product\s+delivery|bachelor|master|shift)\b/i.test(lower)) return;
      if (lower.split(/\s+/).length <= 4 && /\b(?:analyst|engineer|nurse|teacher|developer|designer|consultant|specialist|executive|architect|administrator|coordinator|representative|technician|therapist|physician|surgeon|lawyer|attorney|editor|writer|producer|planner|strategist|recruiter|supervisor|principal|partner|founder|owner)$/i.test(lower)) return;
      if (/^(?:senior|junior|lead|chief|head|principal|staff|registered|certified)\s+.+\b(?:analyst|engineer|nurse|teacher|developer|designer|consultant|specialist|executive|manager|officer|director|lead)$/i.test(lower)) return;
      // Do not emit an adjective-noun clause if every significant non-generic token is already a matched canonical entity
      const tokens = lower.split(/\s+/).filter(Boolean);
      if (tokens.length >= 2 && tokens.every(t => matchedCanonicalNames.has(t) || genericStopWords.has(t))) return;

      const key = 'dyn:' + lower;
      const existing = scoredEntities.get(key);
      if (existing) {
        existing.frequency += 1;
        existing.weight = Math.round((existing.weight + sectionWeight * 0.6) * 10) / 10;
        return;
      }
      scoredEntities.set(key, {
        id: 'dyn-' + lower.replace(/[^a-z0-9]+/g, '-'),
        term: clean,
        category: 'Core Competencies',
        skillType: 'domain',
        aliases: [lower, lower.replace(/-/g, ' ')].filter((v, i, a) => a.indexOf(v) === i),
        frequency: 1,
        weight: Math.round(sectionWeight * 10) / 10
      });
    };

    for (const sec of sections) {
      const secText = sec.rawContent || sec.content;
      const w = sec.weight || 1.0;

      // (i) Delimited list items (e.g. "Python, C++, AutoCAD, SOLIDWORKS" or "Scikit-learn / Pandas / NumPy")
      const chunks = secText.split(/[\n•;|]+|\.\s+|\.$|,\s*(?:and\s+)?|\band\b/i);
      if (chunks.length >= 2) {
        for (const rawChunk of chunks) {
          const chunk = rawChunk.trim();
          const wc = chunk.split(/\s+/).filter(Boolean).length;
          if (wc >= 1 && wc <= 7 && !/[!?]/.test(chunk)) {
            if (wc === 1 && /^[a-z]+$/.test(chunk) && chunk.length <= 5 && !['java', 'rust', 'ruby', 'perl', 'bash', 'dart', 'html', 'sass', 'less', 'node', 'jira', 'figma', 'gaap', 'ifrs', 'sap', 'erp'].includes(chunk)) {
              continue; // skip ordinary uncapitalized short prose words unless known tech/domain token
            }
            addDynamicTerm(chunk, w * 0.95);
          }
        }
      }

      // (ii) Capitalized multi-word domain phrases on the SAME line (never cross newlines or sentences)
      const phraseMatches = secText.match(/\b([A-Z][a-zA-Z0-9/+&-]+(?:[ \t]+(?:&|of|in|for|[A-Z0-9][a-zA-Z0-9/+&-]*)){1,3})\b/g) || [];
      phraseMatches.forEach(p => {
        if (/^(?:The|An|A|Our|With|For|This|That|We|You)\s+/i.test(p)) return;
        addDynamicTerm(p, w * 1.15);
      });

      // (iii) Special symbol technical tokens & uppercase tools/acronyms (e.g. C++, SOLIDWORKS, GD&T, CI/CD, ISO 9001, HIPAA, GAAP)
      const techTokenMatches = secText.match(/(?:(?<![A-Za-z0-9&/+])[A-Za-z][A-Za-z0-9]*(?:\+\+|#|\.js|\.py|[&/][A-Za-z0-9]+)|\.[A-Za-z]{2,5}|(?<![A-Za-z0-9&/+])[A-Z]{2,18}(?:-[A-Z0-9]{2,})?(?![A-Za-z0-9&/+]))/g) || [];
      techTokenMatches.forEach(t => addDynamicTerm(t, w * 1.05));
    }

    // Prune generic single words subsumed by longer multi-word extracted phrases (e.g. drop bare "Modeling" if "Financial Modeling" exists)
    const allEntries = Array.from(scoredEntities.entries());
    for (const [k, ent] of allEntries) {
      if (!k.startsWith('dyn:')) continue;
      const tLow = ent.term.toLowerCase();
      if (!tLow.includes(' ') && /^[a-z]+$/i.test(tLow)) {
        const coveredByLonger = allEntries.some(([ok, oEnt]) => {
          if (ok === k) return false;
          const oLow = oEnt.term.toLowerCase();
          return oLow.includes(' ') && new RegExp(`\\b${tLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(oLow);
        });
        if (coveredByLonger && ent.frequency === 1) {
          scoredEntities.delete(k);
        }
      }
    }

    // 3. Sort entities by calculated recruiter priority score
    const sorted = Array.from(scoredEntities.values()).sort((a, b) => b.weight - a.weight);

    // 4. Cap targeted keywords to the Top 8 to 12 most critical competencies
    // An authentic ATS evaluates 8-12 core competencies, NOT 40 random strings
    const targetCap = Math.min(12, Math.max(7, sorted.length));
    const topKeywords = sorted.slice(0, targetCap);

    // 5. Assign Recruiter Importance Badges
    topKeywords.forEach((kw, index) => {
      if (index < Math.ceil(topKeywords.length * 0.35)) {
        kw.priorityTier = "knockout";
        kw.priorityLabel = "Must-Have Knockout";
      } else if (index < Math.ceil(topKeywords.length * 0.75)) {
        kw.priorityTier = "high";
        kw.priorityLabel = "High Priority";
      } else {
        kw.priorityTier = "valued";
        kw.priorityLabel = "Valued Competency";
      }
    });

    const categories = {
      hardSkills: topKeywords.filter(k => k.category === 'Programming & Querying' || k.category === 'Data Infrastructure and Engineering'),
      cloudDevOps: topKeywords.filter(k => k.category === 'Data Infrastructure and Engineering'),
      architecture: topKeywords.filter(k => k.category === 'Data Governance & Quality' || k.category === 'Analytics & ML Skills'),
      leadership: topKeywords.filter(k => k.category === 'Domain & GenAI' || k.category === 'Data Visualization Tools')
    };

    return {
      keywords: topKeywords,
      categories
    };
  }

  /**
   * Segments text into sections with distinct recruiter weights
   */
  segmentJDText(text) {
    const lines = text.split('\n');
    const sections = [];
    let currentWeight = 1.0;
    let currentBuffer = [];

    const reqPattern = /(requirements|qualifications|who you are|what you bring|must have|mandatory skills|required skills|key skills|experience:)/i;
    const respPattern = /(responsibilities|your role|duties|what you will do|what you'll do|key responsibilities)/i;
    const overviewPattern = /(position overview|about us|about the company|who we are|employment type|location)/i;

    lines.forEach(line => {
      const trimmed = line.trim();
      if (reqPattern.test(trimmed)) {
        if (currentBuffer.length > 0) {
          const joined = currentBuffer.join('\n');
          sections.push({ weight: currentWeight, rawContent: joined, content: joined.toLowerCase() });
          currentBuffer = [];
        }
        currentWeight = 3.0; // Knockout / Mandatory weight
      } else if (respPattern.test(trimmed)) {
        if (currentBuffer.length > 0) {
          const joined = currentBuffer.join('\n');
          sections.push({ weight: currentWeight, rawContent: joined, content: joined.toLowerCase() });
          currentBuffer = [];
        }
        currentWeight = 1.8; // Responsibilities weight
      } else if (overviewPattern.test(trimmed)) {
        if (currentBuffer.length > 0) {
          const joined = currentBuffer.join('\n');
          sections.push({ weight: currentWeight, rawContent: joined, content: joined.toLowerCase() });
          currentBuffer = [];
        }
        currentWeight = 0.6; // Administrative / Company intro weight
      }
      currentBuffer.push(line);
    });

    if (currentBuffer.length > 0) {
      const joined = currentBuffer.join('\n');
      sections.push({ weight: currentWeight, rawContent: joined, content: joined.toLowerCase() });
    }

    return sections;
  }

  /**
   * Converts full resume data structure into searchable normalized text string
   */
  flattenResumeText(resumeData) {
    if (!resumeData) return "";
    let text = `${resumeData.targetTitle || ""} ${resumeData.summary || ""} `;

    // Skills
    if (resumeData.skills) {
      if (Array.isArray(resumeData.skills)) {
        text += resumeData.skills.join(" ") + " ";
      } else {
        Object.values(resumeData.skills).forEach(arr => {
          if (Array.isArray(arr)) text += arr.join(" ") + " ";
        });
      }
    }

    // Experience
    if (Array.isArray(resumeData.experience)) {
      resumeData.experience.forEach(exp => {
        text += `${exp.title || ""} ${exp.company || ""} `;
        if (Array.isArray(exp.bullets)) {
          text += exp.bullets.join(" ") + " ";
        }
      });
    }

    // Projects
    if (Array.isArray(resumeData.projects)) {
      resumeData.projects.forEach(proj => {
        text += `${proj.name || ""} ${proj.role || ""} ${proj.tech || ""} `;
        if (Array.isArray(proj.bullets)) {
          text += proj.bullets.join(" ") + " ";
        }
      });
    }

    // Education & Certifications
    if (Array.isArray(resumeData.education)) {
      resumeData.education.forEach(edu => {
        text += `${edu.degree || ""} ${edu.institution || ""} ${edu.details || ""} `;
      });
    }
    if (Array.isArray(resumeData.certifications)) {
      text += resumeData.certifications.join(" ") + " ";
    }

    return text.toLowerCase();
  }

  /**
   * Main ATS Evaluation: compares resume against calculated target JD competencies
   * Using Canonical Entity Matching (synonym deduplication)
   */
  /**
   * Converts AI-extracted JD keywords into the same entity shape used by the scoring engine.
   * Merges ontology aliases for known canonical skills so matching stays robust (e.g. MySQL counts as SQL).
   */
  buildJDAnalysisFromAI(aiKeywords) {
    const weightFor = { must: 3.0, high: 2.0, nice: 1.0 };
    const keywords = (aiKeywords || []).map((k, i) => {
      const low = String(k.term || '').toLowerCase();
      const ont = this.ontology.find(e => e.canonical.toLowerCase() === low || (e.aliases && e.aliases.includes(low)));
      const aliases = Array.from(new Set([low, ...(k.aliases || []), ...(ont ? [ont.canonical.toLowerCase(), ...(ont.aliases || [])] : [])]
        .map(a => String(a || '').toLowerCase().trim()).filter(Boolean)));
      const tier = k.importance === 'must' ? 'knockout' : (k.importance === 'nice' ? 'valued' : 'high');
      return {
        id: 'ai-' + low.replace(/[^a-z0-9]+/g, '-'),
        term: k.term,
        category: ont ? ont.category : (k.category || 'Core Competencies'),
        skillType: ont ? ont.skillType : 'domain',
        aliases,
        frequency: 1,
        weight: weightFor[k.importance] || 2.0,
        priorityTier: tier,
        priorityLabel: tier === 'knockout' ? 'Must-Have Knockout' : (tier === 'high' ? 'High Priority' : 'Valued Competency'),
        source: 'ai',
        _order: i
      };
    });
    return { keywords, categories: {}, source: 'ai' };
  }

  evaluateATS(resumeData, jdText, aiKeywords = null) {
    const jdAnalysis = (Array.isArray(aiKeywords) && aiKeywords.length > 0)
      ? this.buildJDAnalysisFromAI(aiKeywords)
      : this.extractJDKeywords(jdText);
    const resumeText = this.flattenResumeText(resumeData);

    if (jdAnalysis.keywords.length === 0) {
      const bulletStats = this.analyzeBulletQuality(resumeData);
      return {
        overallScore: 0,
        keywordCoverageScore: 0,
        hardSkillsScore: 0,
        quantificationScore: bulletStats.quantificationRate,
        actionVerbScore: bulletStats.actionVerbRate,
        foundKeywords: [],
        missingKeywords: [],
        jdAnalysis,
        bulletStats,
        breakdown: { matchedCount: 0, totalCount: 0, missingCount: 0 }
      };
    }

    const foundKeywords = [];
    const missingKeywords = [];

    jdAnalysis.keywords.forEach(entity => {
      // Check if resume contains ANY recognized alias of this canonical entity
      let isPresent = false;
      let matchedTermInResume = "";

      for (const alias of entity.aliases) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(^|[^a-zA-Z0-9])${escaped}([^a-zA-Z0-9]|$)`, 'i');
        if (regex.test(resumeText)) {
          isPresent = true;
          matchedTermInResume = alias;
          break;
        }
      }

      if (isPresent) {
        foundKeywords.push({
          ...entity,
          matchedResumeTerm: matchedTermInResume
        });
      } else {
        missingKeywords.push(entity);
      }
    });

    // Metric 1: Section-Weighted Coverage Score (45% weight)
    const totalWeight = jdAnalysis.keywords.reduce((sum, k) => sum + k.weight, 0);
    const matchedWeight = foundKeywords.reduce((sum, k) => sum + k.weight, 0);
    const keywordCoverageScore = totalWeight > 0 ? Math.min(100, Math.round((matchedWeight / totalWeight) * 100)) : 0;

    // Metric 2: Knockout & Technical Tools Score (25% weight)
    const knockoutKeywords = jdAnalysis.keywords.filter(k => k.priorityTier === 'knockout');
    const matchedKnockouts = foundKeywords.filter(k => k.priorityTier === 'knockout');
    const hardSkillsScore = knockoutKeywords.length === 0
      ? 100
      : Math.min(100, Math.round((matchedKnockouts.length / knockoutKeywords.length) * 100));

    // Metric 3: Impact & Quantification Score (Google XYZ Formula) (15% weight)
    const bulletStats = this.analyzeBulletQuality(resumeData);
    const quantificationScore = bulletStats.quantificationRate;

    // Metric 4: Strong Action Verbs Score (15% weight)
    const actionVerbScore = bulletStats.actionVerbRate;

    // Weighted Overall ATS Score
    const overallScore = Math.min(100, Math.round(
      (keywordCoverageScore * 0.45) +
      (hardSkillsScore * 0.25) +
      (quantificationScore * 0.15) +
      (actionVerbScore * 0.15)
    ));

    return {
      overallScore,
      keywordCoverageScore,
      hardSkillsScore,
      quantificationScore,
      actionVerbScore,
      foundKeywords,
      missingKeywords,
      jdAnalysis,
      bulletStats,
      breakdown: {
        matchedCount: foundKeywords.length,
        totalCount: jdAnalysis.keywords.length,
        missingCount: missingKeywords.length
      }
    };
  }

  /**
   * Analyzes resume bullets for Google XYZ formula metrics and strong verbs
   */
  analyzeBulletQuality(resumeData) {
    let allBullets = [];
    if (resumeData.experience && Array.isArray(resumeData.experience)) {
      resumeData.experience.forEach(exp => {
        if (Array.isArray(exp.bullets)) allBullets.push(...exp.bullets);
      });
    }
    if (resumeData.projects && Array.isArray(resumeData.projects)) {
      resumeData.projects.forEach(proj => {
        if (Array.isArray(proj.bullets)) allBullets.push(...proj.bullets);
      });
    }

    if (allBullets.length === 0) {
      return { totalBullets: 0, quantifiedBullets: 0, strongBullets: 0, quantificationRate: 0, actionVerbRate: 0, bulletAudits: [] };
    }

    let quantifiedCount = 0;
    let strongVerbCount = 0;
    const metricPattern = /(₹\s*\d+(\.\d+)?\s*(cr|crore|l|lakh)?|\$\s*\d+|\d+[%$kKmMbB]?|\b\d{1,3}(,\d{3})*\b|\b\d+\+?\s*(skus?|users?|reviews?|documents?)|\b(sub-?\d+|[0-9]+x)\b|\b\d+\.\d+)/i;

    const bulletAudits = allBullets.map(bullet => {
      const textLower = bullet.toLowerCase().trim();
      const firstWord = textLower.split(/\s+/)[0];

      const hasMetric = metricPattern.test(bullet);
      const hasStrongVerb = this.actionVerbs.strong.includes(firstWord) ||
        this.actionVerbs.strong.some(v => textLower.startsWith(v));
      const hasWeakVerb = this.actionVerbs.weak.some(v => textLower.startsWith(v));

      if (hasMetric) quantifiedCount++;
      if (hasStrongVerb) strongVerbCount++;

      return {
        text: bullet,
        hasMetric,
        hasStrongVerb,
        hasWeakVerb,
        wordCount: bullet.split(/\s+/).length,
        status: hasMetric && hasStrongVerb ? "excellent" : hasMetric || hasStrongVerb ? "good" : "needs_improvement"
      };
    });

    const quantificationRate = Math.min(100, Math.round((quantifiedCount / allBullets.length) * 100));
    const actionVerbRate = Math.min(100, Math.round((strongVerbCount / allBullets.length) * 100));

    return {
      totalBullets: allBullets.length,
      quantifiedBullets: quantifiedCount,
      strongBullets: strongVerbCount,
      quantificationRate,
      actionVerbRate,
      bulletAudits
    };
  }

  /**
   * Sanitizes keywords before bullet weaving so verb fragments ("deploy Alteryx workflows")
   * or generic nouns ("business", "transparency") never corrupt bullet grammar.
   */
  sanitizeTailorKeywords(targetKeywords = []) {
    const fluff = new Set(['business', 'transparency', 'efficiency', 'outcomes', 'outcome', 'delivery', 'status', 'impact', 'framework', 'approach', 'solutions', 'workflows', 'workflow', 'process optimization', 'quality compliance']);
    const leadVerb = /^(?:build|deploy|curate|apply|automate|design|develop|maintain|optimize|manage|perform|leverage|use|using|implement|enable|improve|reduce)\s+/i;
    const out = [];
    const seen = new Set();
    for (const raw of (targetKeywords || [])) {
      let s = typeof raw === 'string' ? raw : (raw && raw.term ? raw.term : '');
      s = s.trim();
      while (leadVerb.test(s)) s = s.replace(leadVerb, '').trim();
      s = s.replace(/\s+(?:workflows?|tools?|techniques?|concepts?|capabilities)$/i, '').trim();
      if (!s || s.length < 2) continue;
      const low = s.toLowerCase();
      if (fluff.has(low) || NOISE_BLACKLIST.has(low) || /\b(?:associate|controllers?|director|manager|officer|president|team|department|division|job\s+summary|analytics\s+solutions|analytics\s+framework)\b/i.test(low)) continue;
      const ont = this.ontology.find(e => e.canonical.toLowerCase() === low || e.id === low || (e.aliases && e.aliases.includes(low)));
      const finalTerm = ont ? ont.canonical : s;
      const fLow = finalTerm.toLowerCase();
      if (!seen.has(fLow)) {
        seen.add(fLow);
        out.push({ term: finalTerm, skillType: ont ? ont.skillType : 'domain', category: ont ? ont.category : 'Core Competencies' });
      }
      if (out.length >= 2) break;
    }
    return out;
  }

  /**
   * Strips any previously injected tailor suffix so re-tailoring is strictly idempotent and never stacks clauses.
   */
  stripPriorTailorSuffix(bullet) {
    if (!bullet) return '';
    return String(bullet)
      .replace(/(?:,\s*(?:applying|integrating|incorporating|leveraging|using)\s+[^.]{6,95}?(?:operational impact|stakeholder outcomes|scalable delivery|standards|automation|workflows)\.?)+/gi, '')
      .replace(/\s+while sustaining\s+[^.]+\.?/gi, '')
      .trim()
      .replace(/\.+$/, '');
  }

  resolveTargetCategory(skillsObj, entity, kwObj = {}) {
    const existingCats = Object.keys(skillsObj || {});
    const preferred = entity ? entity.category : (kwObj.category || '');
    if (preferred && existingCats.includes(preferred)) return preferred;

    if (/cloud|infra/i.test(preferred)) {
      const infraKey = existingCats.find(c => /infra|cloud|database|engineer|warehouse/i.test(c));
      if (infraKey) return infraKey;
    }
    if (/bi|visual/i.test(preferred)) {
      const biKey = existingCats.find(c => /visual|bi\b|report/i.test(c));
      if (biKey) return biKey;
    }
    if (/project|process|agile/i.test(preferred)) {
      const procKey = existingCats.find(c => /project|process|method|agile|workflow/i.test(c));
      if (procKey) return procKey;
      return preferred;
    }

    if (entity && (entity.skillType === 'tool' || entity.skillType === 'platform')) {
      const nonVisToolKey = existingCats.find(c => /tool|platform|tech|infra|cloud/i.test(c) && !/visual/i.test(c));
      if (nonVisToolKey) return nonVisToolKey;
      const toolsKey = existingCats.find(c => /tool|platform|tech|infra|cloud/i.test(c));
      if (toolsKey) return toolsKey;
    }
    if (entity && entity.skillType === 'language') {
      const progKey = existingCats.find(c => /program|tech|language|script/i.test(c));
      if (progKey) return progKey;
    }
    const genericKey = existingCats.find(c => /core|competenc|domain|technical/i.test(c));
    if (genericKey) return genericKey;
    return preferred || 'Core Competencies';
  }

  /**
   * Generates concise, grammatically natural bullet rewrites preserving candidate domain & metrics.
   */
  tailorBullet(originalBullet, targetKeywords = [], roleTitle = "", company = "") {
    if (!originalBullet) return [];

    const cleanItems = this.sanitizeTailorKeywords(targetKeywords);
    const cleanOrig = this.stripPriorTailorSuffix(originalBullet);
    if (cleanItems.length === 0) {
      return [{
        id: "var-google-xyz",
        label: "Preserve Original Accomplishment",
        text: `${cleanOrig}.`,
        addedKeywords: [],
        metricBoost: "Preserved"
      }];
    }

    const kw1 = cleanItems[0].term;
    const kw2 = cleanItems[1] ? cleanItems[1].term : '';
    const kwPair = kw2 ? `${kw1} and ${kw2}` : kw1;
    const isMethod = cleanItems[0].skillType === 'methodology';

    const var1Text = isMethod
      ? `${cleanOrig}, aligned with ${kwPair} standards.`
      : `${cleanOrig} via ${kwPair} automation.`;
    const var2Text = `${cleanOrig}, leveraging ${kwPair} for scalable delivery.`;

    // Build grammatically valid action-led variation without lowercasing past-tense verb ("Applied X to improve ...")
    const startsWithVerb = /^[A-Z][a-z]+(?:ed|ing)?\s+/.test(cleanOrig);
    const tailWithoutVerb = startsWithVerb ? cleanOrig.replace(/^[A-Za-z]+\s+/, '') : (cleanOrig.charAt(0).toLowerCase() + cleanOrig.slice(1));
    const leadPhrase = isMethod ? `Applied ${kw1} principles to drive ${tailWithoutVerb}.` : `Leveraged ${kw1} to drive ${tailWithoutVerb}.`;

    return [
      {
        id: "var-google-xyz",
        label: "Concise Tool & Competency Integration (Recommended)",
        text: var1Text,
        addedKeywords: cleanItems.map(i => i.term),
        metricBoost: "+15% ATS Alignment"
      },
      {
        id: "var-systems-alignment",
        label: "Scalable Architecture & Delivery Alignment",
        text: var2Text,
        addedKeywords: cleanItems.map(i => i.term),
        metricBoost: "+18% Target Competency"
      },
      {
        id: "var-automation",
        label: "Action-First Executive Framing",
        text: leadPhrase,
        addedKeywords: [kw1],
        metricBoost: "+12% Keyword Clarity"
      }
    ];
  }

  /**
   * Generates 3 authentic, domain-tailored summary variations based strictly on the candidate's real background + target JD.
   * NEVER fabricates employers, degrees, certifications, or fake metrics.
   */
  generateTailoredSummaries(candidateName, targetRole, yearsExp = "3+", topKeywords = [], originalSummary = "", options = {}) {
    let rawKeywords = (topKeywords || []).slice(0, 4).map(k => typeof k === 'string' ? k : (k && k.term ? k.term : '')).filter(Boolean);
    if (options.resumeData) {
      const confirmed = new Set((options.confirmedKeywords || []).map(k => String(k.term || k).toLowerCase()));
      rawKeywords = rawKeywords.filter(k => confirmed.has(k.toLowerCase()) || this.classifyKeywordEvidence(options.resumeData, k).status === 'evidenced');
    }
    const kwString = rawKeywords.length > 0 ? rawKeywords.join(", ") : "cross-functional collaboration, process optimization, and analytical reporting";
    const cleanRole = (targetRole && !targetRole.endsWith('.')) ? targetRole : "Experienced Professional";
    const cleanOrig = (originalSummary || "").trim().replace(/\.+$/, "");

    const alignedOriginal = cleanOrig
      ? `${cleanOrig}. Skilled in ${kwString} to support data-driven operations and measurable outcomes.`
      : `Results-driven ${cleanRole} with ${yearsExp} years of hands-on experience delivering operational excellence, data integrity, and stakeholder reporting. Skilled in ${kwString}.`;

    return [
      {
        id: "sum-transferable",
        label: "Authentic Summary + Target Keyword Alignment (Recommended)",
        text: alignedOriginal
      },
      {
        id: "sum-quantified",
        label: "Outcome & Impact Focused",
        text: `${cleanRole} with ${yearsExp} years of experience driving process accuracy, regulatory/operational compliance, and measurable performance improvements. Proven ability to apply ${kwString} across complex workflows.`
      },
      {
        id: "sum-techno-functional",
        label: "Core Competencies & Systems Focus",
        text: `Detail-oriented ${cleanRole} experienced in managing end-to-end operational workflows, cross-functional coordination, and quality assurance. Hands-on capability integrating ${kwString} into repeatable reporting and decision-making processes.`
      }
    ];
  }

  /**
   * Strategically tailors the resume to incorporate core JD competencies cleanly without stacking or repeating clauses.
   */
  autoTailorResume(resumeData, missingKeywords = [], jdText = "", options = {}) {
    if (!resumeData) return { skillsAdded: [], bulletsUpdated: 0, updatedTargets: [], summaryUpdated: false, changelog: [], blockedKeywords: [] };
    const confirmed = new Set((options.confirmedKeywords || []).map(k => String(k.term || k).toLowerCase()));
    const blockedKeywords = [];
    const allowedMissing = (missingKeywords || []).filter(k => {
      const term = String(k.term || k).trim();
      if (!term) return false;
      const evidence = this.classifyKeywordEvidence(resumeData, term);
      const allowed = confirmed.has(term.toLowerCase()) || evidence.status === 'evidenced';
      if (!allowed) blockedKeywords.push({ term, status: evidence.status, reason: evidence.reason });
      return allowed;
    });

    const skillsAdded = [];
    let bulletsUpdated = 0;
    const updatedTargets = [];
    let summaryUpdated = false;
    const changelog = [];

    if (!resumeData.skills) resumeData.skills = {};

    const validMissing = this.sanitizeTailorKeywords(allowedMissing).slice(0, 4);

    // 1. Intelligently map concrete JD skills into existing resume categories or a clean neutral bucket
    const expandedMissing = allowedMissing
      .filter(k => {
        const term = (k.term || k).toLowerCase().trim();
        return !NOISE_BLACKLIST.has(term) && term.length >= 2;
      })
      .slice(0, 4);

    expandedMissing.forEach(k => {
      const cleaned = this.sanitizeTailorKeywords([k]);
      const item = cleaned[0];
      if (!item) return;
      const entity = this.ontology.find(e => e.canonical.toLowerCase() === item.term.toLowerCase());
      const canonicalTerm = entity ? entity.canonical : item.term;
      const targetCat = this.resolveTargetCategory(resumeData.skills, entity, k);

      if (!resumeData.skills[targetCat]) {
        resumeData.skills[targetCat] = [];
      }

      const termLower = canonicalTerm.toLowerCase();
      const alreadyExists = Object.values(resumeData.skills).some(list =>
        Array.isArray(list) && list.some(s => s.toLowerCase() === termLower)
      );

      if (!alreadyExists) {
        resumeData.skills[targetCat].push(canonicalTerm);
        skillsAdded.push({ term: canonicalTerm, category: targetCat });
        changelog.push(`Added skill "${canonicalTerm}" to ${targetCat}`);
      }
    });

    // 2. Tailor ONE crisp untailored bullet (never re-append onto an already-tailored or >32-word bullet)
    if (Array.isArray(resumeData.experience) && resumeData.experience.length > 0 && validMissing.length > 0) {
      const topTerm = validMissing[0].term;
      const secondTerm = validMissing[1] ? validMissing[1].term : '';

      const allExpText = resumeData.experience.flatMap(e => e.bullets || []).join(' ').toLowerCase();
      if (!allExpText.includes(topTerm.toLowerCase())) {
        let bestTarget = null;
        for (let ei = 0; ei < Math.min(2, resumeData.experience.length); ei++) {
          const exp = resumeData.experience[ei];
          if (!Array.isArray(exp.bullets)) continue;
          for (let bi = 0; bi < exp.bullets.length; bi++) {
            const b = exp.bullets[bi];
            const alreadyRewritten = this.stripPriorTailorSuffix(b) !== b.trim().replace(/\.+$/, '');
            const wordCount = b.split(/\s+/).length;
            if (!alreadyRewritten && wordCount <= 30) {
              bestTarget = { ei, bi, exp, b };
              break;
            }
          }
          if (bestTarget) break;
        }
        // If all short bullets were already checked or slightly longer, pick least-worded bullet in Role 0 (cleaned first)
        if (!bestTarget && resumeData.experience[0].bullets && resumeData.experience[0].bullets.length > 0) {
          const b0 = resumeData.experience[0].bullets;
          let minIdx = 0;
          for (let i = 1; i < b0.length; i++) {
            if (b0[i].length < b0[minIdx].length) minIdx = i;
          }
          bestTarget = { ei: 0, bi: minIdx, exp: resumeData.experience[0], b: b0[minIdx] };
        }

        if (bestTarget) {
          const baseClean = this.stripPriorTailorSuffix(bestTarget.b);
          const variations = this.tailorBullet(baseClean, [topTerm, secondTerm], bestTarget.exp.title, bestTarget.exp.company);
          const chosen = variations[0].text;
          bestTarget.exp.bullets[bestTarget.bi] = chosen;
          bulletsUpdated = 1;
          updatedTargets.push({
            expIdx: bestTarget.ei,
            bIdx: bestTarget.bi,
            origBullet: baseClean,
            tailoredText: chosen,
            title: bestTarget.exp.title || '',
            company: bestTarget.exp.company || '',
            keywords: [topTerm, secondTerm].filter(Boolean)
          });
          changelog.push(`Enhanced bullet at ${bestTarget.exp.company || 'Experience'} incorporating "${topTerm}"`);
        }
      }
    }

    // 3. Gently align existing summary ONLY if not already mentioning those competencies
    if (validMissing.length > 0 && resumeData.summary && resumeData.summary.trim().length > 15) {
      const topTermsList = validMissing.slice(0, 3).map(k => k.term).filter(Boolean);
      const missingInSum = topTermsList.filter(t => !resumeData.summary.toLowerCase().includes(t.toLowerCase()));
      if (missingInSum.length > 0 && !/\.\s*(?:Skilled|Experienced)\s+in\s+[^.]+\.?$/i.test(resumeData.summary.trim())) {
        const cleanOrig = resumeData.summary.trim().replace(/\.+$/, "");
        resumeData.summary = `${cleanOrig}. Skilled in ${missingInSum.join(', ')}.`;
        summaryUpdated = true;
        changelog.push(`Aligned professional summary with target competencies`);
      }
    }

    return { skillsAdded, bulletsUpdated, updatedTargets, summaryUpdated, changelog, blockedKeywords };
  }

  /**
   * Weaves a single keyword cleanly into an untailored experience bullet (never duplicates bullets or stacks suffixes)
   */
  weaveKeywordIntoExperience(resumeData, keyword, options = {}) {
    if (!Array.isArray(resumeData.experience) || resumeData.experience.length === 0 || !keyword) return false;
    const confirmed = new Set((options.confirmedKeywords || []).map(k => String(k.term || k).toLowerCase()));
    if (!options.confirmed && !confirmed.has(String(keyword.term || keyword).toLowerCase()) &&
        this.classifyKeywordEvidence(resumeData, keyword).status !== 'evidenced') return false;
    const cleaned = this.sanitizeTailorKeywords([keyword]);
    if (cleaned.length === 0) return false;
    const targetKw = cleaned[0].term;

    const alreadyPresent = resumeData.experience.some(exp =>
      Array.isArray(exp.bullets) && exp.bullets.some(b => b.toLowerCase().includes(targetKw.toLowerCase()))
    );
    if (alreadyPresent) return false;

    for (let ei = 0; ei < Math.min(2, resumeData.experience.length); ei++) {
      const exp = resumeData.experience[ei];
      if (!Array.isArray(exp.bullets) || exp.bullets.length === 0) continue;
      let pickIdx = exp.bullets.findIndex(b => this.stripPriorTailorSuffix(b) === b.trim().replace(/\.+$/, '') && b.split(/\s+/).length <= 30);
      if (pickIdx === -1) pickIdx = 0;
      const baseClean = this.stripPriorTailorSuffix(exp.bullets[pickIdx]);
      const variations = this.tailorBullet(baseClean, [targetKw], exp.title, exp.company);
      exp.bullets[pickIdx] = variations[0].text;
      return { expIdx: ei, bIdx: pickIdx, origBullet: baseClean, keywords: [targetKw] };
    }
    return false;
  }


  classifyKeywordEvidence(resumeData, keyword) {
    const term = String((keyword && keyword.term) || keyword || '').trim();
    if (!term) return { status: 'gap', label: 'Gap', reason: 'No keyword supplied.' };
    const flat = this.flattenResumeText(resumeData || {}).toLowerCase();
    const low = term.toLowerCase();
    const entry = this.ontology.find(e => e.canonical.toLowerCase() === low || (e.aliases || []).includes(low));
    const probes = entry ? [entry.canonical, ...(entry.aliases || [])] : [term, ...((keyword && keyword.aliases) || [])];
    const present = probes.some(probe => {
      const esc = String(probe).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-zA-Z0-9])${esc}([^a-zA-Z0-9]|$)`, 'i').test(flat);
    });
    if (present) return { status: 'evidenced', label: 'Evidenced', reason: 'This skill or a direct synonym already appears in your resume.' };
    if (entry) {
      const related = this.ontology.filter(e => e !== entry && e.category === entry.category)
        .filter(e => flat.includes(e.canonical.toLowerCase()) || (e.aliases || []).some(a => flat.includes(String(a).toLowerCase())));
      if (related.length) return { status: 'adjacent', label: 'Adjacent experience', reason: `Related experience found: ${related.slice(0, 3).map(e => e.canonical).join(', ')}. Confirm before claiming ${term}.` };
    }
    return { status: 'gap', label: 'Gap — confirm first', reason: `No clear evidence for ${term} was found in your resume.` };
  }

  extractRoleAndCompany(jdText) {
    const text = String(jdText || '');
    const role = (text.match(/(?:job title|role|position)\s*[:\-]\s*([^\n]{3,80})/i) || [])[1]
      || (text.match(/\b(?:hiring|seeking|looking for)\s+(?:an?\s+)?([A-Z][A-Za-z/&\- ]{2,60}?)(?:\s+to\b|\s+at\b|\n)/) || [])[1]
      || 'the advertised role';
    const company = (text.match(/(?:company|organisation|organization)\s*[:\-]\s*([^\n]{2,80})/i) || [])[1]
      || (text.match(/\bat\s+([A-Z][A-Za-z0-9&.\- ]{2,50}?)(?:,|\.|\n)/) || [])[1]
      || 'your organisation';
    return { role: role.trim(), company: company.trim() };
  }

  generateCoverLetter(resumeData, jdText, atsResult) {
    const data = resumeData || {};
    const { role, company } = this.extractRoleAndCompany(jdText);
    const matched = ((atsResult && atsResult.foundKeywords) || []).slice(0, 5).map(k => k.term || k).filter(Boolean);
    const skills = matched.length ? matched : Object.values(data.skills || {}).flat().slice(0, 5);
    const latest = (data.experience || [])[0] || {};
    const bullet = (latest.bullets || []).find(b => /\d/.test(b)) || (latest.bullets || [])[0] || '';
    const name = data.name || 'Candidate';
    return [
      `Dear Hiring Team,`,
      ``,
      `I am excited to apply for ${role} at ${company}. My background${data.targetTitle ? ` as a ${data.targetTitle}` : ''} aligns closely with the role, particularly through my experience with ${skills.join(', ') || 'the core requirements in the job description'}.`,
      bullet ? `\nIn my recent work${latest.company ? ` at ${latest.company}` : ''}, I ${bullet.replace(/^[•\-*]\s*/, '').replace(/^I\s+/i, '').replace(/\.*$/, '')}. This experience has strengthened my ability to deliver measurable outcomes while collaborating with cross-functional stakeholders.` : '',
      `\nI would welcome the opportunity to discuss how my experience can contribute to ${company}. Thank you for your time and consideration.`,
      ``,
      `Sincerely,`,
      name,
      [data.email, data.phone, data.location].filter(Boolean).join(' | ')
    ].filter(Boolean).join('\n');
  }

  generateInterviewQuestions(resumeData, jdText, atsResult) {
    const matched = ((atsResult && atsResult.foundKeywords) || []).slice(0, 5).map(k => k.term || k);
    const missing = ((atsResult && atsResult.missingKeywords) || []).slice(0, 5).map(k => k.term || k);
    const questions = [
      'Tell me about yourself and why this role is the right next step.',
      ...matched.map(term => `Walk me through a project where you used ${term}. What was the outcome and how did you measure it?`),
      ...missing.map(term => `The role asks for ${term}. What is your current level, what adjacent experience transfers, and how would you ramp up in the first 30 days?`),
      'Describe a difficult stakeholder or ambiguity problem you solved. What trade-offs did you make?',
      'Which achievement on your resume are you most proud of, and what would you do differently now?',
      'What questions do you have about the team, success metrics and first 90 days?'
    ];
    return Array.from(new Set(questions));
  }

  formatTermCase(term) {
    if (!term) return "";
    const clean = term.trim();
    // Check ontology first
    const match = this.ontology.find(e => e.id === clean.toLowerCase() || e.canonical.toLowerCase() === clean.toLowerCase());
    if (match) return match.canonical;

    const acronyms = {
      "aws": "AWS", "gcp": "GCP", "azure": "Azure", "ci/cd": "CI/CD", "k8s": "K8s",
      "sql": "SQL", "api": "API", "rest": "REST", "graphql": "GraphQL", "grpc": "gRPC",
      "soc2": "SOC2", "sso": "SSO", "oauth2": "OAuth2", "oidc": "OIDC", "plg": "PLG",
      "okrs": "OKRs", "kpis": "KPIs", "kpi": "KPI", "gtm": "GTM", "rag": "RAG", "llm": "LLM",
      "nlp": "NLP", "vllm": "vLLM", "lora": "LoRA", "qlora": "QLoRA", "tdd": "TDD",
      "html5": "HTML5", "css3": "CSS3", "dax": "DAX", "vba": "VBA", "sku": "SKU", "rdr": "RDR",
      "etl": "ETL", "s3": "S3", "bi": "BI", "power bi": "Power BI",
      "sap": "SAP", "capa": "CAPA", "hris": "HRIS", "hcm": "HCM", "erp": "ERP", "mdm": "MDM"
    };

    if (acronyms[clean.toLowerCase()]) return acronyms[clean.toLowerCase()];
    return clean.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
}

// Global instance
window.resumeEngine = new ResumeEngine();
