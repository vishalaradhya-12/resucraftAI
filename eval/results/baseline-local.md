# Local parser baseline

Cases: 80 | seed 20261223 | generated 2026-12-23T14:42:49.928Z

**Composite mean 79.5 | median 97 | min 27.7 | max 100**
>=90: 61.3% | <80: 28.8% | hard failures: 89 across 24 cases

## By layout

| Layout | Mean | Min | Cases |
|---|---:|---:|---:|
| canva | 28 | 27.7 | 10 |
| two-column | 40.8 | 30.3 | 10 |
| header-labels | 92.4 | 80.4 | 10 |
| shuffled-synonyms | 93.7 | 74 | 10 |
| wrapped | 94.4 | 78 | 10 |
| single-column | 95 | 86.1 | 10 |
| minimal-missing | 95.2 | 86.9 | 10 |
| table-like | 96.6 | 72.2 | 10 |

## By field (0-100)

| Field | Mean |
|---|---:|
| educationCerts | 65.2 |
| experience | 71.9 |
| skills | 72.2 |
| bullets | 77.1 |
| projects | 95.1 |
| identity | 95.9 |
| summaryTitle | 97 |

## Worst 10 cases

### case-011 canva/data — 27.7
tags: same-title-roles, missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=93.8
hard: role dropped: Data Analyst at FreshKart; role dropped: Data Analyst at Quantia Labs; education dropped; certifications section dropped; skills section dropped
name truth="Lucas Meyer" parsed="LUCAS MEYER"
- exp truth: Data Analyst @ FreshKart (Nov 2025 - Present) | parsed: (dropped)
- exp truth: Data Analyst @ Quantia Labs (Mar 2023 - Oct 2025) | parsed: (dropped)
- missing skills: statistics, dbt, python, tableau, power bi, excel, airflow

### case-019 canva/fresher — 27.7
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=93.2
hard: role dropped: Junior Analyst at Quantia Labs; education dropped; certifications section dropped; skills section dropped
name truth="Nimal Perera" parsed="NIMAL PERERA"
- exp truth: Junior Analyst @ Quantia Labs (Nov 2025 - Present) | parsed: (dropped)
- missing skills: communication, sql, excel, power bi, statistics, python

### case-027 canva/finance — 27.7
tags: promotion-same-company, missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=93.1
hard: role dropped: Finance Manager at Meridian Bank; role dropped: Senior Financial Analyst at Meridian Bank; education dropped; certifications section dropped; skills section dropped
name truth="James Carter" parsed="JAMES CARTER"
- exp truth: Finance Manager @ Meridian Bank (Nov 2025 - Present) | parsed: (dropped)
- exp truth: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025) | parsed: (dropped)
- missing skills: forecasting, audit support, gaap, excel, sap, financial modeling, variance analysis

### case-035 canva/sales — 27.7
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=94.2
hard: role dropped: Regional Sales Lead at BluePeak Insurance; role dropped: Key Account Manager at Vertex Consumer Goods; education dropped; certifications section dropped; skills section dropped
name truth="Oliver Bennett" parsed="OLIVER BENNETT"
- exp truth: Regional Sales Lead @ BluePeak Insurance (Nov 2025 - Present) | parsed: (dropped)
- exp truth: Key Account Manager @ Vertex Consumer Goods (Mar 2023 - Oct 2025) | parsed: (dropped)
- missing skills: b2b sales, territory planning, crm, cold outreach, negotiation, forecasting

### case-051 canva/data — 27.7
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=94.9
hard: role dropped: Analytics Lead at Northwind Retail; role dropped: Senior Data Analyst at FreshKart; education dropped; certifications section dropped; skills section dropped
name truth="Lucas Meyer" parsed="LUCAS MEYER"
- exp truth: Analytics Lead @ Northwind Retail (November 2025 - Present) | parsed: (dropped)
- exp truth: Senior Data Analyst @ FreshKart (March 2023 - October 2025) | parsed: (dropped)
- missing skills: statistics, sql, power bi, dbt, airflow, python, tableau

### case-059 canva/fresher — 27.7
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=94.4
hard: role dropped: Junior Analyst at TradeNest; education dropped; certifications section dropped; skills section dropped
name truth="Nimal Perera" parsed="NIMAL PERERA"
- exp truth: Junior Analyst @ TradeNest (November 2025 - Present) | parsed: (dropped)
- missing skills: statistics, communication, power bi, sql, python, excel

### case-067 canva/finance — 27.7
tags: same-title-roles, missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=93.1
hard: role dropped: Financial Analyst at CapitalWorks; role dropped: Financial Analyst at Northgate Foods; role dropped: Financial Analyst at Harbour Insurance; education dropped; certifications section dropped; skills section dropped
name truth="James Carter" parsed="JAMES CARTER"
- exp truth: Financial Analyst @ CapitalWorks (Nov 2025 - Present) | parsed: (dropped)
- exp truth: Financial Analyst @ Northgate Foods (Mar 2023 - Oct 2025) | parsed: (dropped)
- exp truth: Financial Analyst @ Harbour Insurance (Aug 2022 - Feb 2023) | parsed: (dropped)
- missing skills: audit support, financial modeling, gaap, variance analysis, sap, excel, forecasting

### case-075 canva/sales — 27.7
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=94.2
hard: role dropped: Regional Sales Lead at Orion Telecom; role dropped: Key Account Manager at TradeNest; education dropped; certifications section dropped; skills section dropped
name truth="Oliver Bennett" parsed="OLIVER BENNETT"
- exp truth: Regional Sales Lead @ Orion Telecom (November 2025 - Present) | parsed: (dropped)
- exp truth: Key Account Manager @ TradeNest (March 2023 - October 2025) | parsed: (dropped)
- missing skills: forecasting, territory planning, b2b sales, negotiation, crm, cold outreach

### case-003 canva/nurse — 29
tags: missing-projects, skill-bars, decorative-headings
fields: identity=95.6 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=93.6
hard: role dropped: Nurse Team Lead at Sunrise Medical Centre; role dropped: Senior Staff Nurse at CityCare Clinics; education dropped; certifications section dropped; skills section dropped
name truth="Arjun Patel" parsed="ARJUN PATEL"
- exp truth: Nurse Team Lead @ Sunrise Medical Centre (Nov 2025 - Present) | parsed: (dropped)
- exp truth: Senior Staff Nurse @ CityCare Clinics (Mar 2023 - Oct 2025) | parsed: (dropped)
- missing skills: emr documentation, iv therapy, wound care, triage, patient assessment, medication administration

### case-043 canva/nurse — 29
tags: numeric-dates, missing-projects, skill-bars, decorative-headings
fields: identity=95.6 experience=0 bullets=0 skills=0 educationCerts=0 projects=100 summaryTitle=92.6
hard: role dropped: Nurse Team Lead at St Mary General Hospital; role dropped: Senior Staff Nurse at CityCare Clinics; role dropped: Registered Nurse at Sunrise Medical Centre; education dropped; certifications section dropped; skills section dropped
name truth="Arjun Patel" parsed="ARJUN PATEL"
- exp truth: Nurse Team Lead @ St Mary General Hospital (11/2025 - Present) | parsed: (dropped)
- exp truth: Senior Staff Nurse @ CityCare Clinics (03/2023 - 10/2025) | parsed: (dropped)
- exp truth: Registered Nurse @ Sunrise Medical Centre (08/2022 - 02/2023) | parsed: (dropped)
- missing skills: emr documentation, wound care, triage, medication administration, iv therapy, patient assessment
