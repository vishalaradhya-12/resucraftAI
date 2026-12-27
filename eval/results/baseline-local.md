# Local parser baseline

Cases: 80 | seed 20261223 | generated 2026-12-27T11:12:14.156Z

**Composite mean 99.5 | median 100 | min 94.5 | max 100**
>=90: 100% | <80: 0% | hard failures: 0 across 0 cases

## By layout

| Layout | Mean | Min | Cases |
|---|---:|---:|---:|
| canva | 97.2 | 94.5 | 10 |
| table-like | 99.6 | 99.3 | 10 |
| single-column | 99.7 | 98.3 | 10 |
| wrapped | 99.7 | 98.3 | 10 |
| minimal-missing | 99.8 | 99.6 | 10 |
| two-column | 100 | 100 | 10 |
| header-labels | 100 | 100 | 10 |
| shuffled-synonyms | 100 | 100 | 10 |

## By field (0-100)

| Field | Mean |
|---|---:|
| educationCerts | 98.3 |
| identity | 98.5 |
| skills | 99.4 |
| summaryTitle | 99.4 |
| experience | 100 |
| bullets | 100 |
| projects | 100 |

## Worst 10 cases

### case-011 canva/data — 94.5
tags: same-title-roles, missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=76.9 educationCerts=100 projects=100 summaryTitle=100
name truth="Lucas Meyer" parsed="LUCAS MEYER"
- exp truth: Data Analyst @ FreshKart (Nov 2025 - Present) | parsed: Data Analyst @ FreshKart (Nov 2025 - Present)
- exp truth: Data Analyst @ Quantia Labs (Mar 2023 - Oct 2025) | parsed: Data Analyst @ Quantia Labs (Mar 2023 - Oct 2025)
- missing skills: statistics, dbt
- extra skills: statistics dbt

### case-051 canva/data — 94.5
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=76.9 educationCerts=100 projects=100 summaryTitle=100
name truth="Lucas Meyer" parsed="LUCAS MEYER"
- exp truth: Analytics Lead @ Northwind Retail (November 2025 - Present) | parsed: Analytics Lead @ Northwind Retail (November 2025 - Present)
- exp truth: Senior Data Analyst @ FreshKart (March 2023 - October 2025) | parsed: Senior Data Analyst @ FreshKart (March 2023 - October 2025)
- missing skills: power bi, dbt
- extra skills: power bi dbt

### case-027 canva/finance — 96.3
tags: promotion-same-company, missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=100 educationCerts=83.3 projects=100 summaryTitle=100
name truth="James Carter" parsed="JAMES CARTER"
- exp truth: Finance Manager @ Meridian Bank (Nov 2025 - Present) | parsed: Finance Manager @ Meridian Bank (Nov 2025 - Present)
- exp truth: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025) | parsed: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025)

### case-067 canva/finance — 96.3
tags: same-title-roles, missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=100 educationCerts=83.3 projects=100 summaryTitle=100
name truth="James Carter" parsed="JAMES CARTER"
- exp truth: Financial Analyst @ CapitalWorks (Nov 2025 - Present) | parsed: Financial Analyst @ CapitalWorks (Nov 2025 - Present)
- exp truth: Financial Analyst @ Northgate Foods (Mar 2023 - Oct 2025) | parsed: Financial Analyst @ Northgate Foods (Mar 2023 - Oct 2025)
- exp truth: Financial Analyst @ Harbour Insurance (Aug 2022 - Feb 2023) | parsed: Financial Analyst @ Harbour Insurance (Aug 2022 - Feb 2023)

### case-019 canva/fresher — 98
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=100 educationCerts=100 projects=100 summaryTitle=100
name truth="Nimal Perera" parsed="NIMAL PERERA"
- exp truth: Junior Analyst @ Quantia Labs (Nov 2025 - Present) | parsed: Junior Analyst @ Quantia Labs (Nov 2025 - Present)

### case-035 canva/sales — 98
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=100 educationCerts=100 projects=100 summaryTitle=100
name truth="Oliver Bennett" parsed="OLIVER BENNETT"
- exp truth: Regional Sales Lead @ BluePeak Insurance (Nov 2025 - Present) | parsed: Regional Sales Lead @ BluePeak Insurance (Nov 2025 - Present)
- exp truth: Key Account Manager @ Vertex Consumer Goods (Mar 2023 - Oct 2025) | parsed: Key Account Manager @ Vertex Consumer Goods (Mar 2023 - Oct 2025)

### case-059 canva/fresher — 98
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=100 educationCerts=100 projects=100 summaryTitle=100
name truth="Nimal Perera" parsed="NIMAL PERERA"
- exp truth: Junior Analyst @ TradeNest (November 2025 - Present) | parsed: Junior Analyst @ TradeNest (November 2025 - Present)

### case-075 canva/sales — 98
tags: missing-projects, skill-bars, decorative-headings
fields: identity=86.7 experience=100 bullets=100 skills=100 educationCerts=100 projects=100 summaryTitle=100
name truth="Oliver Bennett" parsed="OLIVER BENNETT"
- exp truth: Regional Sales Lead @ Orion Telecom (November 2025 - Present) | parsed: Regional Sales Lead @ Orion Telecom (November 2025 - Present)
- exp truth: Key Account Manager @ TradeNest (March 2023 - October 2025) | parsed: Key Account Manager @ TradeNest (March 2023 - October 2025)

### case-007 wrapped/finance — 98.3
tags: numeric-dates, missing-summary, wrapped-title-link
fields: identity=100 experience=100 bullets=100 skills=100 educationCerts=83.3 projects=100 summaryTitle=100
name truth="James Carter" parsed="James Carter"
- exp truth: Finance Manager @ Northgate Foods (11/2025 - Present) | parsed: Finance Manager @ Northgate Foods (11/2025 - Present)
- exp truth: Senior Financial Analyst @ CapitalWorks (03/2023 - 10/2025) | parsed: Senior Financial Analyst @ CapitalWorks (03/2023 - 10/2025)
- exp truth: Financial Analyst @ Meridian Bank (08/2022 - 02/2023) | parsed: Financial Analyst @ Meridian Bank (08/2022 - 02/2023)

### case-017 single-column/finance — 98.3
tags: -
fields: identity=100 experience=100 bullets=100 skills=100 educationCerts=83.3 projects=100 summaryTitle=100
name truth="Diego Fernandez" parsed="Diego Fernandez"
- exp truth: Finance Manager @ CapitalWorks (Nov 2025 - Present) | parsed: Finance Manager @ CapitalWorks (Nov 2025 - Present)
- exp truth: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025) | parsed: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025)
