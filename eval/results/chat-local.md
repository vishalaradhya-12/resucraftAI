# Local chat engine eval (regex ceiling)

Cases: 120 | completion accuracy: **60.8%** | unsafe changes: 0 | routed unknown (to AI): 59

| Intent | Accuracy | Cases | Unsafe |
|---|---:|---:|---:|
| rewrite | 0% | 15 | 0 |
| layout-complaint | 35.7% | 14 | 0 |
| add-remove-entries | 50% | 6 | 0 |
| fix-skills | 60% | 10 | 0 |
| question | 60% | 10 | 0 |
| fix-field | 66.7% | 24 | 0 |
| fix-experience | 66.7% | 9 | 0 |
| fix-project | 66.7% | 3 | 0 |
| compound | 100% | 5 | 0 |
| ambiguous | 100% | 10 | 0 |
| destructive | 100% | 6 | 0 |
| duplicates-undo | 100% | 4 | 0 |
| off-topic | 100% | 4 | 0 |

## Failures (first 40)

- [fix-field expect=set_field got=unknown] "i moved to Hyderabad, update my city" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "linkedin is linkedin.com/in/aaravksharma" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "github username is aarav-dev" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "format my phone number properly" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "mera email change karke aarav9@example.com kar do" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "whatsapp number is 9812345678" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "based in Chennai now" -> I could not work that one out locally, so nothing changed yet.
- [fix-field expect=set_field got=unknown] "capitalize my name properly" -> I could not work that one out locally, so nothing changed yet.
- [fix-skills expect=add_skill got=unknown] "i also know Snowflake, add it" -> I could not work that one out locally, so nothing changed yet.
- [fix-skills expect=add_skill got=unknown] "put Looker in my skills" -> I could not work that one out locally, so nothing changed yet.
- [fix-skills expect=add_skill got=unknown] "add Python and SQL to skills" -> I could not work that one out locally, so nothing changed yet.
- [fix-skills expect=remove_skill got=unknown] "i dont know dbt, remove it" -> I could not work that one out locally, so nothing changed yet.
- [fix-experience expect=experience_dates got=failed] "change Quantia end date to September 2025" -> I could not find "Quantia end date" anywhere in the resume, so nothing changed. Check the spelling, or try "help".
- [fix-experience expect=experience_dates got=unknown] "my current job started in Dec 2025" -> I could not work that one out locally, so nothing changed yet.
- [fix-experience expect=experience_title got=unknown] "i got promoted to Lead Analyst at Northwind Retail" -> I could not work that one out locally, so nothing changed yet.
- [fix-project expect=project_dates got=unknown] "add date Jan 2026 to my project" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "why is my location not showing in the header" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "skills section looks cramped, why" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "why are bullets not aligned" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "company name should come above the bullets" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "education is at the bottom, move it up" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "this template looks old fashioned" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "make it one page please" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "spacing between sections is too much" -> I could not work that one out locally, so nothing changed yet.
- [layout-complaint expect=answer got=unknown] "font is too small to read" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "rewrite my summary to sound more senior" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "make my summary punchier" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "shorten the first bullet" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "make bullets more impactful with metrics" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "rewrite experience for a product analyst role" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "tailor this resume for the JD" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "make it sound less fresher like" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "add action verbs to my bullets" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "summary ko professional bana do" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "write a cover letter for this job" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "improve my resume overall" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "make it ATS friendly" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "rate my resume out of 10" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "what is missing in my resume" -> I could not work that one out locally, so nothing changed yet.
- [rewrite expect=rewrite got=unknown] "suggest better project description" -> I could not work that one out locally, so nothing changed yet.