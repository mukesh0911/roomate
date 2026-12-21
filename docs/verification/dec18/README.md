# NestMate qualification · 18 December 2026

This is a continuation of the [17 December record](../README.md) on `feat/nestmate-architecture-audit`. The [decision register](../../assessment/DECISIONS.md), [matching cases](../fit.json), [consent matrix](../visibility.csv) and previous screenshots are preserved. See the [43 historical entries](../historical.tsv) and [UAT checklist](../UAT.md) for outstanding combinations. Only synthetic users and isolated services were used.

## Qualification results

Local development and the exercised emulator paths passed. The release remains on hold for real-device, hosted and user acceptance checks. Changes are on the assessment branch at `881c45a`, `e4e0dca` and `748c1e8`.

| Evidence | Result | What was exercised |
|---|---:|---|
| [Frontend](tests.json) | 686 passed | Feed revision batching, cleanup, mutation and read isolation, matching, navigation, profiles, privacy and existing regressions |
| [Backend](backend.txt) | 76 passed | Inventory cutoffs including exact expiry, missing legacy dates, approval, identity and PG capacity |
| [Rules](tests.json) | 87 passed | 71 Firestore and 16 Storage tests, including denial of legacy direct writes even with explicit Team Up intent |
| [Security](backend.txt) | 38 passed | Separate emulator security suites. These may exercise related controls. |
| [Integrated workflows](integrated.json) | 41 passed | Real local database and browser sessions, with stable source fingerprints. Includes removal of a saved room from a second tab, verification on the original account, re-saving, request state across Saved and Explore, messaging and applications. |
| [Matching](../fit.json) and [visibility](../visibility.csv) | 42 and 72 cases | Prior evidence retained for unchanged scoring and consent decisions. Current inventory boundary coverage is separate. |

Type checks and lint passed during implementation. The final build and the production asset check passed. The most recent UI copy corrections were covered by build and browser checks. The trial sequence exposed outdated test expectations around visibility, lazy loading and listing edits. The suite now explicitly joins Team Up, scrolls to the inventory preview and edits from the review step. The second-tab test restores the saved room before the dependent consent journey.

## Changes and evidence

The evidence verifier passed 33 checks. The two new runs contributed 95 baseline and 38 follow-up captures, including 34 routes at both 390 and 1440 pixels. Neither trial reported errors, page overflow, a clipped selected tab or a sub-24-pixel element whose center was clickable in the viewport. The combined count of 156 includes 14 edge cases and 9 recovery captures from the prior checkpoint. The latter 23 were not recaptured for this release. The scanner cannot certify every control or every assistive technology.

- **G02, G10, G14, G16** · A repeat resume reached a removed variable when the host already had the offer goal. The [baseline](../market-before.json) reproduces that exception and an active listing still visible after 46 days without confirmation. The [corrected run](../market-after.json) exercised two cycles, reconfirmation, two simultaneous edits, stale moderation rejection and review before public visibility. Shared gating now covers discovery, live-in context, introductions, acceptance and applications. It preserves legacy records without confirmation metadata.
- **G02, G12** · Decisions check the indexed room's membership. Legacy lookup checks both orders of the exact participant array. An occupied deterministic ID belonging to a different pair blocks acceptance. The concurrent exercise included 100 unrelated rooms, 12 seekers, four duplicate requests, 12 acceptances and 12 retries. It verified room, request and notification counts plus reuse of both legacy orderings.
- **G01, G03–G09, G11, G13** · A confirmed mutation invalidates that session's in-flight read map. Public inventory, people and private revisions now coalesce before refreshing a visible feed. The previous head-only check missed changes that retained the first ID, including the last room disappearing. The [browser exercise](follow-up.json) keeps the seeker window open while the owner pauses and resumes. It supplies a Firestore signal explicitly because the harness does not execute deployed triggers. Authentication, matching and personal consent remain separate.
- **G15, G17** · The [mobile account views](mobile-2.jpg), [inbox and listings](desktop-2.jpg) and [browser measurements](browser.json) accompany targeted checks of control size and navigation. A hit test distinguishes clickable elements from hidden layout boxes. Review found short controls in chat, staff search, applicant comparison, settings, help and profile editing. The subsequent CSS increases their hit areas. The [34-route matrix](browser.json) was recaptured at both widths after the last round of target changes. The [publisher screens](follow-up-desktop-0.jpg) show the review step, zero deposit and confirmed submission. Browser hit tests cover the center of each visible control. They do not assess screen reader output, target spacing exceptions or all possible modal content. The [prior agreement and identity checks](../edges.json) remain separate evidence.

## Performance

The [action-by-action comparison](timings.md) records first-frame feedback, the visible UI response and end-to-end confirmation. The [listing and staff exercise](follow-up.json) includes creation, editing and repeated availability changes. The publisher preview now preserves a zero deposit as “No deposit” and suggests expanding a short description only while below the existing 30-character strength target.

The [checkpoint rebuild](../landing-before.json) and [current build](../landing-after.json) use the same dependencies. Chromium requested actual built assets from disk through an intercepted loopback origin. Third-party requests and service workers were blocked. Sizes sum gzip-compressed JavaScript per requested file at 390 and 1440 pixels. They exclude CSS, media, response headers and protocol overhead.

| JavaScript | Before | After |
|---|---:|---:|
| Initial landing transfer, gzip bytes | 305,338 | 246,083 |
| After reaching the preview, gzip bytes | 305,338 | 274,122 |
| Firebase chunk, raw bytes | 553,543 | 447,454 |
| Firebase chunk, gzip bytes | 166,687 | 135,766 |

The largest chunk is below 500 kB without raising the warning threshold. The compiled vendor file no longer contains several unused Firestore IndexedDB implementation strings. No persistence settings changed. The below-fold preview delays the discovery adapter and inventory request until near the viewport. Scrolling into the preview loads the module. JavaScript payload measurements alone do not predict the time to an interactive page.

| Service operation | Before (ms) | After (ms) |
|---|---:|---:|
| Connect, median of 12 | 16,479 | 7,180 |
| Accept, median of 12 | 11,075 | 10,841.5 |
| Repeated acceptance, median of 12 | 323 | 242 |
| Create draft, one sample | 220 | 441 |
| Submit draft, one sample | 119 | 135 |
| Winning concurrent edit, one sample | 2,090 | 2,105 |
| Pause | 88 | 71 and 37 |
| Resume | Exception | 67 and 59 |

These are Admin SDK service timings under one local workload, excluding browser and callable transport. Emulator transaction lock timeouts and retries occurred. The successful end state does not close the contention risk. No speedup is guaranteed. Use the [market test](../../../tests/integration/market-cycle.cjs) with a fresh demo Firestore instance. The baseline ran the original services before the fixes and intentionally failed the final invariant check. Do not regenerate it against corrected code.

## Release gates

| Gate | Current decision and remaining action |
|---|---|
| Local development | Use the assessment branch. Run the [replay script](../replay.ps1) sequentially and keep the original workflow reports backed up. |
| Emulator | Review each suite separately, including individual browser errors. Measure real load independently. |
| Physical devices | No physical handset was available through the local tooling. Run U29 on iOS and Android, including keyboard, screen reader, zoom, large text and overlays. |
| Hosted staging | Blocked by the [project lock](../../../app/AGENTS.md). An authorized isolated environment and authorized configuration are required. Check OAuth, App Check, deployed triggers, indexes, hosting routes, email, push and token expiry there. |
| UAT | The product owner and representative users must record outcomes for U01–U31, attach evidence and retest failures. No acceptance has been inferred. |
| Beta | Hold pending device and hosted evidence, agreed performance criteria, concurrency tests, privacy and permissions retests, owner acceptance, monitoring and rollback rehearsal. |
| Production | Hold pending beta evidence, remaining release-blocker closure and separate release authorization. No push, merge, deployment, infrastructure edit or production migration was made. |
