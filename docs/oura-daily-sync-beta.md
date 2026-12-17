# AVAREN Oura daily sync — controlled preview

Implementation: Supabase function `oura-daily`, with a 14-calendar-day rolling import from Oura API v2. This is intentionally a **manual, athlete-initiated beta**; no periodic jobs or coach/AVA sharing are enabled.

## Data sources and provenance
- Official Oura v2 endpoints: `daily_sleep`, `daily_readiness`, and `daily_activity`, all within the `daily` OAuth scope.
- Imported summary fields: sleep score, Oura readiness score, activity score, steps, and active calories.
- Oura's daily sleep score is **not sleep duration**. Do not infer minutes of sleep from it. Sleep duration, HRV and resting heart rate require separate validated endpoints and permissions and are not represented by these three daily score endpoints.
- Oura readiness is a *provider score*, never AVAREN's subjective readiness; neither the daily check-in nor training logs are written to.
- The provider's calendar `day` and document ID are retained in the server-only schema for idempotence and provenance. No double-counting with future Apple Health sources.

## Privacy and access
- Table `oura_daily_summaries`: forced RLS and no grants to `anon` or `authenticated`, accessible only by service-role code.
- The browser can request only its own `history`, `sync`, or `delete_data` using a validated Supabase bearer token.
- Do not surface OAuth tokens, encrypted tokens, other athletes' records, raw provider responses or service keys in frontend messages.
- `oura_store_daily_summaries` and `oura_delete_daily_summaries` are service-role-only DB functions; sync checks connection version and deletion epoch under row locks to prevent late writes after disconnect/reconnect or data deletion.
- Disconnect and deletion are separate: users can retain and view their imported Oura measurements after disconnect, or explicitly delete all of them. No connection is required to delete imported measurements.
- Explicit manual sync is required; disabling Oura authorization must not prevent reading or deleting pre-existing data.
- No Oura data is forwarded to AVA, coaches, or third-party analytics in this phase. An explicit athlete consent and architecture review is required before making this data available to AVA or coaching surfaces.

## Reliability
- Fetch three provider endpoints sequentially with fixed allowlisted hostname, a short timeout, and capped pagination.
- Do not write partial data if any provider endpoint fails.
- Only save documented bounded numeric fields and valid Oura IDs/reporting dates.
- The separate `oura-connection` refresh action rotates token with optimistic version/lease before sync. Unknown refresh outcomes require reconnection.
- Repeated imports upsert same athlete/date instead of duplicating daily measurements. Null provider values do not overwrite an already valid stored value.
- Data may lag until the wearer opens/syncs their Oura mobile app.

## QA and release gates
1. Unit tests for merge, missing data, malformed dates, invalid scores, and API envelope.
2. Verify Supabase JWT enforcement on `oura-daily` and restricted DB/RPC privileges.
3. Full GitHub workflow and Vercel preview build for exact final commit.
4. Open branch-specific AVAREN preview, sign in as the connected athlete, choose Profile → Recovery → Sync Oura data.
5. Verify actual provider counts and score values with the Oura app. Re-run to confirm idempotence.
6. Delete imported data and verify the athlete's history is empty; re-sync only on deliberate user action.
7. Do not merge to public frontend before the controlled manual import, regression tests and owner review pass.

## Future
- Optional automated daily sync with explicit opt-in and retry-safe token rotation.
- Additional valid data types (sleep duration/HRV) with least-privilege scope review.
- Read-only AVA context strictly opt-in, provenance marked, no autonomous workout modifications.
- Coach sharing only after independent, revocable athlete permission.
