# NestMate release review · 26 December 2026

Working tree on `fix/nestmate-production-consistency` based on `ba1b2dd`. No production writes or deployment. This review covers the local build and emulators. The live release at [nestmate-eb562.web.app](https://nestmate-eb562.web.app/) has not been checked against these changes.

## Decision

**80% of the selected release gates passed. Hold the production sign-off.** This is a transparent checklist score. Each of ten gates carries equal weight. A failed or unverified gate receives zero. These checks do not estimate future uptime or defect probability. Deferred integrations have no weight.

| Gate | Status | Evidence or gap |
|---|---|---|
| Shared scoring build | Complete | Generated Functions modules rebuilt from TypeScript |
| Backend unit tests | Complete | 93 passed |
| Frontend compilation and production build | Complete | TypeScript and Vite passed |
| Default Vitest run | Complete | 706 passed, 127 opt-in tests skipped |
| Rules checks | Complete | 115 passed separately across Firestore, Storage and production readiness |
| Desktop browser audit | Complete | 8/8 at 1440 × 900 |
| Mobile browser audit | Complete | 8/8 at 390 × 844, emulated touch |
| Local two-account exercise | Complete | Confirmed matching labels, send failure and retry, withdrawal, Apply, refresh and host visibility |
| Production performance and device coverage | Pending | Tail latency, cold starts, bundle reduction and physical-device checks |
| Release and operational verification | Pending | Hosted two-account run, production configuration, monitoring, recovery evidence and remaining test coverage |


## Audit boundary

The inventory covered 326 tracked app files including 40 Functions files at initial review. Static searches across 146 non-test sources were followed by tracing score, profile, discovery, relationship, chat and navigation paths. This is a targeted source and runtime audit. It does not certify every line, database record, production setting, screen or device. Existing user changes in the engine and stylesheet were retained. The walkthrough, protected test directories, deployment configuration and deferred integrations are outside this change.

The earlier saved audit had 11 of 16 passes and 15 mobile hit-test findings. The first local run during development also passed 11 of 16. It surfaced a missing-profile write error during desktop signup, desktop timeouts on the later flows, and a mobile signup-to-listing transition of 1,532 ms against a limit below 1,500 ms. Concurrent builds make that run unsuitable for timing comparisons. It cleared the original mobile hit-test findings. The final run below uses the original thresholds.

## Changes and product decisions

| Area | Observed problem | Change |
|---|---|---|
| Answer handling | Partial V2 records hid confirmed older answers. Habit names and stored labels differed. | Normalize aliases, use explicit declarations for missing keys, preserve explicit skips and clears, and avoid using unconfirmed quiz responses. Regenerate the shared Functions implementation. |
| Room and PG data | Rent fields, live-in status and household answers could be projected differently. | Include rent aliases and occupancy changes. Use the household for resident hosts. Exclude stale answers on a non-resident listing. |
| Discovery and cache | A host could be paired with the first available listing. Old preference inputs could survive a change. | Resolve the associated listing, expand the seeker fingerprint, use version `canonical-v3.4-habits`, and retain valid calibrated legacy scores. |
| Badges and explanations | Card, detail, comparison and chat paths could interpret missing scores as zero or use different evidence. | Reuse the listing result for the associated resident host and the breakdown. A finite full score including a real zero is a percentage. Partial text counts **known factors with positive points** over known factors, so partial credit counts as a fit. Without evidence the prompt is “Add habits to compare”. |
| Apply | With all five habits, the result contained nested `undefined` and Firestore rejected the application. | Return an empty missing-evidence array. A regression test requires a lossless JSON round trip for this case. |
| Requests | A message, connection and application could compete. Older snapshots could erase feedback. | Message and Connect on the same listing share one request. Show Sending immediately, reconcile the returned ID and live state, and roll back on failure. Transactions use the same applicant/listing lock. Wait or withdraw before applying while an introduction is pending. Accepted introductions can proceed to Apply. |
| Signup and navigation | Recovery of an absent profile could overwrite a concurrent signup. The initial Explore mount repeated work. | Recheck existence in a transaction. Preload the route during signup, cancel discarded mounts, and defer feed work during listing creation. |
| Reads and rendering | Duplicate listing calculations, superfluous subscriptions and unbounded parallel reads added work. | Reuse one fit per listing per render. Skip redundant modern owner listeners and bound discovery and refresh work. Counts of billed production reads have not been measured. |
| Mobile | Sticky controls and bottom actions covered other targets. Empty search panels and notifications competed with controls. | Reflow headers, controls and room actions on small screens, hide empty suggestions, soften shadows and show request feedback inline. |

## Verification

| Command or exercise | Result |
|---|---|
| `node scripts/build-functions-shared.cjs` from repository root | Passed |
| `node --test functions/*.node-test.cjs` from app | 93 passed, zero skipped |
| `npm run check` from app (`tsc -b`) | Passed |
| `npm run build` from app (`vite build`) | Passed |
| `npm test -- --maxWorkers=2` from app | 64 files passed, four skipped. 706 tests passed, 127 skipped |
| Firestore and Storage emulators on a demo project | 71 Firestore, 16 Storage, 28 production-readiness tests passed separately. The 12 opt-in tests in `security.attacks.test.ts` remain unverified |
| `npm run test:audit` from root | Two consecutive passing runs, each with 8 desktop and 8 mobile passes, zero skips and zero soft findings. The last run includes the shorter match guidance and corrected relative move-in labels. |
| Working tree | `git diff --check` passed. No changes under `tests/e2e/` or `tests/api/` |

### Measurements

In a separate mobile Playwright session during the first passing audit, B visited the live-in room in All listings and the associated host in Roommates. The card and modal on each showed “Fits 5/5 checks”. The PG card and modal both showed “Fits 3/4 checks”. Counts measure known categories with credit. A category can still lack a required sub-answer, so 5/5 alone does not mean 100%.

- Rooms, All listings, PG and Roommates took 112, 138, 105 and 118 ms respectively from automated click to selected category. This measures selection, excluding any remaining data fetch or image loading.
- The first Connect call was deliberately aborted. Connect returned. The retry showed Sending after 109 ms, then Pending. The two clicks produced two calls including the intentional failure. Room detail showed Request sent after navigation. Withdraw restored both actions.
- With 700 ms of artificial network delay, Apply showed Sending in 299 ms. Application sent appeared after 10,465 ms and survived reload. The host saw B in Requests. The emulator measured 1,899 ms inside that callable. The remaining wait includes the injected delay, dispatch, startup, transport and rendering. The individual contributions were not isolated.
- The emulator logged 200 completed `readDiscovery` calls with median handler duration 77 ms, p95 438 ms and maximum 3,302 ms in this run. The final audit after copy changes logged 174 calls with median 70 ms, p95 2,047 ms and maximum 3,502 ms. The first development run recorded 238 with a 3,098 ms p95 under different load and coverage. These runs do not establish a causal speedup or billed read savings.
- Production chunks in the local build include Explore at 460.22 kB (137.43 kB gzip) and Firebase at 447.58 kB (135.77 kB gzip). These are bundle sizes, not time-to-interactive measurements.


## Remaining release work

1. **Performance.** Separate SDK, dispatch, handler and render timings under cold and warm starts. Check repeated reads and listener counts against realistic data volumes. Split heavy Explore and Firebase imports further after measuring which code is on the first interaction path. The multi-second wait for confirmed Apply remains material.
2. **Real-world data.** Verify existing V2 projections and cached application cards refresh for older records. Check historical duplicate requests, stale pair registries and ambiguous multi-listing associations before considering any data repair. No production migration or backfill was performed.
3. **Coverage.** Validate cross-tab races, late offline writes, rejection and retry, and host edits on real devices. Review every remaining screen for a clear primary action, keyboard interaction, large text and clipped controls. Browser hit tests sample checkpoints. They cannot certify every scroll position. Resolve the remaining opt-in test coverage before sign-off.
4. **Operations.** Confirm deployed rules and indexes, production access controls, schedules, alerting, backup restoration and rollback. The browser emulator did not exercise scheduled Pub/Sub jobs. Run the hosted verification below and record actual latency, error rates and release IDs.
5. **Deferred by request.** Brevo, Sentry, MSME and `nestmate.in` remain unchanged.

## Two-account check immediately after deployment

1. Confirm the deployed Hosting and Functions revisions correspond to this build. Use two isolated browser profiles at [NestMate](https://nestmate-eb562.web.app/), one for test host A and another for test seeker B. Use test accounts with no existing relationship. Keep the listing ID, account IDs and release revision in the private test log.
2. A publishes an active live-in room with a unique title, locality, rent, occupancy, room type and all five household answers. Enable roommate discovery and associate the room with A. B saves the same city, locality, compatible budget, room type, occupancy and five matching habits. Check eligibility too.
3. B finds the exact listing under All listings, opens its score, then opens Room detail and A under Roommates. Record the displayed value and breakdown at each stop. Require identical states for that listing. Compare a PG card with its own breakdown separately. Skip one required habit, save and revisit. Require a partial count or missing-data prompt when evidence is insufficient. Restore the answer and refresh both sessions. Confirm an actual mismatch can lower the score.
4. B throttles the network, taps Message twice, then opens Roommates and room detail while the request is in flight. Expect immediate Sending followed by Pending or Request sent. Confirm exactly one incoming request for A and one active connection for the pair and listing. Reload B. Apply should not create a competing pending request.
5. Withdraw on B. Check that A no longer sees an actionable request. Block the send request locally in browser developer tools and try Connect. Expect the button to recover and no record on A. Unblock, retry, verify the same listing on A and withdraw again.
6. B submits Apply with screening answers. Confirm Sending, then Application sent, including after reload. A checks the applicant and breakdown. Confirm one active application and no competing pending introduction. A accepts and both accounts open the same conversation and exchange a test message.
7. Repeat with a second listing ID and a clean relationship. Exercise concurrent tabs, a rejection and a delayed response. Check that one listing never acquires the other listing’s pending state. Inspect the corresponding application lock and connection/application documents via authorized read-only access. Record cold and warm click-to-feedback and click-to-confirmation separately.
8. On a real phone, check the targets under sticky controls with the keyboard open and closed. Repeat with large text and a narrow viewport. Record screenshots, intercepted targets, console errors and latency. Close the test listings after verification.
