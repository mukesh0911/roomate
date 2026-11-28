# Fresh live start — 27 November 2026

The user explicitly requested deletion of all app accounts and data, followed by a live start for real users. This supersedes the earlier instruction to preserve those records for the discovery repair. The target remains `nestmate-eb562`.

## Reset completed

Removed one Firebase Auth account, eight source profiles, eight private-user records, eight derived discovery-person records, one discovery signal and two admission-counter records: 27 Firestore documents in total. Removed four active uploaded objects from `nestmate-eb562.firebasestorage.app`, including listing and verification uploads. No raw account/document/object-content backup was created; private local audit manifests retain resource identifiers and deletion results.

An independent inventory confirms zero Auth accounts, zero source/private/discovery profiles and zero active Storage objects. `discoveryConfig/v2` is preserved. The running backend regenerates discovery signals and admission bookkeeping; these operational records do not constitute seeded accounts or housing inventory. Functions, indexes, buckets and application configuration were preserved.

The final read-only inventory at `2026-11-28T05:26:58.947Z` again confirmed zero Auth accounts, zero user profiles and zero active Storage objects after public verification. Five operational documents remain: one discovery configuration, one refresh signal and three request counters. No second deletion was performed.

Cloud Storage retains soft-deleted files for its configured 604800 seconds (seven days). Normal application reads no longer see the removed objects. This reset does not claim to bypass provider retention or erase Cloud Logging/audit history.

The deletion runner checked the explicit project, exact Auth UID set, allowed data collections and upload prefixes, and source-document update times. Storage deletes used the inventoried object generations. It never deleted the Firebase/GCP project or recursively cleared deployment configuration.

## Public rollout completed; verified 28 November 2026

The current application is public at **https://nestmate-eb562.web.app**. The rollout added the remaining 13 application Functions and updated the 17 existing endpoints; all 30 are ACTIVE. Firestore and Storage rules were compiled and deployed successfully. Deployed Firestore rules match the local file, and all 32 required indexes exist. The production build validated the explicit live project with emulators disabled, and Hosting was published after the backend succeeded.

Hosting release `sites/nestmate-eb562/releases/1795803773872000` was published at `2026-11-27T18:22:53.872Z`, using version `sites/nestmate-eb562/versions/5e4729498ed3b271`. A fresh public-site smoke check passed at `2026-11-28T05:26:38.171Z` (10:56 IST). Anonymous room discovery returns HTTP 200 with an empty feed. Eight callable probes passed CORS preflight from the public origin; member and staff actions returned their expected unauthenticated/permission-denied responses without creating user records.

Fresh anonymous Chromium checks passed at 390px and 1440px: landing page, empty room feed, reload, private people-directory gate and real email/Google signup controls. No browser console errors or discovery failures were observed. Signup forms were inspected without submission; no fixture accounts or invented listings were created. Mobile screenshots were visually inspected.

This is an explicit user-directed manual live rollout. It does not forge the CI staging-acceptance record or change `deployedAcceptance` to true. Previously documented physical-device, launch-load, operator-policy and operational acceptance gaps remain unverified; public deployment alone is not certification of complete production readiness.

No fixture users, sample listings, fabricated reviews or invented aggregate counts are imported. Fresh real users register through the actual Firebase Auth service. Email/password and Google are enabled, and the live Firebase Hosting domains are authorized. Email delivery and a signed-in real-member journey remain manual checks rather than simulated evidence.

Administrator bootstrap is pending the user's chosen email address. Existing app accounts, including the prior sign-in account, must register again. No arbitrary account is elevated to staff. Listing/identity review cannot operate until the selected verified administrator is enrolled.

Existing local evidence: 606 client tests, TypeScript, lint, production build, Functions checks and 52 Functions regressions pass. Firestore/Storage rule files match the previously tested 66/15-assertion artifacts. Deployment compilation succeeds with pre-existing Firestore rule-analysis warnings; those warnings remain in the private deployment log.

Private evidence is retained under `.artifacts/production-readiness-v2/`: `live-reset-before.json`, the original deletion-run receipt `live-reset-result.json`, the final post-reset inventory, launch deployment logs, `live-launch-verification.json` and `live-reset-and-launch-completion.json`. The completion receipt records independent verification and hashes the supporting evidence; the original deletion receipt remains unaltered. Historical discovery-repair receipts retain their original scope and timestamps.
