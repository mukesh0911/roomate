# Test Scenario Matrix

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Required scenario matrix

Each row requires positive, negative and edge/concurrency assertions at the actual backend/rules boundary where applicable. Source-pattern tests do not replace user journeys. Failing probes are kept as failures/findings, not counted as passing suite cases.

| ID | Area | Positive cases | Negative / edge cases | Current evidence / gap |
|---|---|---|---|---|
| T01 | Guest Rooms and deep links | Browse filter/detail without account | People gate, removed/private/missing callable | Current workflow + cloud probe; remote fail |
| T02 | Email/Google/auth return | Signup/login/logout; intended action review | Popup cancel/blocked, reset, partial setup, expiry/account switch | Local email verified; real Google/email Not verified |
| T03 | Seeker/provider/dual intents | Both orderings preserve all domains | Changes/skips/long return/multiple resident links | Partial; typed domain cases require new implementation |
| T04 | Preference contract | Each field/state round-trips | Malformed enum/type/bounds, NA bypass, stale revision | Current malformed writes reproduced; new contract pending |
| T05 | Prompt manager | Inline only; correct next question | Dismiss reload/device, 7-/30-day boundaries, session slot, save failure | Missing implementation; pending |
| T06 | Fit contract | Same pair/context/revisions equal | Null vs zero, 3-factor/5-comparison, conflicts, partial evidence | Pure probes + existing tests; partial coverage defect open |
| T07 | Discovery pagination | Beyond page one, sparse filters, unit rent sort | Duplicate/filter/version/cursor/account change, delayed old continuation | Current workflow exercised; large-scale load pending |
| T08 | Saved | Save/unsave and ID hydration | Unavailable item, one transient failure, large set, missing callable | Current workflow; bounded partial retry pending |
| T09 | Requests/allowance | New pair, accept, conversation reuse | Reverse concurrency, duplicate retry, UTC month boundary, no refund, decline/reopen | Current local workflow/rules; deployed pending |
| T10 | Block/revocation | Block denies pair-wide messaging | Unblock no old consent, stale tab, fresh recipient initiation | Current local workflow; complete variant matrix required |
| T11 | Applications | Multiple apply/shortlist/select/reject/withdraw | Duplicate/stale/changed questions; no room fill or new chat grant | Current workflow; larger fixture matrix pending |
| T12 | Listing drafts/publication | Partial save/photo retry/content+ID approval | Defaults, invalid date, stale version, identity alone, material edit/live old version | Current review flows + failing logic probes |
| T13 | Availability | Pause/fill/reopen/reconfirm immediate | 14/45-day boundary; description edits not confirmation; legacy records | Source/unit/workflow subsets; remote propagation pending |
| T14 | Profile/avatar | Save/Discard and section navigation | Concurrent edits, cancellation, upload failure/orphan and missing account | Current workflow; revision/orphan work pending |
| T15 | Messages/history | Two users, retry ID, attachment and older pages | Offline failure, unread race, block, Remove no-send, retained draft | Current workflow subsets; Remove negative/physical pending |
| T16 | Notifications | Stored/receipt/read and stable destinations | Same-ID receipt retry, stale/deleted application/person/listing, large pages | Current workflow subsets; retry/paging pending |
| T17 | Staff/support | Exact-version content, ID and audited handling | Moderator denied ID, admin denied staff grants, stale reviews/queues | Local workflow + admin bypass probe; queue paging pending |
| T18 | Rules/Storage | Owner permitted operations | Guest/peer/blocked/restricted/staff misuse and metadata forgery | Fresh probes reveal gaps; complete current suites rerun |
| T19 | Responsive/accessibility | 11 widths and primary modal layouts | Long content, keyboard focus, semantic links, contrast/dark/zoom | 121 samples; a11y gaps; physical devices Not verified |
| T20 | Load/operations/release | 100-user staging, metrics, rollback | Cold starts, failed jobs, missing indexes/provider/trigger, wrong env | Not verified; no staging project provisioned |

Run source unit tests, generated-engine/syntax checks, Functions tests, actual-principal Firestore/Storage suites, independent-user browser journeys and production build/lint on the same source fingerprint. Record skipped cases separately. Preserve artifacts and the exact test selection; all tests in the repository are not necessarily current-route tests.

Add regression tests for every NM finding during remediation. Expand browser assertions from layout width to actual hit targets, keyboard operation, stable IDs and resulting persisted state. Real staged services and physical devices have independent evidence and cannot be inferred from emulators.
