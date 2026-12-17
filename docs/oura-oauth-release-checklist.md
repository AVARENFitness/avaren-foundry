# AVAREN Oura OAuth release checklist

Status: **development branch; OAuth disabled by explicit flag and beta allowlist**. All three OAuth functions have been deployed to Supabase for bundling checks, including the callback. No user can authorize until both flags and the beta allowlist are explicitly configured. The initial credential migration, refresh concurrency fields, and atomic disconnect/complete RPC migration are applied to the existing AVAREN project.

## Provider and redirect

- Authorization: https://cloud.ouraring.com/oauth/authorize
- Token exchange: https://api.ouraring.com/oauth/token
- Registered redirect: https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback
- Initial scope: `daily` only.
- Use server-side authorization code + PKCE S256, randomly generated one-time state, and a ten-minute expiration.
- The user must explicitly consent; the connection is not automatic.

## Secrets

Already added by project owner in Supabase Edge Function Secrets:

- `OURA_CLIENT_ID`
- `OURA_CLIENT_SECRET`

**Additional required secret (not yet configured):**

- `OURA_TOKEN_ENCRYPTION_KEY`: a random 32-byte key encoded in base64. Generate locally using `openssl rand -base64 32` in Terminal. Copy only the output into Supabase Edge Function Secrets; **do not paste the value into ChatGPT, GitHub, or issue reports**.
- `OURA_OAUTH_ENABLED`: keep absent or set to `false` until all gates pass. Set to `true` only for controlled launch after approval.
- `OURA_BETA_USER_IDS`: comma-separated Supabase Auth UUIDs of explicitly authorized test athletes. Keep unset while in development; an empty list denies all authorization requests even if OAuth is enabled.
- `VITE_OURA_CONNECT_ENABLED`: preview-only Vercel build flag for exposing the Recovery settings control. Do not enable in production before QA.

Keep the encryption key stable. Rotating it requires re-encrypting stored tokens or reconnecting affected Oura accounts; don't casually overwrite it.

## Supabase migration

Migration: `supabase/migrations/20261217164000_oura_oauth_credentials.sql`.

- Two tables: `oura_oauth_states` (state digest + encrypted PKCE verifier) and `oura_connections` (encrypted token strings + metadata).
- No plaintext token values saved to the database.
- RLS enabled and forced. Anonymous and authenticated roles receive no access; only trusted service-role Edge Functions may operate on these tables.
- Service-role credentials must never be exposed to the frontend.
- No changes to existing `foundry_state`, session history, or coach tables.
- Verified both new tables initially contain 0 records. Access controls verified by pg_catalog privilege inspection, but no live two-athlete sign-in penetration test has been conducted.
- Cleanup of expired/consumed state records should be scheduled before broad rollout.

## Functions

- `oura-oauth-start`: requires authenticated user JWT, checks allowed web origin, creates state and PKCE values, encrypts verifier, and returns an authorization URL.
- `oura-oauth-callback`: public GET (necessary for Oura redirect) but consumes state **exactly once** before exchanging the code. Persisted tokens require the remaining state to pass a locked atomic DB transaction; disconnect wins over late callback. Encrypts tokens via AES-GCM. Does not log codes or tokens. No account linking without valid state.
- `oura-connection`: requires authenticated user JWT; returns status without tokens, rotates single-use refresh tokens with atomic compare-and-swap lease, and disconnects atomically. It attempts the provider's documented token-revocation endpoint after local deletion and reports when manual revocation may still be needed. No readings or coach permissions are exposed.
- All authorizing endpoints fail closed unless `OURA_OAUTH_ENABLED=true` (status/disconnect are separate so users can disconnect after release).
- Oura access/refresh token rotation is implemented as a guarded on-demand endpoint; **not yet exercised against real Oura credentials**. If a refresh has an uncertain outcome, the record is marked `reconnect_required` rather than replaying a possibly consumed token. Actual daily sync is **not implemented or enabled**.

## Before deployment

1. Run full Vitest, production build, and Vercel preview; inspect the source diff.
2. Confirm the Oura registered callback URL and expected `daily` scope.
3. Configure AES key in Supabase without sharing it in messages.
4. Migrations applied. Catalog privileges verified: RLS enabled + forced, no anonymous/authenticated table grants; the two atomic SECURITY DEFINER RPCs are also service-role-only. An unknown callback state is rejected and a nonexistent disconnect returns safely; still require authenticated multi-user tests.
5. `oura-oauth-start` and `oura-connection` deployed with JWT verification enabled. Confirm runtime unauthorized and origin-denied responses during interactive smoke tests.
6. `oura-oauth-callback` has been deployed with JWT verification disabled, guarded by state validation and disabled-by-default OAuth/beta flags. Verify callback invalid-state rejection at the public endpoint before turning on access.
7. Test one-time state expiry and replay, denial, bad token, concurrent callbacks, secret absent, disconnect then late callback, provider refusal, key mismatch.
8. Perform one real-device consent with a designated test account; never use clients as beta testers without opt-in.
9. Only after explicit authorization for the single test user, set `OURA_BETA_USER_IDS` to their UUID, then enable `OURA_OAUTH_ENABLED=true` server-side and `VITE_OURA_CONNECT_ENABLED=true` on a branch-scoped preview. Do not turn on production-wide flags during the test.
10. Before broad client rollout, complete provider revoke and renewal real-account QA, daily sync, deletion/retention policy, monitoring and coach-sharing consent review.

## Caution

These are fitness and recovery measurements, not medical diagnostics. Do not substitute wearable measurements for AVAREN's self-reported readiness or modify client-owned workout history.

Reference: https://cloud.ouraring.com/docs/authentication

## Security observations

- December 17 database checks: both credential tables are empty; no anon/authenticated table access; both restricted RPCs deny anon/authenticated invocation and permit service_role.
- Supabase security advisor flags some unrelated existing app-wide functions and tables. Those findings were not changed as part of Oura and require separate triage; do not weaken Oura grants to silence the intentional no-RLS-policy lint.
- Oura OAuth endpoints were bundled and deployed but have not had live token exchange, browser HTTP smoke testing, physical-device validation, or approved beta activation. A successful deployment alone is not evidence of a working user connection.
