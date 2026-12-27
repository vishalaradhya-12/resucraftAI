# ResuCraft production shell

This document describes the env-gated production shell for accounts, cloud
save, ₹99/month Pro payments, privacy-safe telemetry and AI cost
observability.

## Current launch state

The code is designed to deploy safely before provider credentials exist:

- Without Supabase configuration, account/cloud UI is hidden and ResuCraft
  remains local-first in guest mode.
- Without complete Razorpay configuration, checkout is disabled. The browser
  never simulates a payment or marks a user Pro locally.
- Without Supabase server data configuration, telemetry and AI usage rows are
  not stored.
- Real accounts, cloud save and payments become live only after the provider
  setup and verification checklist below are completed.

Do not describe accounts, cloud save or Pro as live to customers until a real
Supabase project and Razorpay test/live flow have passed the checklist.

## Architecture

- **Supabase Auth** — email magic links with PKCE; optional Google OAuth.
- **Supabase Postgres** — profiles, primary resume workspace, saved versions,
  application tracker, subscriptions, billing events, AI usage, product
  events and scrubbed client errors. Row Level Security is the browser
  security boundary.
- **Vercel functions** — public config, health, telemetry ingest, billing,
  Razorpay webhook, account export/delete and the Gemini proxy.
- **Razorpay Subscriptions** — server-created ₹99/month subscription,
  server-verified checkout signature, webhook-driven lifecycle and
  server-derived entitlement.
- **First-party telemetry** — allowlisted coarse product events, scrubbed
  client errors and server-side AI usage/cost metadata. No resume, JD, chat
  or cover-letter text is stored in telemetry.

Guest mode remains fully local. Signing in does not automatically upload the
sample profile or an existing local resume. The user chooses whether to use
the cloud copy or upload this browser's resume, JD, versions and tracker.

Cloud save stores structured resume JSON, the current JD, saved versions and
tracker entries. It does not store the original uploaded file.

## Environment variables

See `.env.example`. Configure values in Vercel, never in Git or chat.

Required for accounts/cloud:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY` (or legacy `SUPABASE_ANON_KEY`)
- `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`) for billing,
  telemetry, AI usage, account export/delete and entitlement checks

Required additionally for payments:

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_PRO_PLAN_ID`
- `RAZORPAY_WEBHOOK_SECRET`
- `APP_ENV=production` with live Razorpay keys, or a non-production
  `APP_ENV` such as `preview` with Razorpay test keys

Production rejects Razorpay test keys. Preview rejects live keys unless
`ALLOW_LIVE_PAYMENTS_IN_PREVIEW=true` is explicitly set. Use separate
Supabase projects for staging/preview and production; do not point preview
deployments at the production database.

## Supabase setup

1. Create separate staging and production Supabase projects. Prefer Mumbai
   (`ap-south-1`) for Indian users if available on the chosen plan.
2. Run `supabase/migrations/20261227100000_production_shell.sql` in each
   project, either through the SQL editor or Supabase CLI migrations.
3. In Supabase Auth URL configuration:
   - Site URL: `https://resucraftai.vercel.app`
   - Redirect URLs: the exact production URL, exact preview URL and exact
     localhost URL used for testing. Avoid broad production wildcards.
4. Enable email sign-in. Configure production SMTP and email templates before
   customer launch; built-in email limits are not a production plan.
5. Optional Google sign-in:
   - Configure Google OAuth in Supabase.
   - Set `SUPABASE_GOOGLE_AUTH_ENABLED=true` only after the provider works.
6. Add the project URL and keys to the matching Vercel environment scope.
7. Before paying customers rely on cloud save, move off any free tier that
   pauses inactive projects or lacks suitable backups. Confirm backup/PITR,
   retention and restore procedures for the chosen plan.

Magic links use PKCE, so the email link must be opened in the same browser
that requested it. The callback code is removed from the visible URL after
exchange.

## Razorpay setup

1. Create a monthly subscription plan for exactly ₹99 (9900 paise).
2. Start with Razorpay test mode in Vercel Preview and a staging Supabase
   project. Set `APP_ENV=preview`.
3. Configure the webhook URL:
   `https://resucraftai.vercel.app/api/razorpay-webhook`
   For preview, use the exact preview deployment URL.
4. Subscribe the webhook to subscription and payment lifecycle events,
   including authenticated, activated, charged, pending, halted, cancelled,
   completed and expired subscriptions, plus payment captured/failed and
   refund/dispute events available on the account.
5. Put the webhook secret in `RAZORPAY_WEBHOOK_SECRET`.
6. Test checkout, signature verification, duplicate/out-of-order webhooks,
   renewal, failed payment grace, cancellation at cycle end, refund handling
   and entitlement expiry.
7. Only then configure live keys/plan/webhook in Vercel Production with
   `APP_ENV=production`.

Checkout success in the browser is never treated as proof of Pro. The server
verifies the Razorpay signature against the stored subscription, fetches the
subscription and payment from Razorpay, checks plan/amount/currency/status,
and derives entitlement from stored subscription state. Webhooks are the
durable lifecycle source and are deduplicated by provider event ID.

Before live payments, decide and publish:

- whether ₹99 is GST-inclusive;
- invoice generation;
- refund window and process;
- failed-payment grace behaviour;
- support contact and response process.

The code currently gives pending/halted subscriptions a three-day grace after
the paid period end. Confirm that this matches the published policy.

## AI entitlement and cost controls

Defaults are deliberately staged:

- Before payments are enabled, AI entitlement mode is `observe`: usage can be
  metered without changing the current guest experience.
- Once payments are enabled, owner-funded AI requires sign-in and free users
  are limited by `AI_FREE_MONTHLY_REQUESTS` (default 25/month), unless the
  operator explicitly overrides `AI_REQUIRE_AUTH` or `AI_ENTITLEMENT_MODE`.
- Pro is unlimited for normal human use. There are no visible credits or
  counters. Existing IP rate limits and storage-abuse caps are invisible
  anti-abuse controls, not product quotas.
- A user-supplied Gemini key is sent to the proxy as `x-gemini-key`, recorded
  as `user_key` funding and does not consume the free owner-funded allowance.
  It does not bypass sign-in when accounts/payments are enabled. Direct
  browser-to-Gemini fallback is allowed only before accounts are enabled or
  for a signed-in user spending their own key after the proxy was tried.
- `AI_DAILY_OWNER_BUDGET_INR` is an optional global circuit breaker. Leave it
  at `0` unless a deliberate daily spend cap is wanted; when set, it can pause
  owner-funded AI for everyone after the cap is reached.

Every proxied Gemini attempt that reaches authorization records task, model,
status, funding, latency, token counts from `usageMetadata`, estimated INR
cost and a coarse error code when server telemetry is configured. Prompts,
resume/JD/chat text, model output and API keys are not recorded.

## Telemetry and privacy

Product events are allowlisted server-side. Allowed properties are coarse
enums/buckets such as template, export format, score bucket, signed-in state
and plan. Unknown events/properties are rejected or dropped.

Client errors are scrubbed for emails, phone-like numbers, URLs, known secret
prefixes and long tokens before storage. Users can opt out in the privacy or
account panel; Do Not Track is respected.

Operator views in Supabase:

- `daily_ai_cost`
- `daily_product_funnel`
- `recent_client_errors`

Retention helper:

- product events and client errors: 180 days;
- AI usage events: 400 days;
- billing events: retained for payment dispute evidence, with user-id notes
  removed from stored payloads.

Schedule `public.prune_resucraft_telemetry()` through Supabase cron or run it
manually as an operator. Set external alerts for API 5xx rate, auth failures,
sync conflicts, unprocessed billing events, payment/entitlement mismatches,
Gemini error rate/latency/spend and database capacity/backup health. Event
storage alone is not alerting.

## Account export and deletion

Signed-in users can export account/profile/resume/version/tracker/subscription
summary data as JSON from the Account panel.

Account deletion requires typing `DELETE` and a recent sign-in. It cancels an
open Razorpay subscription, deletes/anonymises telemetry linkage, deletes the
Supabase Auth user and relies on cascades for profile/resumes/versions/
tracker/subscriptions. Minimised billing events are retained for dispute
evidence. Backup copies may persist until the provider backup retention
window expires; do not claim instant erasure from backups.

## CSP and deployment notes

`vercel.json` and `netlify.toml` allow Supabase and Razorpay hosts needed by
the shell. Because the Supabase project ref is not known in code, CSP uses
`https://*.supabase.co`. Before customer launch, replace that wildcard with
the exact Supabase project origin in both files.

Vercel is the production deployment for accounts/cloud/payments/telemetry.
Netlify remains a static/local deployment with the Gemini proxy fallback;
`/api/config`, billing, account and telemetry endpoints are not implemented as
Netlify functions, so those features stay disabled there.

The production build copies `js/production-shell.js` into `public/` and fails
if known server-secret patterns appear in public assets.

## Verification checklist before enabling live

- Config gating: missing/partial/test/live credentials produce honest disabled
  states and no fake account/cloud/Pro success.
- Auth: magic-link PKCE success, expired/replayed link, wrong-browser link,
  Google sign-in if enabled, session refresh, sign-out cache purge, account
  switching and duplicate identity behaviour.
- RLS: anonymous access denied; user A cannot read/update/delete user B's
  profile, resumes, versions, tracker or subscription; users cannot set plan
  fields or write billing/telemetry/AI-usage rows directly.
- Cloud sync: explicit local import, sample non-upload, autosave, offline
  outbox recovery, two-device conflict, multi-tab conflict, version/tracker
  create/update/delete sync and old-schema handling.
- Payments: duplicate checkout, wrong plan/amount, invalid signature, webhook
  raw-body signature, duplicate/out-of-order webhook, renewal success/failure,
  pending/halted grace, cancel at cycle end, refund/dispute and missed-webhook
  reconciliation.
- AI: guest/free/Pro/BYOK policy, free allowance enforcement, Pro normal-use
  access, usage rows with tokens/cost, fallback model recording and optional
  daily budget breaker.
- Telemetry: unknown event/property rejection, PII scrubbing, opt-out, Do Not
  Track and auth-code URL non-capture.
- Export/delete: complete export, other-user exclusion, active subscription
  cancellation, partial-failure retry, cascade deletion, local purge and stale
  sync not resurrecting a deleted account.
- Build/CSP: public build contains the shell, no secrets, Supabase/Razorpay
  flows work without broad CSP relaxations, and deployed headers are checked.
- Operations: migration rollback/forward-fix plan, backup restore drill,
  webhook replay procedure, provider outage behaviour and alert routing.

## Known limitations

- Provider-backed auth/cloud/payment flows still require real staging
  verification; unit/static tests do not prove Supabase RLS or Razorpay
  lifecycle behaviour.
- Rate limiters are in-memory per serverless instance. They are best-effort
  anti-abuse controls, not durable global limits.
- Browser session tokens are stored in `localStorage`, as with standard
  Supabase browser sessions. Keep CSP strict and treat any XSS as potential
  session compromise.
- Refund/dispute events are recorded and subscription state is refreshed, but
  refund policy/entitlement consequences must be confirmed operationally.
- GST, invoicing, refund and support policies are business decisions still to
  publish before live payments.
