# AVAREN — Oura Recovery Intelligence / Production QA (December 2026)

## Release model
- Feature branch: `feat/oura-recovery-intelligence-qa-20261218`
- Production: **not changed** by this development batch.
- Vercel Git policy: ordinary `feat/**` branches do not deploy. Use a single `release/**` preview after all CI checks pass and source review is complete.
- Never merge solely on unit tests: verify authenticated mobile and desktop flows, then one production release.

## Observed production state before changes
- Production build: READY; `main` release tests green.
- Live Supabase: one connected Oura athlete with auto-sync enabled; zero stored connection errors.
- Oura Cron: 28 successful *job dispatches* and zero failed jobs in the last 48h. Cron success alone does NOT prove provider imports; separate last_daily_sync_at records a completed import.
- Oura history: 3 daily records (3 sleep-score and 3 readiness-score days; 2 activity-score days). No evidence yet of three **prior** readiness days to use as a recent baseline.
- Detailed sleep fields must remain missing when provider response does not contain main sleep details.

## Athlete-facing Recovery Intelligence
- Read-only evidence: Oura three-prior-day readiness average, only when prior days fall within the most recent week; no comparison otherwise.
- Stale/empty/malformed reporting days handled explicitly. No interpolation, gap filling, or medical inference.
- AVAREN self-reported readiness and workout count come from the *current logged-in athlete's existing AVA packet*, not the Oura table and not coach portfolio data. They remain separately labeled.
- No cross-provider average, "recovery %", automatic workout adjustment, or activity double-counting.
- Explicit athlete action prepares an AVA prompt that stays editable until Send. No automatic transfer of wearable readings or silent background prompt injection.
- Oura scores shown with provider/source labels. Older activity values always retain their own date.
- Existing opt-in sync, disconnect, and Delete Oura data behavior must remain unchanged.

## QA gate checklist
1. GitHub: newest branch SHA passes full Vitest suite and production build.
2. Security: authenticated Supabase function still enforces athlete ownership; `anon`/`authenticated` have no direct SELECT on `oura_daily_summaries`, and no direct execute on privileged write/delete/cron RPCs.
3. Server: Oura hourly Cron remains `0 * * * *`; no failed provider syncs after code changes. Existing tokens and saved data remain intact.
4. UI: logged-in iPhone/mobile and desktop Recovery layout; verify spacing and score provenance; no false accuracy claim when Oura is stale or no baseline exists.
5. User consent: open Oura-to-AVA draft, confirm it is editable, not auto-submitted; close without sending and verify no transmitted message.
6. Privacy: confirm coach users cannot trigger a wearable-to-AVA draft; no coach sharing occurs.
7. Import: manual and hourly sync remain functional; delete data disables auto-sync. Disconnect does not erase retained data.
8. QA after enough readings: compare 3-day baseline to Oura, and verify no numerical blending with AVAREN check-in.
9. Visual QA on a single intentional `release/**` preview; then merge once and verify production READY.

## Deliberately deferred
- Oura webhooks, arbitrary notifications, medical diagnoses, automatic training prescriptions, Apple Health ingestion, and coach wearable sharing.
- Per-user contextual model-generated interpretation before the athlete explicitly submits a reviewed prompt.
