# AVAREN wearable health integration — foundation

Status: **design and pure-data foundation only**. No provider credentials, token-exchanging OAuth callback, HealthKit entitlement,
database schema or automatic sync is enabled by this increment. A public Oura
redirect registration endpoint is deployed fail-closed (HTTP 503) and cannot
connect accounts until the complete flow is reviewed and activated.

## Product contract

- Separate **athlete-reported readiness** from provider-measured health data.
  A device never silently completes, edits, or cancels a readiness check-in.
- Keep the existing athlete workout history and coach business records canonical.
  Importing an Apple Watch workout must not auto-create a paid coaching session.
- Support Oura first through server-side OAuth authorization code + PKCE.
  HealthKit requires an actual iOS native application/bridge; browser access
  does not expose HealthKit.
- Store external measurements in source-aware, athlete-owned records. Preserve
  timestamps, provider record identifiers, device/source metadata and units.
- Never add Oura and Apple Health step counts or sleep duration together.
  Deduplicate provider IDs and select one source for the selected metric and day.
- Keep Oura Readiness **Oura Readiness**. Do not label it an AVAREN score or
  interpret it as a medical diagnosis.

## Security and permissions

- Oura scopes for first release: `daily` only. Request `heartrate` and
  `workout` later only when corresponding features exist and users opt in.
  Do not request `email`, `personal`, `tag`, `session` or `spo2` by default.
- Generate and validate a fresh state nonce and PKCE S256 verifier for
  every OAuth authorization. One-time callback handling is required.
- Use exact allowlisted redirect URIs. Exchange and refresh tokens server-side,
  not in React, browser storage, URLs or client-readable tables.
- Oura refresh tokens rotate and are single-use. Serialize refresh operations
  per connection, persist the replacement pair atomically and handle revocation.
- Secrets belong in managed server environment variables. Client IDs may be
  public, but never put a client secret in `VITE_*`.
- Athlete-only RLS for observations; no implicit coach access. Explicit,
  revocable granular sharing must precede any Coach Hub integration.
- Disconnection must stop synchronization and support user-directed deletion
  of stored external measurements. Define retention policy before launch.
- No analytics events containing raw health values, provider access tokens or
  sensitive OAuth callback parameters.
- Authenticate ingestion (both browser-sourced HealthKit sync and Oura server
  sync). The client must never be able to impersonate another athlete.

## Schema, integration and release gates (not yet implemented)

1. Review two narrowly scoped tables: private provider token connections and
   athlete-owned canonical observations. Keep credentials out of the exposed
   schema. Add strict owner RLS and idempotency constraints.
2. Register AVAREN's Oura OAuth app and redirect URI in Oura developer tools.
   Configure secure server-side credentials. Until these exist, Connect Oura
   must not be presented as functional.
3. Add authenticated Edge Function endpoints for connect / callback / sync /
   disconnect. Cover CSRF, PKCE, retries, revoked authorization, rate limits,
   token rotation and safe error messages.
4. Parse Oura daily sleep, activity and readiness datasets separately.
   Normalize once and keep provider dates, with timezone/DST tests.
5. Add opt-in Settings control plus last sync, missing data, revoke and
   delete controls. Never show simulated data as real.
6. Later, add a separate native iOS HealthKit bridge with granular
   permissions, device-level testing and clear browser fallback.
7. Before rollout: test RLS with two distinct users, replayed OAuth state,
   duplicate callbacks, simultaneous refreshes, duplicate/overlap samples,
   disconnect and reconnection, and Coach Hub access denial.
8. Require full Vitest, build, Vercel preview and physical iPhone Safari QA
   before shipping any working provider connection.

## Sources reviewed December 17, 2026

- https://cloud.ouraring.com/docs/authentication
- https://cloud.ouraring.com/v2/docs
- https://developer.apple.com/documentation/xcode/configuring-healthkit-access
- https://supabase.com/docs/guides/database/postgres/row-level-security

## Oura registration addresses

- Public app/privacy URL after the legal pages are released:
  `https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/avaren-legal/privacy`
- Public app/terms URL after the legal pages are released:
  `https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/avaren-legal/terms`
- Exact registered redirect URI:
  `https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-oauth-callback`

The callback is a *registration-only, fail-closed* function until the next
security-reviewed OAuth release. A successful function deployment does not
mean Oura sign-in is working. Do not request a real authorization code yet.
The legal pages should be reviewed against actual operational practices and
approved before broad client onboarding; no template substitutes for legal
counsel.

Public legal URLs are served by the `avaren-legal` Supabase Edge Function, because Foundry's `.vercel.app` deployment aliases may be protected by Vercel Authentication. Do not change app-wide deployment protection merely to publish legal documents.
