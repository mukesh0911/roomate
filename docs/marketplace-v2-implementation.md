# NestMate marketplace V2 implementation

This document supersedes the November 8 acceptance notes for the React marketplace routes. Existing production data has not been changed by this implementation. Local emulator fixtures are isolated under `demo-nestmate-workflows`.

## Product and control audit

| Route / control | Prerequisite | Command / authoritative data | Effect and destination | Failure / recovery |
|---|---|---|---|---|
| `/` room search | Guest allowed | URL city/locality/budget/date | `/explore?tab=rooms` retaining filters | Editable filters; no fabricated results |
| Signup / login / Google | Firebase identity | Shared AuthModal and useAuth | Safe return URL or Rooms; no intent write | Cancellation, reset, retry; existing account setup recovery |
| `/explore` Rooms | Guest allowed | `readDiscoveryV2 places` | Server filtered, cursor bound results | Loading, actionable error/retry, sparse-page continuation |
| `/explore?tab=roommates` | Active signed-in member | `readDiscoveryV2 people` | Explicitly opted-in eligible team-up/resident profiles | Sign-in explanation; no self-publication |
| Room/person detail | Persisted ID; people require membership | `readDiscoveryV2 place/person` | Independent source loader; never feed-array lookup | Removed/private/expired returns neutral unavailability |
| Save | Sign-in | Own saved ID arrays | Reversible bookmark; independent hydration in Saved | Retry and unavailable-record removal |
| Request chat | Name, city, locality, introduction | `sendConnectionRequestV2` transaction | Pair locks, monthly ledger, one request and notification | Duplicate/reverse reuse, quota/decline/block checks; review before send |
| Apply | Essentials and listing questions | `submitRoomApplication` | Listing-specific application; no inventory reservation | Atomic retry / duplicate lock; host stage changes stay separate |
| `/messages` requests | Participant | Own connection query; trusted `decideConnectionRequestV2`; withdrawal | Consent creates/reuses stable pair conversation | Rules enforce current state; stale error/retry |
| `/messages?chat=ID` | Room participant | Current interaction grant + paged messages | Stable retry ID; read-through displayed cursor; attachments | Preserved draft on live updates/failure; permission disables composer |
| `/profile` Save / Discard | Own account | Account + private records; personalLifestyle V1 | Explicit draft save; actual discard, staged avatar | Upload/save errors retain draft; missing-account retry |
| Profile Preview & publish | Essentials, eligible chosen intent | Explicit `roommateDiscoveryEnabled` write | Member projection; no automatic publication from search preferences | Preview explains disclosed fields; opt-out independent |
| `/listings?new=1` | Sign-in, publisher name, authority declaration | Draft source + versioned listingRevisions | Save draft / submit content for review | Partial photo failure retains draft ID; stale revision rejected |
| Host pause / filled / reconfirm | Listing owner | `manageListingV2` | Immediate availability; explicit freshness confirmation | Identity/content prerequisites checked before activation |
| Host applicants | Listing owner | Applications queried by exact listing ID | Compare, shortlist, select, decline | Selection never fills inventory or grants new chat consent |
| `/notifications` | Recipient | Stored notification IDs, recipient receipt/read timestamps and typed destination | Open stable room/application/listing; mark read | Missing destination stays neutral; no HTML payload rendering |
| `/admin` | Verified registry staff capability | Private identity queue / content revisions / support | Separate review commands with audit and stale guards | Permission denied; latest-version reload required |
| Housing outcome | Own account | Private self-report and explicit ended-intent choices | Does not silently fill inventory or end other intents | Draft errors and retry |
| Export / broadcast / deletion | Verified environment capability | Existing gated services | No new payments; deletion remains disabled | Availability is shown truthfully |

## Contracts and compatibility

- Stable user, listing, application and conversation IDs are preserved. New data consists of monthly allowance ledgers, V2 discovery projections and content review revisions/audit.
- Personal habits use `personalLifestyle.version = 1`; uncertain legacy quiz answers remain stored but do not assert confirmed habits. Desired roommate preferences and listing household rules have separate owners.
- `compatibilityV3.ts` generates the Functions engine. Nullable scores, evidence coverage, missing factors and explicit conflicts travel together. Verification contributes no compatibility points.
- New outbound pair requests use a trusted transaction, directional locks and a UTC month ledger. Recipient decisions also run in a trusted transaction, recheck block/revocation state, and reuse the existing application or legacy conversation rather than replacing its ID. Listing and person consent retain separate registry provenance. Historical lifetime counters remain audit data. Existing premium entitlements are honoured; no payment interface was added.
- V2 search performs a bounded server scan over globally ordered, allowlisted index documents. All supported filters run before an output page is formed. A sparse scan is resumable; it is not treated as inventory exhaustion. This correctness-first strategy should be monitored for read amplification before expanding inventory.
- Existing PG records remain readable and availability can be managed. New PG capacity/allocation and material PG editing are outside this release; their source records are preserved.
- Material edits are staged under an expected revision. Old approved content remains live until both the current identity approval and exact content version are approved. Pause/filled is respected by content approval.
- New browser source documents cannot forge connection requests, ledgers, derived projections or content approvals. Unsupported old writes receive permission failure and require a refreshed client. Private reads are never reopened for rollback.

## Migration and promotion package

1. Deploy compatible backend, restrictive Firestore/Storage rules and checked-in indexes to staging. Do not promote the UI first.
2. Run `node scripts/migrate-marketplace-v2.cjs --project=STAGING --output=PATH` with approved credentials. Default is read-only; inspect counts, source hash and preserved-data list.
3. Rehearse additive projection apply in demo/staging. Apply supports checkpoints. A remote apply requires an exact reviewed manifest plus `NESTMATE_MIGRATION_APPROVED_PROJECT`; ordinary login never performs a backfill.
4. Run current source, Functions, rules, Storage and independent-user acceptance on the same revision. Retain artifacts outside public assets.
5. Verify deployed OAuth popup/cancellation, password email delivery, indexes, Storage, workers/schedulers and projector delivery. Rehearse stale open sessions and rollback. Local callable hosting does not prove Eventarc delivery or remote configuration.
6. Only after that evidence is reviewed, set the server-only readiness record with `backendReleaseVersion: marketplace-v2` and `deployedAcceptance: true`. The migration alone does not assert deployed acceptance.
7. Main push targets a staging preview. Production requires workflow_dispatch selecting production, environment-specific credentials, the readiness verifier and the GitHub production environment's required-reviewer policy. Repository YAML cannot create that remote reviewer policy.

Server rollback switches live in the private `discoveryConfig/v2.operations` map: `discovery`, `requests`, `applications`, `listings`, `contentReview`, `support`, `staffAdministration`. Setting a switch to `false` rejects that service; absent switches preserve compatible operation. Recovery keeps all source data and security rules.

Rollback: retain the previous hosting artifact and compatible backend; disable problematic operations at the service/environment boundary while preserving restrictive rules. Keep projections, revisions, IDs and audit ledgers; do not reverse a migration by deleting source data. Any previous UI unable to honour V2 writer restrictions must remain read-only or display refresh-required errors.

## Verification commands

```text
npm --prefix app run check
npm --prefix app run lint
npm --prefix app test -- --maxWorkers=1
npm --prefix app/functions run check
node --test app/functions/*.node-test.cjs
npm --prefix app run build
node scripts/run-workflow-emulators.cjs --rules
```

The workflow runner requires Firebase CLI 15.15.0, Node 22, Java 21+ and Playwright Chromium. It starts only loopback demo emulators and writes `.artifacts/marketplace-v2/acceptance.json` plus viewport screenshots. Historical renderer snapshot tests were retired with `exploreEngine`; behaviour is covered by current contracts and real independent-principal journeys. Older test reports are historical evidence, not acceptance of this revision.

## Operations and remaining deployed acceptance

Functions record operation/outcome, latency, error code and discovery scan/result counts without payloads or private answers/contact data. Configure staging alerts for auth/setup failures, discovery read amplification and latency, quota errors, message retries, review backlog and failed jobs. Console/alert setup, remote CI environment approvals, OAuth/email delivery, production migration report, staging evidence and rollback review remain external release gates. This document is not a production-readiness claim.

## Original UI restoration — user direction supersedes the redesign

The user requested the original interface from repository commit `3a50e3e` after reviewing the redesign. The original Figtree typography, orange gradient hero, icon rail, rounded search, compact horizontal listing/person cards, mobile centre Post action, account section navigation, split Inbox, compact hosting inventory, listing-editor preview and landing footer are restored around the React feature owners. The old imperative renderer and its unsafe/stale domain behaviours are not reactivated.

UI changes required by the new contracts remain explicit: Newest sorting, rent-unit selection, evidence-backed nullable fit badges, separate requests/applications, profile publication preview and separate identity/content reviews. The supported PG inventory remains readable; no new PG capacity or payments were added.

The restoration also fixes UI behaviour: local search preserves other filters, city changes clear the locality, grid/list toggles work, filter controls use the server contract, profile section changes preserve drafts, Discard restores saved values, real photo galleries support a viewer, and listing-photo previews remain local until save. Listing action menus remain anchored below their toggle and can be closed again; inventory separators render correctly. New services continue using the V2 backend and restrictive rules.

Read-only check of the currently configured cloud environment found Firebase web configuration present but `readDiscoveryV2` returned HTTP 404. Auth/Firestore console setup alone does not deploy the new callable backend. Local independent-user acceptance uses isolated demo emulators. Production deployment/migration has not been performed; staging deployment and the previously listed promotion gates still apply.

### Local UI and workflow preview

Run `npm run dev:preview` from the repository root. This starts loopback Auth/Firestore/Storage emulators, the actual callable handlers with local event dispatch, and Vite at `http://127.0.0.1:3001/`. It refuses non-demo projects and remote emulator hosts. Production configuration/data is not imported, reset or modified.

The preview has temporary fixture accounts `seeker@nestmate.local`, `host@nestmate.local` and `reviewer@nestmate.local`, all using `NestMateLocal123!`. The reviewer has identity/content/support review access in this isolated demo only. Use separate browser profiles/incognito sessions to try independent users. Preview data is temporary; stop the command with Ctrl+C before running the emulator acceptance suite, because the local ports are shared.

A real-browser preview smoke check passed with three independent demo sign-ins, allowance display, member discovery, request review, hosting action-menu open/close and reviewer access. It sent no requests.

The ordinary `http://127.0.0.1:3000/` dev server retains the configured cloud environment. Its new callable backend is currently missing (HTTP 404); the demo preview enables functional UI review without changing that environment. Local dispatch does not prove deployed Eventarc/scheduler delivery, OAuth or email delivery.

### Current verification evidence

TypeScript check, ESLint, production build and source tests pass: **586 passed, 115 skipped**. Functions syntax/generated-engine checks and **38 Functions tests** pass. Actual-principal emulator suites pass **63 Firestore** and **14 Storage** tests. Skipped source-mode emulator cases are not counted as emulator acceptance.

Full independent-user acceptance: **32/32 groups passed** at `2026-11-25T15:05:48.588Z`. The final source gate confirms unchanged application, Functions and rules with SHA-256 `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.


Restoration-specific coverage includes the original rail/mobile Post navigation, compact cards, working grid/list and server filters, gallery focus/close, mobile signup over navigation, Profile section drafts and Discard, split chat, compact applicant management, staff support with visible status and separate identity permissions, and a missing callable that must preserve Saved IDs and recover on retry. Five viewport widths (360/390/768/1280/1440px) verify overflow, usable locality input width, sort/filter bounds and keyboard navigation. Only deliberate failures and proven successful transaction retries are classified as expected; unexplained HTTP/console errors fail the suite.

Artifacts: [full current acceptance](../.artifacts/marketplace-v2/acceptance.json), [migration rehearsal](../.artifacts/marketplace-v2/migration.json), screenshots and detailed rule logs in the same ignored directory. Historical `acceptance-browser.json` may refer to an earlier intermediate revision; the full current report above is authoritative. Desktop/mobile discovery, Profile, Inbox, host inventory and staff screenshots were inspected during restoration.

The build succeeds with the existing mixed static/dynamic Firebase import notices. Remote OAuth/email, deployed indexes and triggers/workers/schedulers, alerts, staging evidence and production cutover remain release gates. No production deployment or data migration was performed.
