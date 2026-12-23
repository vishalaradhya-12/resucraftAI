# ResuCraft quality benchmark (Phase 1)

Purpose: replace complaint-by-complaint patching with measured quality.
Every parser/prompt/template/chat change must move these numbers; a drop of
more than 2 points mean composite is a regression.

This directory is **not** part of the production build
(`scripts/build-public.js` copies an explicit asset list that excludes `eval/`).

## Run

```bash
node eval/run.js --mode local     # parser baseline -> results/baseline-local.{json,md}
node eval/run.js --mode chat      # local chat ceiling -> results/chat-local.{json,md}
node eval/run.js --mode ats       # Classic ATS render->text->reparse round-trip
node eval/run.js --mode all       # all three
node eval/run.js --mode local --seed 42 --count 160   # bigger/other dataset
```

Dataset: 80 seeded synthetic resumes (10 professions x 8 layouts), generated
from ground-truth JSON so source and expected output cannot drift. No real
personal data. Layouts: single-column, two-column (interleaved extraction),
Canva-like (decorative headings, skill bars, icons), table-like,
header-labels, shuffled/synonym headings, wrapped titles/links,
minimal/missing sections. Orthogonal variation: same-title roles, promotions,
numeric/full date formats, bullet symbols, skill formats, missing
summary/projects/certifications, GPA/year variants.

## Scoring

Field-level precision/recall/F1, weighted composite 0-100:
identity/contact 15, experience structure 25, bullets (attachment-aware) 20,
skills 15, education+certifications 10, projects 10, summary/title 5.
Hard failures (counted regardless of score): invented employer/date/metric/
email/phone, merged roles, wrong name, dropped section present in truth.
Reports include mean/median/min, % >=90, % <80, breakdown by layout and
field, and worst 10 cases with diffs.

Chat eval: 120 messy instructions across fix-field, skills, experience,
project, layout complaints, rewrites, questions, compounds, ambiguous,
destructive, add/remove entries, duplicates/undo, off-topic. Completion
accuracy is scored separately from safety (wrong changes). Rewrite/layout
intents are expected to route to AI; local unknown there measures the regex
ceiling, not a safety failure.

ATS round-trip: renders Classic ATS HTML from ground truth, extracts text in
DOM order (list items get bullet glyphs, as a PDF text layer would), re-parses
locally, scores field survival. This measures template parseability, not
visual quality. It is a proxy: real PDF export must also be checked.

## AI bake-off (paid, approval required)

```bash
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-3-flash-preview --thinking minimal
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-3-flash-preview --thinking medium
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-3.5-flash-lite --thinking minimal
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-3.8-flash --thinking medium
```

Without `GEMINI_API_KEY` the runner refuses and prints the matrix with
estimated cost (~$0.01-0.035/case, ~$0.72-$2.80 per 80-case arm at Dec 2026
Flash pricing; thinking tokens vary). Arms to compare: current production
(flash, minimal thinking) vs flash with real thinking vs flash-lite vs
stronger model. Add verifier/repair-pass arms as separate modes before
concluding; compare mean, min, hard failures and cost/case together.

Note: AI mode currently sends extracted text only. Before drawing conclusions
about production AI quality, extend it to send layout blocks + page images
like `parseFileWithGenAI` does, and score the production prompt/schema.

## Quality gates

- AI parse target: mean >= 95, min >= 85, zero hard failures.
- Local parse: baseline recorded in `results/baseline-local.md`; it is a
  fallback, not the product. No layout family should sit below 80 mean.
- ATS round-trip target: mean >= 95, zero merged/dropped roles.
- Chat target (AI-first): >= 95% completion on this set, zero unsafe changes;
  local-only score is the ceiling that justifies AI routing.

## Adding cases

- New layout/profession variation: extend `generate.js` (keep it seeded and
  generated-from-truth; never hand-write expected output separately).
- New chat phrasings: append to `chat-dataset.js` with intent + expected
  operation/behaviour. Add whole intent families, not single complaints.
- Real resumes: only with owner consent, anonymised, as ground-truth JSON
  plus extracted bundle; never commit raw personal documents.
