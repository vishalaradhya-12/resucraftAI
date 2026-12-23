# Classic ATS render -> text -> reparse round-trip

Cases: 80 | seed 20261223 | generated 2026-12-23T14:42:49.928Z

**Composite mean 90.3 | median 93.4 | min 55.4 | max 99.8**
>=90: 76.3% | <80: 7.5% | hard failures: 8 across 5 cases

## By layout

| Layout | Mean | Min | Cases |
|---|---:|---:|---:|
| classic-ats-roundtrip | 90.3 | 55.4 | 80 |

## By field (0-100)

| Field | Mean |
|---|---:|
| projects | 53.8 |
| educationCerts | 87.5 |
| experience | 88.3 |
| bullets | 96.5 |
| summaryTitle | 98.1 |
| skills | 99.1 |
| identity | 100 |

## Worst 10 cases

### case-004 classic-ats-roundtrip/teacher — 55.4
tags: numeric-dates, same-title-roles, table-rows
fields: identity=100 experience=11.1 bullets=33.3 skills=100 educationCerts=94.4 projects=40 summaryTitle=50
hard: role dropped: Mathematics Teacher at Riverbend Academy; role dropped: Mathematics Teacher at St Thomas School; roles merged into one entry
name truth="Sneha Reddy" parsed="Sneha Reddy"
- exp truth: Mathematics Teacher @ Bright Minds Institute (11/2025 - Present) | parsed: Riverbend Academy @ Mathematics Teacher (2025 - Present)
- exp truth: Mathematics Teacher @ Riverbend Academy (03/2023 - 10/2025) | parsed: (dropped)
- exp truth: Mathematics Teacher @ St Thomas School (08/2022 - 02/2023) | parsed: (dropped)

### case-074 classic-ats-roundtrip/teacher — 60.3
tags: numeric-dates, same-title-roles, sidebar-interleaved-text
fields: identity=100 experience=16.7 bullets=50 skills=100 educationCerts=96.7 projects=40 summaryTitle=50
hard: role dropped: Mathematics Teacher at Bright Minds Institute; roles merged into one entry
name truth="Maria Garcia" parsed="Maria Garcia"
- exp truth: Mathematics Teacher @ Greenfield High School (11/2025 - Present) | parsed: Greenfield High School @ Mathematics Teacher (2025 - Present)
- exp truth: Mathematics Teacher @ Bright Minds Institute (03/2023 - 10/2025) | parsed: (dropped)

### case-063 classic-ats-roundtrip/nurse — 68.4
tags: numeric-dates, missing-summary, wrapped-title-link
fields: identity=100 experience=50 bullets=45.7 skills=100 educationCerts=77.8 projects=40 summaryTitle=100
hard: role dropped: Senior Staff Nurse at St Mary General Hospital
name truth="Arjun Patel" parsed="Arjun Patel"
- exp truth: Nurse Team Lead @ Sunrise Medical Centre (11/2025 - Present) | parsed: Nurse Team Lead @ Sunrise Medical Centre (11/2025 - Present)
- exp truth: Senior Staff Nurse @ St Mary General Hospital (03/2023 - 10/2025) | parsed: (dropped)
- extra exp: Professional Role @ 

### case-053 classic-ats-roundtrip/nurse — 68.6
tags: same-title-roles, missing-certifications, labelled-contact
fields: identity=100 experience=50 bullets=46.7 skills=100 educationCerts=77.8 projects=40 summaryTitle=100
hard: role dropped: Registered Nurse at St Mary General Hospital
name truth="Kenji Tanaka" parsed="Kenji Tanaka"
- exp truth: Registered Nurse @ CityCare Clinics (November 2025 - Present) | parsed: Registered Nurse @ CityCare Clinics (November 2025 - Present)
- exp truth: Registered Nurse @ St Mary General Hospital (March 2023 - October 2025) | parsed: (dropped)
- extra exp: Professional Role @ 

### case-014 classic-ats-roundtrip/teacher — 71.2
tags: shuffled-sections, synonym-headings
fields: identity=100 experience=50 bullets=47.1 skills=100 educationCerts=79.2 projects=64 summaryTitle=100
hard: role dropped: Senior Teacher at Bright Minds Institute
name truth="Maria Garcia" parsed="Maria Garcia"
- exp truth: Head of Department @ St Thomas School (November 2025 - Present) | parsed: Head of Department @ St Thomas School (November 2025 - Present)
- exp truth: Senior Teacher @ Bright Minds Institute (March 2023 - October 2025) | parsed: (dropped)
- extra exp: Professional Role @ 

### case-060 classic-ats-roundtrip/executive — 73.2
tags: same-title-roles, table-rows
fields: identity=100 experience=33.3 bullets=100 skills=90.9 educationCerts=97.6 projects=40 summaryTitle=50
name truth="Grace Mbeki" parsed="Grace Mbeki"
- exp truth: VP of Engineering @ Orion Telecom (November 2025 - Present) | parsed: Orion Telecom @ VP of Engineering (November 2025 - Present)
- exp truth: VP of Engineering @ Meridian Bank (March 2023 - October 2025) | parsed: Meridian Bank @ VP of Engineering (March 2023 - October 2025)
- missing skills: p l management

### case-040 classic-ats-roundtrip/executive — 81.1
tags: numeric-dates
fields: identity=100 experience=55.6 bullets=100 skills=90.9 educationCerts=95.8 projects=40 summaryTitle=100
name truth="Grace Mbeki" parsed="Grace Mbeki"
- exp truth: Director of Product @ Cloudhaven (11/2025 - Present) | parsed: Director of Product @ Cloudhaven (2025 - Present)
- exp truth: Chief Operating Officer @ Apex Manufacturing (03/2023 - 10/2025) | parsed: Chief Operating Officer @ Apex Manufacturing ()
- exp truth: VP of Engineering @ Orion Telecom (08/2022 - 02/2023) | parsed: Orion Telecom @ VP of Engineering ()
- missing skills: p l management

### case-023 classic-ats-roundtrip/nurse — 81.3
tags: numeric-dates, missing-summary, wrapped-title-link
fields: identity=100 experience=50 bullets=100 skills=100 educationCerts=98.1 projects=40 summaryTitle=100
name truth="Arjun Patel" parsed="Arjun Patel"
- exp truth: Nurse Team Lead @ St Mary General Hospital (11/2025 - Present) | parsed: Nurse Team Lead @ St Mary General Hospital (2025 - Present)
- exp truth: Senior Staff Nurse @ Sunrise Medical Centre (03/2023 - 10/2025) | parsed: Sunrise Medical Centre @ Senior Staff Nurse ()

### case-034 classic-ats-roundtrip/teacher — 82.3
tags: promotion-same-company, sidebar-interleaved-text
fields: identity=100 experience=55.6 bullets=100 skills=100 educationCerts=94.4 projects=40 summaryTitle=100
name truth="Maria Garcia" parsed="Maria Garcia"
- exp truth: Head of Department @ Greenfield High School (Nov 2025 - Present) | parsed: Head of Department @ Greenfield High School (Nov 2025 - Present)
- exp truth: Senior Teacher @ Greenfield High School (Mar 2023 - Oct 2025) | parsed: Greenfield High School @ Senior Teacher (Mar 2023 - Oct 2025)
- exp truth: Mathematics Teacher @ Bright Minds Institute (Aug 2022 - Feb 2023) | parsed: Bright Minds Institute @ Mathematics Teacher (Aug 2022 - Feb 2023)

### case-064 classic-ats-roundtrip/teacher — 82.3
tags: -
fields: identity=100 experience=55.6 bullets=100 skills=100 educationCerts=94.4 projects=40 summaryTitle=100
name truth="Sneha Reddy" parsed="Sneha Reddy"
- exp truth: Head of Department @ Greenfield High School (Nov 2025 - Present) | parsed: Head of Department @ Greenfield High School (Nov 2025 - Present)
- exp truth: Senior Teacher @ Riverbend Academy (Mar 2023 - Oct 2025) | parsed: Riverbend Academy @ Senior Teacher (Mar 2023 - Oct 2025)
- exp truth: Mathematics Teacher @ St Thomas School (Aug 2022 - Feb 2023) | parsed: St Thomas School @ Mathematics Teacher (Aug 2022 - Feb 2023)
