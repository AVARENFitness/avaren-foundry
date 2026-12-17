# AVAREN Oura daily sync — controlled preview

Implementation: Supabase functions `oura-daily` and `oura-auto-sync`, with a 14-calendar-day rolling import from Oura API v2. Automatic syncing is opt-in, scheduled every three hours, and protected by a Vault-generated service credential. The public production frontend remains unmodified while the preview is validated.

## Data sources and provenance
- Official Oura v2 endpoints: `daily_sleep`, `daily_readiness`, `daily_activity`, and `sleep`, all within the `daily` OAuth scope.
- Imported fields: sleep score, Oura readiness score, activity score, steps, active calories; the nightly `long_sleep` record's total sleep duration converted from seconds to minutes, average nighttime HRV, and lowest heart rate while sleeping.
- Oura's daily sleep score is **not sleep duration**. Do not infer minutes of sleep from it. Sleep duration, HRV and resting heart rate require separate validated endpoints and permissions and are not represented by these three daily score endpoints.
- Oura readiness is a *provider score*, never AVAREN's subjective readiness; neither the daily check-in nor training logs are written to.
- The provider's calendar `day` and document ID are retained in the server-only schema for idempotence and provenance. No double-counting with future Apple Health sources.

## Privacy and access
- Table `oura_daily_summaries`: forced RLS and no grants to `anon` or `authenticated`, accessible only by service-role code.
- The browser can request only its own `history`, `sync`, or `delete_data` using a validated Supabase bearer token.
- Do not surface OAuth tokens, encrypted tokens, other athletes' records, raw provider responses or service keys in frontend messages.
- `oura_store_daily_summaries` and `oura_delete_daily_summaries` are service-role-only DB functions; sync checks connection version and deletion epoch under row locks to prevent late writes after disconnect/reconnect or data deletion.
- Disconnect and deletion are separate: users can retain and view their imported Oura measurements after disconnect, or explicitly delete all of them. No connection is required to delete imported measurements.
- Scheduled sync is enabled only by each athlete's `auto_sync_enabled` preference, default false. A separate manual refresh remains available. Disabling Oura authorization must not prevent reading or deleting saved data.
- No Oura data is automatically forwarded to AVA, coaches, or third-party analytics. A voluntary 'Review Oura recovery with AVA' action creates an editable, minimal prompt; AVA only receives it if the athlete explicitly submits. Coach data sharing is not enabled.

## Reliability
- Fetch three provider endpoints sequentially with fixed allowlisted hostname, a short timeout, and capped pagination.
- Do not write partial data if any provider endpoint fails.
- Only save documented bounded numeric fields and valid Oura IDs/reporting dates.
- The separate `oura-connection` refresh action rotates token with optimistic version/lease before sync. Unknown refresh outcomes require reconnection.
- Repeated imports upsert same athlete/date instead of duplicating daily measurements. Null provider values do not overwrite an already valid stored value.
- Data may lag until the wearer opens/syncs their Oura mobile app. If today's activity is absent, earlier available activity readings are displayed with their actual reporting date.
- Deleting imported data also disables automatic syncing and invalidates any in-flight synchronization.

## QA and release gates
1. Unit tests for merge, missing data, malformed dates, invalid scores, and API envelope.
2. Verify Supabase JWT enforcement on `oura-daily` and restricted DB/RPC privileges.
3. Full GitHub workflow and Vercel preview build for exact final commit.
4. Open branch-specific AVAREN preview, sign in as the connected athlete, choose Profile → Recovery → Sync Oura data. Then explicitly opt in with Automatically sync Oura.
5. Verify actual provider counts and score values with the Oura app. Re-run to confirm idempotence.
6. Delete imported data and verify the athlete's history is empty; re-sync only on deliberate user action.
7. Test the Vault-backed Cron endpoint without printing credentials, then enable opt-in for the designated test account and verify a real scheduled/manual import. Do not merge to public frontend before regression tests and owner review pass.

## Future
- Expand current scheduled worker to a scalable queue, Oura webhook subscriptions (including verification and renewal), and exponential backoff.
- Additional valid data types (sleep duration/HRV) with least-privilege scope review.
- Read-only AVA context strictly opt-in, provenance marked, no autonomous workout modifications.
- Coach sharing only after independent, revocable athlete permission.
