#!/usr/bin/env bash
# AVAREN iOS build bootstrap for a review-only feature branch.
# This changes local native build files; it does not deploy to production.
set -euo pipefail
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "ERROR: Native iOS builds require a Mac with Xcode installed." >&2; exit 1
fi
if ! command -v xcodebuild >/dev/null 2>&1; then
  echo "ERROR: Install Xcode and accept its license first." >&2; exit 1
fi
branch="$(git branch --show-current)"
if [[ -z "$branch" || "$branch" == "main" || "$branch" == "master" || "$branch" == release/* ]]; then
  echo "ERROR: Use a dedicated feature branch, not main or a release branch." >&2; exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo "ERROR: Save or commit your local changes before native setup." >&2; exit 1
fi
echo "Setting up the local AVAREN iOS shell (no live deployment)."
npm ci
npm install @capacitor/core@^8 @capacitor/ios@^8 @capacitor/health-fitness@latest-8
npm install --save-dev @capacitor/cli@^8
npm run build
if [[ -d ios ]]; then
  echo "Existing ios/ project detected; syncing it."
else
  npx cap add ios
fi
npx cap sync ios
echo
echo "Native scaffold created. Before installing on iPhone:"
echo "1. Review bundle ID, Apple team, Xcode signing, and HealthKit entitlement."
echo "2. Add truthful Info.plist HealthKit usage descriptions."
echo "3. Confirm coach and athlete sign-ins use existing AVAREN Supabase project."
echo "4. Test on a physical iPhone; leave all cloud HealthKit uploads disabled."
echo "5. Review the generated package-lock.json and ios/ changes before committing."
echo "Open Xcode with: npx cap open ios"
