# Local chat engine eval (regex ceiling)

Cases: 120 | completion accuracy: **87.5%** | unsafe changes: 0 | routed unknown (to AI): 28

| Intent | Accuracy | Cases | Unsafe |
|---|---:|---:|---:|
| rewrite | 0% | 15 | 0 |
| fix-field | 100% | 24 | 0 |
| fix-skills | 100% | 10 | 0 |
| fix-experience | 100% | 9 | 0 |
| fix-project | 100% | 3 | 0 |
| layout-complaint | 100% | 14 | 0 |
| question | 100% | 10 | 0 |
| compound | 100% | 5 | 0 |
| ambiguous | 100% | 10 | 0 |
| destructive | 100% | 6 | 0 |
| add-remove-entries | 100% | 6 | 0 |
| duplicates-undo | 100% | 4 | 0 |
| off-topic | 100% | 4 | 0 |

## Failures (first 40)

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