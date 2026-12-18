# AVAREN Native iPhone App / HealthKit — Safe Migration Plan

**Status (December 18, 2026): iOS foundation only. Not a tested iPhone build, not App Store ready, and no HealthKit or Supabase data transfer is running.** The new files live on a separate `feat/` branch and will not create a Vercel deployment.

## Nonnegotiable product requirements

1. AVAREN remains **one platform**: a native iPhone container and the existing web client both sign in to the **same Supabase project**, using the same real athlete and coach accounts and existing authenticated role checks.
2. **Coach Hub is preserved in the iPhone app.** No athlete-only fork, new coach database, account migration, automatic role assignment, or duplicate coach identities. The current CoachShell/Coach access logic remains in `src/App.jsx`, `src/hooks/useCoachAccess.js` and `src/config/coachAccess.js`.
3. **Client experience does not change** until explicit staging sign-off. Existing client website, messaging, appointments, packages/passes, workouts, nutrition and history remain as they are. Never run a destructive migration to adopt native features.
4. Athlete health readings are **not** coach business records. No Apple Health import may create a paid session, replace a readiness check-in, rewrite training volume or alter an assigned workout.
5. HealthKit is **strictly opt-in**, initially **read-only**, never an invisible background upload. HealthKit metrics must stay on device until a separate reviewed athlete-opt-in sync backend is built and tested. Oura and Apple Health may overlap: preserve provider/source IDs and use a documented precedence rule, never add same-day steps or sleep together.
6. Coach access remains based on server authorization (`is_avaren_coach` RPC) and existing account semantics, not on device class, bundle ID, or a local flag.

## Chosen strategy: Capacitor iOS wrapper, not a rewrite

AVAREN currently runs React 18 + Vite 6 + Supabase Auth and has a `CoachShell` and an athlete mode within the same application. A **Capacitor iOS container** is the smallest safe first native step and makes Apple HealthKit possible through a native plugin. Do not create an unrelated SwiftUI client, clone the database, or split the Coach Hub.

The root `capacitor.config.json` is a **candidate** configuration, including proposed bundle ID `com.avarenfitness.foundry`; verify Apple Developer team membership, signing ownership, and bundle ID availability before registration or release. Its `webDir` is `dist`, the same Vite build used by web.

### Creating the first local iOS build (on a Mac with supported Xcode)

On a clean feature branch checkout:

```bash
npm ci
npm install @capacitor/core@^8 @capacitor/ios@^8 @capacitor/health-fitness@latest-8
npm install --save-dev @capacitor/cli@^8
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios
```

Commit a reviewed `package-lock.json`, actual `ios/` project and updated package metadata **only after** testing the native dependency set and Xcode signing locally. Do not run these steps on `main` or merge an incomplete native project.

### Required Apple HealthKit Xcode settings

- Enable **HealthKit** capability for the app target and configure the `com.apple.developer.healthkit` entitlement.
- Supply precise `NSHealthShareUsageDescription` and `NSHealthUpdateUsageDescription` entries in `Info.plist` as applicable. Example read disclosure: **“AVAREN reads only the Apple Health measurements you select to help you review fitness and recovery trends. It does not modify your Apple Health data.”**
- Do not request background-delivery entitlements until a separate justified background syncing feature is approved. The first build reads data only after user interaction.
- Begin with granular read permission for **steps, heart rate, sleep, and active energy** rather than requesting all HealthKit categories. The pure boundary helper at `src/native/healthKitBoundary.js` describes exactly these permissions but is **not imported by the current web UI**.
- Request permissions with a native iPhone button, never on startup. HealthKit read permission is deliberately privacy-preserving and cannot reliably be detected by a granted/denied response; show “no readings available” rather than falsely claiming access granted.
- Apple Developer organization/team, signing certificate, bundle ID, app icon, iOS support, privacy policy and App Store privacy disclosures must be reviewed before TestFlight.

## Migration/role checks to complete *before TestFlight*

| Area | Must pass on both web and native |
| --- | --- |
| Auth | Sign in with existing account; logout and login again; refresh tokens and deep links remain user-scoped. |
| Athlete account | Current client logs in and sees unchanged coach assignments, workout history, progress, nutrition and messages. |
| Coach account | Existing authorized coach logs in and sees Coach Hub, client list, calendar, messages, packages and passes. |
| Coach modes | Coach/athlete switching remains available on same account; no accidental coach access for an athlete. |
| Data | Existing Supabase RLS, coach authorization and account ownership tests remain green. |
| Native UI | iPhone safe areas, tabs, keyboard, scrolling, modal layers, active workout and Coach Hub usable with touch. |
| Notifications | Web push and service-worker calls must not break native iOS. Native APNs is a separate future integration. |
| Oura | Existing website connection remains intact. OAuth and function CORS currently allow specific **web origins only**. Do not claim native Oura reconnection or native browser redirect works until a security-reviewed native redirect + CORS path is implemented. |
| HealthKit | No browser access; permissions per type; no data transmission without separately approved opt-in; no read/write privilege escalation. |
| Restore | Existing coach mode stored in browser localStorage may not automatically carry over to native WebView localStorage; the authorized coach must still be able to switch back, and account data must come from Supabase. |
| Rollback | Native launch can be paused or TestFlight build withdrawn without disturbing the existing production web app. |

## Release phases

**N0 (this branch):** Candidate Capacitor config, pure fail-closed HealthKit permission boundary, test contracts, architecture QA checklist. **Zero production changes.**

**N1:** Set up macOS Xcode/Apple signing, install native dependencies and generate iOS project; first *private* physical-iPhone build. Verify athlete and coach logins and the full Coach Hub before HealthKit is exposed.

**N2:** Create a native-only Apple Health settings UI, enable read-only permissions on a user tap, fetch scoped device readings and show a local-only preview. Never auto-import to AVAREN workouts.

**N3:** Add explicit athlete consent for storing selected readings in Supabase with source provenance, deletion, RLS and opt-out. Verify two separate athlete accounts and no coach access, no Oura double counting.

**N4:** Small TestFlight pilot (owner first); confirm client web unchanged and Coach Hub complete. Then opt-in invite-based pilot, then App Store review.

## Constraints and references

Apple documentation:
- https://developer.apple.com/documentation/xcode/configuring-healthkit-access
- https://developer.apple.com/documentation/healthkit/protecting-user-privacy
- https://developer.apple.com/app-store/review/guidelines/
- https://capacitorjs.com/docs/v8/apis/health-fitness

No Vercel preview is needed for isolated native-only work. Continue GitHub CI on `feat/` branches and create one deliberate `release/` preview only if web UI changes demand it.
