# ⚡ ResuCraft AI — NextGen ATS Resume Optimizer

**A free, local-first resume optimization engine that estimates resume-to-job-description match in real time. Gemini AI processing is optional and off until the user opts in.**

🌐 **[Live Demo →](https://resucraftai.vercel.app)**

---

## What it does

ResuCraft AI estimates how well a resume matches a job description using transparent keyword, quantification and action-verb heuristics. It does not reproduce any specific ATS vendor's proprietary ranking:

- **📊 Real-Time Match Estimate** — Section-weighted keyword matching, knockout competency detection, quantification analysis, and action verb scoring.
- **🔍 Keyword Gap Radar** — Instantly identifies which must-have skills from the Job Description are missing from your resume.
- **⚡ Assisted Tailoring** — Suggests evidenced skills and rewrites experience bullets using the **Google XYZ Formula** (*"Accomplished [X] as measured by [Y] by doing [Z]"*). Review every change for truthfulness before applying.
- **✏️ Full Resume Editor** — Edit every section: Personal Details, Summary, Experience, Skills, Projects, Education, and Certifications.
- **🖨️ ATS-Compliant PDF Export** — 5 professional resume templates with live keyword highlighting and A4 print engine.
- **🔒 Local-first** — Local parsing, scoring and PDF export run in your browser. Optional Gemini AI parsing, JD analysis and tailoring send the required resume/JD content to Google only after explicit opt-in.

## Benchmark Personas Included

| Persona | Role | 
|---|---|
| Vishal Aradhya JC | Senior Business Analyst – Retail & E-Commerce Analytics |
| Alex Morgan | Lead Full Stack & Cloud Systems Engineer |
| Dr. Elena Rostova | Senior Machine Learning & Generative AI Engineer |
| Marcus Vance | Principal Technical Product Manager |

## Quick Start

```bash
# Clone the repo
git clone https://github.com/vishalaradhya-12/resucraftAI.git
cd resucraftAI

# Run locally (no npm install needed)
python3 -m http.server 3000

# Open in browser
open http://localhost:3000
```

## Tech Stack

- **No framework** — HTML5, Vanilla ES6+, and CSS3
- **Browser libraries** — PDF.js and Mammoth are loaded from a CDN for local document extraction
- **Optional serverless AI proxy** — Netlify/Vercel functions call Gemini only for opted-in AI requests
- **Env-gated production shell** — Supabase accounts/cloud save, Razorpay ₹99/month Pro and privacy-safe telemetry stay disabled until provider credentials are configured; guest mode remains local-first

## Deploy (Free)

| Platform | Steps |
|---|---|
| **GitHub Pages** | Settings → Pages → Deploy from branch `main` |
| **Netlify** | Connect the repo; `netlify.toml` builds a clean `public/` directory and deploys the function |
| **Vercel** | Connect the repo; `vercel.json` builds `public/` and deploys the API functions. This is the production deployment for accounts/cloud/payments |

## License

MIT License — Free to use, modify, and distribute.

## Privacy and AI mode

AI processing is off by default. Enabling Gemini AI sends the resume/JD text—and rendered page images for visual parsing—needed for that request to Google through a serverless proxy. A user-supplied Gemini key is recorded as user-funded and does not consume the free owner-funded allowance once accounts/payments are enabled. Do not enable AI mode for content you are not permitted to share with Google.

Guest mode is local-first. When Supabase accounts are configured and a user signs in, ResuCraft asks before uploading an existing local resume, JD, saved versions or tracker entries; the sample profile is never uploaded automatically. Cloud records are protected by Supabase Row Level Security. Telemetry, when enabled, records coarse product events, scrubbed client errors and AI usage/cost metadata without resume, JD, chat or cover-letter text.

See `docs/production-shell.md` and `.env.example` for provider setup, AI entitlement defaults, Razorpay webhook configuration and the live-verification checklist. Accounts, cloud save and Pro are not live until those provider steps are completed and tested.

## Production build

```bash
npm run build
npm test
```

The build copies only production assets into `public/`. Tests, scratch files, raw resumes and personal documents are not published.

## New tools

- Transparent Resume–JD Match Estimate with evidence labels and AI change preview/accept-reject.
- Local cover-letter generator and interview preparation questions.
- Saved resume versions and an application tracker, local in guest mode and cloud-synced after sign-in/import approval.
- DOCX export in addition to PDF/print and plain-text copy.
- Lazy-loaded PDF/DOCX readers, keyboard-accessible modals/tabs/accordions and reduced-motion support.

## GenAI layout parser

With explicit Gemini opt-in, ResuCraft builds a layout-aware parsing bundle from PDF, DOCX, ODT, RTF, HTML, JSON, text/markdown and resume images. PDFs contribute extracted text, page-layout blocks/links, rendered pages and, when small enough, the original PDF. Gemini returns a structured schema with parse metadata; ResuCraft scores coverage and runs one repair pass when extraction quality is low. Legacy `.doc` files must be saved as `.docx` or PDF first.
