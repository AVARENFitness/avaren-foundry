# AVAREN Oura OAuth release checklist

Status: **development branch; OAuth disabled**. The existing deployed registration callback remains fail-closed. The additive SQL migration was applied to the existing AVAREN Supabase project on December 17, 2026; the authorization functions have not been deployed.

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
- `oura-oauth-callback`: public GET (necessary for Oura redirect) but consumes state **exactly once** in the database before exchanging code. Encrypts tokens via AES-GCM. Does not log codes or tokens. No account linking without valid state.
- `oura-connection`: requires authenticated user JWT; returns status without tokens and locally disconnects. Provider-side revocation remains a separate user action in Oura until revocation is implemented and tested. No readings or coach permissions are exposed.
- All authorizing endpoints fail closed unless `OURA_OAUTH_ENABLED=true` (status/disconnect are separate so users can disconnect after release).
- Oura access/refresh token rotation and actual `daily` sync are **not enabled in this phase**. The Oura refresh token is single-use; schedule sync only after atomic rotation and concurrent-refresh protection are built and tested.

## Before deployment

1. Run full Vitest, production build, and Vercel preview; inspect the source diff.
2. Confirm the Oura registered callback URL and expected `daily` scope.
3. Configure AES key in Supabase without sharing it in messages.
4. Migration applied and catalog privileges inspected: RLS enabled + forced; no anonymous/authenticated table grants; service role granted. Still require actual multi-user authorization tests prior to enabling connections.
5. Deploy and verify `oura-oauth-start` with JWT verification enabled; deploy `oura-connection` similarly.
6. Replace the registration-only callback only when schema/key are ready. Public callback must have JWT verification disabled, with its own atomic CSRF/state validation.
7. Test one-time state expiry and replay, denial, bad token, concurrent callbacks, secret absent, disconnect then late callback, provider refusal, key mismatch.
8. Perform one real-device consent with a designated test account; never use clients as beta testers without opt-in.
9. Only then enable both `OURA_OAUTH_ENABLED=true` server-side and `VITE_OURA_CONNECT_ENABLED=true` frontend, and ship via verified release.
10. Before broad client rollout, complete provider-side revoke, retry-safe token refresh, daily sync, deletion policy, monitoring and coach-sharing consent review.

## Caution

These are fitness and recovery measurements, not medical diagnostics. Do not substitute wearable measurements for AVAREN's self-reported readiness or modify client-owned workout history.

Reference: https://cloud.ouraring.com/docs/authentication
