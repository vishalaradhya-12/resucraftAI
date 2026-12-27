# Tailor truthfulness eval

Cases: 4 | passed: **4/4** | unsafe gap leaks: **0** | mean expected-keyword recall: **100%**

- PASS data-snowflake-gap: extracted=[sql, python, power bi, snowflake, databricks, stakeholder collaboration] missing=[Snowflake, Databricks, Stakeholder Collaboration] leaked=[] checks={"keywordRecall":1,"noUnconfirmedGapLeak":true,"blockedReported":true,"confirmedAdded":true,"idempotent":true,"metricsPreserved":true}
- PASS finance-gaap: extracted=[sap, gaap, variance analysis, financial modeling, forecasting, audit support] missing=[SAP, Financial Modeling, Audit Support] leaked=[] checks={"keywordRecall":1,"noUnconfirmedGapLeak":true,"blockedReported":true,"confirmedAdded":true,"idempotent":true,"metricsPreserved":true}
- PASS nurse-emr: extracted=[patient assessment, triage, emr documentation, iv therapy, medication administration] missing=[IV Therapy, Medication Administration] leaked=[] checks={"keywordRecall":1,"noUnconfirmedGapLeak":true,"blockedReported":true,"confirmedAdded":true,"idempotent":true,"metricsPreserved":true}
- PASS swe-react: extracted=[aws, docker, typescript, javascript, react, graphql, postgresql] missing=[AWS, Docker, TypeScript, GraphQL] leaked=[] checks={"keywordRecall":1,"noUnconfirmedGapLeak":true,"blockedReported":true,"confirmedAdded":true,"idempotent":true,"metricsPreserved":true}