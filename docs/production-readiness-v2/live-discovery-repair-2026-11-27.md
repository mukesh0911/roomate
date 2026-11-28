# Live discovery repair — 27 November 2026

Later user direction: the subsequent [fresh live start](live-reset-and-launch-2026-11-27.md) explicitly deletes the accounts/data preserved by this repair and rolls out the remaining application services. This document retains the discovery-repair checkpoint and its evidence.

## Observed failure

The user selected the live project `nestmate-eb562` and asked to retain its real data. Localhost remains connected to that project.

Direct OPTIONS probes with `Origin: http://localhost:3000` return HTTP 404 without CORS headers for `readDiscoveryV2`. The existing `readDiscovery` returns HTTP 204 with the correct origin header. This establishes a missing V2 deployment; adding client-side CORS headers or proxying the same missing URL cannot restore discovery.

Read-only service inspection at `2026-11-27T16:59:56.578Z` finds billing enabled, 14 active older Functions, no `readDiscoveryV2` or V2 projectors, and no `discoveryConfig/v2` document. The current V2 feed deliberately requires prepared projections. Deploying just its HTTP endpoint would change the failure to a preparation error.

The read-only inventory at `2026-11-27T17:01:50.757Z` finds **8 user profiles, 0 source listings and 0 V2 projections** in this project's application collections. No source data was written. Once discovery is repaired, zero eligible listings must produce the normal empty-results state, rather than sample inventory.

Inventory manifest: `.artifacts/production-readiness-v2/live-v2-migration-dry-run.json`. Source fingerprint: `cae8056793d60c8a63806e3335c8524e91eeb59f7fe094a4ae1b738c23ac93ee`. The inventory used the existing Firebase CLI session and Firestore REST reads; it saves counts and hashes, not source documents or credentials. The apply command must revalidate this fingerprint against current records.

## Client repair completed

Discovery reads and mutations now await `auth.authStateReady()` before capturing the current Firebase User. Previously the capture could see `null` while the callable SDK subsequently restored and attached the saved session, causing the response to be rejected as an account change. Actual account changes during a request still reject private responses; concurrent-read sharing remains account-specific. Firebase documents the initialization boundary in its [Auth API reference](https://firebase.google.com/docs/reference/js/auth.auth#authauthstateready).

Validation: 606 client tests across 56 files pass, including three new restoration/failure regressions. TypeScript, full ESLint and the production build pass. These checks do not establish deployed V2 acceptance. Earlier responsive/workflow receipts retain their own source fingerprints and must not be relabeled as acceptance of this change.

## Approved live repair — completed

The user explicitly approved this repair with “i approved lets proceed”. The prior production approval question is resolved for the scoped work below. Existing source records remain preserved.

The current inventory still has eight profiles and zero listings. The original REST fingerprint included fractional milliseconds; the migration SDK floors timestamp milliseconds. Normalizing the read-only inventory to the SDK's exact algorithm gives `16fa13f4c251a053f0b055d238b965d78a0ac87326aa690f0bd56f17d2f832b8`, and independent REST/SDK inventories agree. This is a fingerprint-format correction, not a source-record mutation. The original receipt is retained separately.

Deployment preparation removed an unused `roomate-root: file:../..` dependency from the Functions package, which cannot resolve in its isolated Cloud Build source. Functions syntax/generated-contract checks and all 52 Functions tests pass after the packaging correction. Twelve missing discovery indexes were added; the 23 existing indexes were retained.

### Deployed outcome

Completed on 27 November 2026 at approximately 23:29 IST. `readDiscoveryV2`, `projectListingV2` and `projectPersonV2` are ACTIVE. All 12 discovery indexes are READY; all 23 prior index definitions are preserved. The project now has 17 Functions, including all 14 prior function names and only these three additions.

The approved migration created eight derived person-index records. Source user count remains eight, source listing count remains zero, and the post-apply source fingerprint is unchanged at `16fa13f4c251a053f0b055d238b965d78a0ac87326aa690f0bd56f17d2f832b8`. The preparation marker is ready and explicitly retains `deployedAcceptance: false`; no full-promotion approval was asserted. No Hosting or Firestore/Storage rules deployment was performed.

Live verification passes:

- Localhost OPTIONS preflight returns HTTP 204 and `Access-Control-Allow-Origin: http://localhost:3000`.
- Anonymous rooms, city/locality filtering and ascending/descending rent queries return HTTP 200 with the real empty inventory.
- Anonymous people discovery returns `UNAUTHENTICATED`; invalid negative rent filters return `INVALID_ARGUMENT`.
- Chromium against the actual `http://localhost:3000/explore?tab=rooms` shows the normal empty-results state at 390px and 1440px, survives reload, and produces no console errors or failed discovery responses. Both screenshots were inspected.

Evidence: ignored `live-discovery-verification.json`, `live-v2-migration-applied.json`, `live-discovery-foundation.json`, before/after index metadata, screenshots and `live-discovery-completion.json` under `.artifacts/production-readiness-v2/`. The initial CLI attempt required explicit acknowledgement of the existing projector retry policy; the scoped retry with `--force` completed successfully. It did not broaden the selected Functions. Raw deployment logs remain private local artifacts.

Boundary: this verifies anonymous live discovery and server guards. The restored member-session race has regression coverage; no independent signed-in live-member or physical-device journey is claimed. Other missing V2 workflows and the full beta/production-promotion gates remain separate.

This is limited to discovery. Other missing V2 workflows and complete production readiness retain their existing release gates.

1. Retain a receipt of existing Functions and index definitions. Add only missing definitions from the 12 checked-in `discoveryPlacesV2` / `discoveryPeopleV2` composite indexes; retain all existing indexes and wait for the required definitions to become READY.
2. Deploy only `readDiscoveryV2`, `projectListingV2` and `projectPersonV2` to `nestmate-eb562`. Keep default Firebase callable CORS behavior. The endpoint retains its existing eligibility, privacy, filtering and admission controls. The projectors maintain derived index documents for later source changes.
3. With approved credentials and the reviewed manifest, run the existing additive projection migration against the explicit live project. Revalidate the source hash before applying. It writes derived V2 projections, the preparation marker and a discovery invalidation signal. It preserves accounts, source listings, saved IDs, applications, consents, messages, legacy answers and counters. No readiness record may claim completed deployed acceptance.
4. Verify the deployed localhost CORS preflight, anonymous room-feed response, sign-in guard for people, city/locality filters, retry behavior and actual browser session restoration. With the observed zero listings, the expected successful feed has zero records.
5. Record endpoint/index states and preserved source counts. Keep Hosting, source records, Firestore/Storage rules, unrelated Functions and production-promotion approval markers outside this repair.

Approved scoped Functions command:

```powershell
firebase deploy --config app/firebase.json --project nestmate-eb562 --only functions:readDiscoveryV2,functions:projectListingV2,functions:projectPersonV2 --force --non-interactive
```

The existing migration script requires both `NESTMATE_MIGRATION_APPROVED_PROJECT=nestmate-eb562` and the exact reviewed manifest for a remote apply. This repair has now received that separate approval. The [staging runbook](staging-setup.md) retains the broader production-promotion review gate; this discovery repair does not assert complete release readiness.

Rollback retains source data and existing services. Disable the new discovery operation if necessary; do not delete accounts, listings, history or the derived migration audit. A rollback does not make the earlier missing V2 endpoint functional.
