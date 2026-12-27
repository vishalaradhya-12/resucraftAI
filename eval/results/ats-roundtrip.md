# Classic ATS render -> text -> reparse round-trip

Cases: 80 | seed 20261223 | generated 2026-12-27T11:12:14.156Z

**Composite mean 99.4 | median 99.7 | min 95.1 | max 99.9**
>=90: 100% | <80: 0% | hard failures: 0 across 0 cases

## By layout

| Layout | Mean | Min | Cases |
|---|---:|---:|---:|
| classic-ats-roundtrip | 99.4 | 95.1 | 80 |

## By field (0-100)

| Field | Mean |
|---|---:|
| educationCerts | 98.1 |
| summaryTitle | 98.2 |
| bullets | 98.9 |
| identity | 99.7 |
| projects | 99.8 |
| experience | 100 |
| skills | 100 |

## Worst 10 cases

### case-060 classic-ats-roundtrip/executive — 95.1
tags: same-title-roles, table-rows
fields: identity=95 experience=100 bullets=100 skills=100 educationCerts=78.8 projects=80 summaryTitle=100
name truth="Grace Mbeki" parsed="Grace Mbeki"
- exp truth: VP of Engineering @ Orion Telecom (November 2025 - Present) | parsed: VP of Engineering @ Orion Telecom (November 2025 - Present)
- exp truth: VP of Engineering @ Meridian Bank (March 2023 - October 2025) | parsed: VP of Engineering @ Meridian Bank (March 2023 - October 2025)

### case-007 classic-ats-roundtrip/finance — 97
tags: numeric-dates, missing-summary, wrapped-title-link
fields: identity=95 experience=100 bullets=100 skills=100 educationCerts=77.8 projects=100 summaryTitle=100
name truth="James Carter" parsed="James Carter"
- exp truth: Finance Manager @ Northgate Foods (11/2025 - Present) | parsed: Finance Manager @ Northgate Foods (11/2025 - Present)
- exp truth: Senior Financial Analyst @ CapitalWorks (03/2023 - 10/2025) | parsed: Senior Financial Analyst @ CapitalWorks (03/2023 - 10/2025)
- exp truth: Financial Analyst @ Meridian Bank (08/2022 - 02/2023) | parsed: Financial Analyst @ Meridian Bank (08/2022 - 02/2023)

### case-017 classic-ats-roundtrip/finance — 97
tags: -
fields: identity=95 experience=100 bullets=100 skills=100 educationCerts=77.8 projects=100 summaryTitle=100
name truth="Diego Fernandez" parsed="Diego Fernandez"
- exp truth: Finance Manager @ CapitalWorks (Nov 2025 - Present) | parsed: Finance Manager @ CapitalWorks (Nov 2025 - Present)
- exp truth: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025) | parsed: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025)

### case-047 classic-ats-roundtrip/finance — 97
tags: numeric-dates, missing-summary, wrapped-title-link
fields: identity=95 experience=100 bullets=100 skills=100 educationCerts=77.8 projects=100 summaryTitle=100
name truth="James Carter" parsed="James Carter"
- exp truth: Finance Manager @ Northgate Foods (11/2025 - Present) | parsed: Finance Manager @ Northgate Foods (11/2025 - Present)
- exp truth: Senior Financial Analyst @ Harbour Insurance (03/2023 - 10/2025) | parsed: Senior Financial Analyst @ Harbour Insurance (03/2023 - 10/2025)

### case-057 classic-ats-roundtrip/finance — 97
tags: numeric-dates
fields: identity=95 experience=100 bullets=100 skills=100 educationCerts=77.8 projects=100 summaryTitle=100
name truth="Diego Fernandez" parsed="Diego Fernandez"
- exp truth: Finance Manager @ CapitalWorks (11/2025 - Present) | parsed: Finance Manager @ CapitalWorks (11/2025 - Present)
- exp truth: Senior Financial Analyst @ Harbour Insurance (03/2023 - 10/2025) | parsed: Senior Financial Analyst @ Harbour Insurance (03/2023 - 10/2025)

### case-027 classic-ats-roundtrip/finance — 97.8
tags: promotion-same-company, missing-projects, skill-bars, decorative-headings
fields: identity=100 experience=100 bullets=100 skills=100 educationCerts=77.8 projects=100 summaryTitle=100
name truth="James Carter" parsed="James Carter"
- exp truth: Finance Manager @ Meridian Bank (Nov 2025 - Present) | parsed: Finance Manager @ Meridian Bank (Nov 2025 - Present)
- exp truth: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025) | parsed: Senior Financial Analyst @ Meridian Bank (Mar 2023 - Oct 2025)

### case-067 classic-ats-roundtrip/finance — 97.8
tags: same-title-roles, missing-projects, skill-bars, decorative-headings
fields: identity=100 experience=100 bullets=100 skills=100 educationCerts=77.8 projects=100 summaryTitle=100
name truth="James Carter" parsed="James Carter"
- exp truth: Financial Analyst @ CapitalWorks (Nov 2025 - Present) | parsed: Financial Analyst @ CapitalWorks (Nov 2025 - Present)
- exp truth: Financial Analyst @ Northgate Foods (Mar 2023 - Oct 2025) | parsed: Financial Analyst @ Northgate Foods (Mar 2023 - Oct 2025)
- exp truth: Financial Analyst @ Harbour Insurance (Aug 2022 - Feb 2023) | parsed: Financial Analyst @ Harbour Insurance (Aug 2022 - Feb 2023)

### case-026 classic-ats-roundtrip/designer — 99.2
tags: sidebar-interleaved-text
fields: identity=100 experience=100 bullets=96.7 skills=100 educationCerts=100 projects=100 summaryTitle=97.7
name truth="Ananya Iyer" parsed="Ananya Iyer"
- exp truth: Design Lead @ Lumen Health (November 2025 - Present) | parsed: Design Lead @ Lumen Health (November 2025 - Present)
- exp truth: Senior UX Designer @ Craftly (March 2023 - October 2025) | parsed: Senior UX Designer @ Craftly (March 2023 - October 2025)

### case-035 classic-ats-roundtrip/sales — 99.2
tags: missing-projects, skill-bars, decorative-headings
fields: identity=100 experience=100 bullets=96.7 skills=100 educationCerts=100 projects=100 summaryTitle=97.8
name truth="Oliver Bennett" parsed="Oliver Bennett"
- exp truth: Regional Sales Lead @ BluePeak Insurance (Nov 2025 - Present) | parsed: Regional Sales Lead @ BluePeak Insurance (Nov 2025 - Present)
- exp truth: Key Account Manager @ Vertex Consumer Goods (Mar 2023 - Oct 2025) | parsed: Key Account Manager @ Vertex Consumer Goods (Mar 2023 - Oct 2025)

### case-036 classic-ats-roundtrip/designer — 99.2
tags: numeric-dates, table-rows
fields: identity=100 experience=100 bullets=96.7 skills=100 educationCerts=100 projects=100 summaryTitle=97.8
name truth="Chloe Dubois" parsed="Chloe Dubois"
- exp truth: Design Lead @ Craftly (11/2025 - Present) | parsed: Design Lead @ Craftly (11/2025 - Present)
- exp truth: Senior UX Designer @ AppForge (03/2023 - 10/2025) | parsed: Senior UX Designer @ AppForge (03/2023 - 10/2025)
