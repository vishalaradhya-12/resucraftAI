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

## Production model routing (quality-first)

| Task | Primary | Thinking | Fallback order (disclosed in metadata/UI) |
|---|---|---|---|
| Parse / deep parse / repair | `gemini-4-carbon` | HIGH | Carbon → Neon HIGH → Helium HIGH → 3.8 Flash HIGH → 3.5 Flash-Lite MINIMAL |
| Tailor / JD / chat / cover | `gemini-4-neon` | HIGH | Neon → Helium HIGH → 3.8 Flash HIGH → 3.5 Flash-Lite MINIMAL |

Carbon is deliberate and strongest, so it owns extraction where latency is
acceptable. Neon is the interactive quality tier: still HIGH thinking, but
chosen to avoid making chat feel like a batch job. No primary path uses
MINIMAL or a zero thinking budget. Fallbacks happen only on quota /
model-unavailable / transient upstream errors; auth and malformed-request
errors surface. Every AI response carries `usedModel`, `thinkingLevel`, and
`fallbackReason`; parse badges and chat replies surface the actual model.

Server env overrides (allowlist-validated; invalid values are ignored and
reported by the resolver in tests):

```bash
RESUCRAFT_MODEL_PARSE=gemini-helium   # pin cheaper / free-tier parse model
RESUCRAFT_MODEL_CHAT=gemini-helium    # pin cheaper / free-tier interactive model
RESUCRAFT_THINKING=HIGH               # MINIMAL|LOW|MEDIUM|HIGH|XHIGH, clamped per model
```

A pinned model starts the fallback chain at its own position, so pinning
Helium cannot fall "up" into paid Carbon/Neon. Carbon max thinking is HIGH;
Neon/Helium support XHIGH; Flash-Lite is MINIMAL-only last resort.

Costs (Dec 2026 list, typical parse ~8k input / ~2.5k visible output plus
thinking): Carbon $4/$20 per 1M ≈ ₹13/parse, Neon $3/$15 ≈ ₹10,
Helium $1.50/$7.50 ≈ ₹5. A typical full session (Carbon parse + Neon tailor
+ 10 Neon chats + cover) is roughly ₹35–45, versus the earlier ~₹5
Flash-minimal estimate. **Carbon and Neon have no free tier — a paid Gemini
key is required.** Helium has a free tier and is the pin for free-tier use.

Timeouts: parse budget 115s server / 125s client, interactive 90s server /
95s client, `vercel.json` function `maxDuration` 180. Netlify function time
limits depend on plan and may cap below the parse budget; verify the deployed
plan limit before promising Carbon latency there.

## AI bake-off (paid, approval required)

```bash
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-4-carbon --thinking high
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-4-neon --thinking high
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-helium --thinking high
GEMINI_API_KEY=... node eval/run.js --mode ai --model gemini-3-flash-preview --thinking minimal
```

Without `GEMINI_API_KEY` the runner refuses and prints the matrix with
estimated cost (~$0.012-$0.144/case, ~$0.96-$11.52 per 80-case arm; thinking
tokens vary). Arms: carbon-high (production parse), neon-high, helium-high,
and flash-minimal as the legacy baseline. Add verifier/repair-pass arms as
separate modes before concluding; compare mean, min, hard failures, latency
and cost/case together.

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
