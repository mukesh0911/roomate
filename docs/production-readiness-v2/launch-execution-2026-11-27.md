# Beta launch execution — 27 November 2026

Later user direction: the [fresh live start](live-reset-and-launch-2026-11-27.md) is deployed at https://nestmate-eb562.web.app and was publicly verified on 28 November. It explicitly deleted previous app accounts and user data and deployed all 30 Functions, security rules and Hosting. Administrator enrollment and real-member acceptance remain pending. The staging findings and source-preservation statements below are historical checkpoints, not claims about the later reset.

The earlier continuation preserved the substantial pre-existing working tree. It added the fixes listed below; earlier cleanup work is recorded in reports 18–20. That earlier continuation did not modify or delete production accounts, listings, messages or uploaded files.

## Verdict

**BLOCKED — complete cloud launch. NOT READY — complete release acceptance.** The latest metadata inspection still finds staging billing disabled, Auth `CONFIGURATION_NOT_FOUND`, and operation-limit TTL disabled. Staging Firestore rules match local source and all 32 expected indexes are ready. All four staging callable route probes fail. No full production promotion or beta invitations have occurred.

Later approved repair: [live discovery is now restored](live-discovery-repair-2026-11-27.md). Three scoped production Functions, 12 additive indexes and derived projections were deployed with explicit user approval. Localhost CORS and live anonymous discovery pass; source accounts/listings are unchanged. The remaining checkpoint evidence below retains its recorded source and scope and does not claim acceptance of unrelated V2 services.

Staging metadata was rechecked at `2026-11-27T15:26:40.419Z` (20:56 IST); the blockers above remain observed facts. The continued local responsive run passes all 396 samples across 36 states and 11 widths, with 144 automated accessibility scans and seven mobile interaction configurations. The earlier completed matrix with the tablet link failure is retained separately as historical failed evidence.

## Issues found and fixed in this continuation

| Issue | Root cause and implementation |
|---|---|
| A late profile recovery or error could restore an old account | Guard every asynchronous recovery completion/error with the current auth generation. Invalidate outstanding work on auth-listener errors. Clear removed profiles and revoked profile access. Preserve the authenticated UID through hydration timeouts. |
| Recovery could overwrite a concurrently created profile | Create default profiles inside a Firestore transaction only when the document is still absent. Existing profile fields and preferences remain intact. |
| Multi-city preferences produced false conflicts | Canonical engine v3.2 compares every declared target city, normalizes supported aliases, and keeps pair scoring symmetric. Listing location comes from the actual listing. Unanswered V2 search locations stay unknown. |
| Rapid preference saves could leave discovery unchanged | Feed/detail refresh dependencies include preference revision and full update timestamp. Fit evidence revisions distinguish timestamp nanoseconds and preference revisions. |
| Application fit could lag behind current evidence | Inbox and host applicant cards fetch the canonical trusted compatibility endpoint on demand. They do not display stored application scores as current. Explicit refresh and scoped invalidation support further changes; errors do not fall back to stale scores. Unopened cards create no compatibility readers. |
| Open Inbox details were hidden on mobile | A legacy `!important` rule expected the old `.t` state and hid current `.is-open` application/chat detail panes. Exclude open current panes from the legacy selector at both affected breakpoints. Added a missing return-to-Inbox link, actual navigation checks at 320/390/768px, and populated application/host fit audit states. |
| An Inbox room link failed the tablet touch-target audit | The standalone inline link was only 18px tall and too close to its neighboring action at 768px. Direct links in Inbox detail panels now use inline-flex alignment and a 44px minimum height, including room-context and host-review links. |
| Dismissal/history or profile-loading races could cause unnecessary invitations | Suppress the optional invitation until both its own-account profile and dismissal history load successfully; clear invitation errors when accounts change. Preserve existing answers throughout loading. |
| `--regressions` silently omitted security-rule tests | The runner now explicitly includes both Firestore and Storage rule suites. |
| Browser startup assertion could fail during lazy-route compilation | Use a bounded 30-second browser assertion deadline. The initial failed run remains a failed historical run. |
| Published dependency advisories | Upgrade DOMPurify to 3.5.0, refresh vulnerable Functions transitive packages, and pin the Node 22-compatible rimraf 6.1.4 override. Google SDKs carried legacy rimraf solely in their dependency metadata, with no runtime imports in the installed JavaScript. |
| Backend could deploy before an environment build failed | Validate required public Firebase fields, explicit project alignment, emulator exclusion and the App Check site key when enforcement is requested, then build before cloud mutation. Preserve backend-before-hosting deployment order and serialize deployments per target environment. CI rejects high/critical production dependency advisories. |

No new feature uses fabricated service responses. Current-fit reads use the existing authorized backend; account creation uses the actual Firestore transaction API.

## Verification ledger

| Check | Status and scope |
|---|---|
| TypeScript / full lint | READY — pass, including the current-fit component. |
| Client unit/regression tests | READY — 603/603 passed in 56 files. Includes five added session-isolation tests and three added compatibility tests. An older auth mock was updated for transactional creation. |
| Functions and deployment-validator tests | READY — 54/54 passed (52 Functions tests and two deployment-configuration tests). |
| Dependency audit | READY — zero reported production dependency advisories in the application and Functions boundaries after remediation. This does not establish absence of all vulnerabilities. |
| Workflow / integration / browser | READY — final repeat 42/42 passed, including current fit parity, mobile Inbox round trips, eleven-width core-screen checks, prompt persistence, failure recovery and independent-user workflows. The final source gate confirms unchanged source. The first repeat failed following Chromium `ERR_NETWORK_IO_SUSPENDED` and a missing search-field timeout; its report and browser errors remain preserved as failed historical evidence. No assertions were weakened for the repeat. |
| Firestore / Storage rules | READY — 66 Firestore and 15 Storage assertions passed in the separate rules run; both rule files remain unchanged since that run. |
| Mobile / accessibility | READY for automated local checks — 396 samples, 36 states, 11 widths, 144 axe scans, 24 skip-link checks and seven mobile interaction configurations pass on unchanged source. Populated application/fit screenshots at 768px were visually inspected. Physical Android Chrome, iOS Safari, virtual keyboards and screen readers remain NOT READY. |
| Production-mode staging build | READY — final rebuild passed. Actual staging UI smoke passes, without emulator API requests or fabricated content; core cloud backend remains unavailable. Existing mixed static/dynamic import notices remain. |
| Repository secret-pattern scan | READY — 465 tracked and non-ignored untracked files under 2MB inspected; no private-key, GitHub-token or AWS-access-key pattern hits. Pattern scanning is not a complete secret-history audit. |
| Staging foundation | READY for Firestore only — matching deployed rules and 32/32 indexes ready; no user-record writes. |
| Deployed core services | BLOCKED — all four callable routing probes fail; billing disabled and Auth uninitialized. |

Evidence is retained under ignored `.artifacts/production-readiness-v2/` and `.artifacts/marketplace-v2/`. Historical results are not substituted for incomplete current runs. The final receipt at `.artifacts/production-readiness-v2/launch-receipt.json` records source hashes and evidence checksums. Current application/Functions/rules fingerprint: `03d2f57f473173cb47f3d81ba0955718639a69e51e93871b5031b0010301a6e6`. Earlier unit, Functions and rule results retain their recorded scope; this continuation changed only Inbox-link CSS and reports, and repeated responsive/mobile and full workflow acceptance on that source.

## Architecture and UI changes

The generated Functions compatibility module remains derived from the single TypeScript implementation. Score weights, missing-evidence policy and privacy projections are preserved. Application compatibility is now a trusted current read rather than an assumed-current persisted snapshot. Profile bootstrap is transactional and session completions are generation-scoped.

The orange/cream product design is preserved. Application cards gain “Check current room fit” and “Refresh fit” controls. This continuation otherwise concentrates on behavior and verification, preserving the previous mobile spacing, typography, dialog, navigation and touch-target cleanup.

## Files changed by this continuation

- `.github/workflows/deploy-beta.yml`, `.github/workflows/rules-tests.yml`
- `app/package.json`, `app/package-lock.json`
- `app/functions/package.json`, `app/functions/package-lock.json`, `app/functions/sharedCompatibilityV3.js`
- `app/src/hooks/useAuth.ts`, `app/src/hooks/useAuth.session.test.ts`
- `app/src/lib/compatibilityV3.ts`, `app/src/lib/compatibilityV3.test.ts`, `app/src/lib/productionReadinessAuth.test.ts`
- `app/src/lib/preferencePrompts.ts`, `app/src/lib/preferenceSchema.test.ts`
- `app/src/features/marketplace/ApplicationFit.tsx`, `Discovery.tsx`, `Hosting.tsx`, `Inbox.tsx`, `usePreferenceInvitation.ts`
- `app/src/nestmate-explore.css`
- `app/src/features/marketplace/marketplace.css`
- `scripts/run-workflow-emulators.cjs`, `scripts/test-marketplace-v2-browser.cjs`
- `scripts/audit-accessibility.cjs`, `scripts/serve-marketplace-preview.cjs`
- `scripts/validate-firebase-build.cjs`, `scripts/validate-firebase-build.node-test.cjs`
- `README.md`, this report and the current readiness report's continuation link

## Remaining release gates and external actions

1. Enable Blaze on **`nestmate-staging-20261126`**. A stated intention to enable billing is not confirmation; metadata must show it enabled.
2. Initialize staging Auth, enable email/password, configure Google OAuth and staging authorized domains, and verify actual account/email/session journeys. [Firebase provider setup](https://firebase.google.com/docs/auth/web/password-auth).
3. Deploy compatible Functions, Storage/rules and TTL to the explicit staging project, then build/host its UI and test real independent-user workflows, triggers, workers and schedulers. [Functions deployment prerequisites](https://firebase.google.com/docs/functions/get-started).
4. Complete App Check enforcement, admission/load measurements, asset-retention inventory, monitoring/alerts, backup/restore and rollback rehearsals. Do not mix load-test fixtures with a real beta cohort.
5. Complete physical mobile and manual accessibility checks. Desktop mobile emulation does not establish physical-device acceptance.
6. Review the actual operator's privacy policy, terms and support operations before participant admission. No fabricated legal identity or claimed policy approval is supplied here.
7. Review concrete staging evidence before production promotion. The production approval marker remains required. Production data migration and account deletion remain gated. Invite the limited beta cohort only after critical service, security and integrity gates pass.

The detailed remaining-work register in [report 19](19-remaining-issues.md) remains open where its required evidence has not been obtained.
