# Existing Codebase Audit

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Decision and coverage

**Not production ready. Architecture review package prepared; runtime fixes have not started.** 37 open findings: 6 High, 27 Medium, 4 Low. No Critical exploit was established in the performed probes; this is not a proof that none exists.

Static inventory covers 174 source/config/rule files; the App import graph reaches 53 source modules. The AST inventory records 414 control declarations across the active UI, including generated-field declarations; runtime instances and hidden branches differ. This is traceability, not 414 independent successful click tests. See [control inventory](control-inventory.md), [baseline](baseline.json), and [evidence summary](evidence-summary.json).

Direct review focused on all current route owners, authentication, preference/listing forms, canonical engine, discovery adapters, relationship/application transactions, private data access, Storage/Firestore rules, staff capabilities, workers and deployment boundaries. Parsing or import reachability is not semantic verification of every dormant helper. Unexecuted controls/branches are explicitly Not verified in the checklist/matrix.

Severity: Critical = demonstrated severe access/data-loss impact; High = release-blocking core/security/integrity defect; Medium = workflow/consistency/scale/interaction defect; Low = minor copy, maintainability or optimization. Verification is independent: source-confirmed, reproduced locally, historical, or not verified.

## Existing implementation

Working local capabilities include guest Rooms, member People, explicit discovery opt-in, concurrent intents, stable-ID details, monthly request transactions, pair consent, message retry IDs, paged message history, separate applications/inventory, content revisions and independent publisher identity. These must be retained. New work is required for stateful progressive preferences, persisted prompt suppression, bounded management reads, some entrypoint contracts, staging bootstrap and deployed acceptance.

## Finding register

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| [NM-001](01-codebase-audit.md#nm-001) | High | Non-owner listing-object creation trusts client metadata | Reproduced: security-probes SEC-listing-object |
| [NM-002](01-codebase-audit.md#nm-002) | High | Preference writes accept malformed data that canonical readers assume is typed | Reproduced: security-probes SEC-preferences |
| [NM-003](01-codebase-audit.md#nm-003) | High | Administrator browser can bypass publication review provenance | Reproduced: security-probes SEC-admin-publication |
| [NM-004](01-codebase-audit.md#nm-004) | High | Staging pipeline cannot bootstrap a fresh compatible backend | Verified source |
| [NM-005](01-codebase-audit.md#nm-005) | High | Configured cloud V2 discovery callable is absent | Reproduced: cloud-probe (HTTP status only) |
| [NM-006](01-codebase-audit.md#nm-006) | Medium | Optional setup dismissal is lost on remount | Verified source |
| [NM-007](01-codebase-audit.md#nm-007) | Medium | Unknown, skipped, no preference and not applicable collapse together | Verified source |
| [NM-008](01-codebase-audit.md#nm-008) | Medium | Preferences marked complete by saving unrelated profile fields | Verified source |
| [NM-009](01-codebase-audit.md#nm-009) | Medium | Personal location and desired search location are coupled | Verified source |
| [NM-010](01-codebase-audit.md#nm-010) | Medium | Profile writes can silently overwrite concurrent preference changes | Verified source |
| [NM-011](01-codebase-audit.md#nm-011) | Medium | Partial listing drafts require complete publication facts | Reproduced: logic-probes LOGIC-partial-draft |
| [NM-012](01-codebase-audit.md#nm-012) | Medium | Listing blanks become invented facts | Verified source |
| [NM-013](01-codebase-audit.md#nm-013) | Medium | Calendar validation accepts impossible dates | Reproduced: logic-probes LOGIC-calendar-date |
| [NM-014](01-codebase-audit.md#nm-014) | Medium | Partial room/occupancy evidence is reported as full factor coverage | Reproduced: logic-probes LOGIC-partial-factor |
| [NM-015](01-codebase-audit.md#nm-015) | Medium | Management and inbox collections have unbounded listeners | Verified source |
| [NM-016](01-codebase-audit.md#nm-016) | Medium | Global invalidation refreshes unrelated discovery readers | Verified source |
| [NM-017](01-codebase-audit.md#nm-017) | Medium | Saved hydrates every bookmark concurrently | Verified source |
| [NM-018](01-codebase-audit.md#nm-018) | Medium | Filter typing performs a new remote search per keystroke | Verified source |
| [NM-019](01-codebase-audit.md#nm-019) | Medium | Landing Any budget silently applies a maximum | Reproduced: ui-probes UI-any-budget |
| [NM-020](01-codebase-audit.md#nm-020) | Medium | Landing statistics fabricate counts on failure or zero | Reproduced: ui-probes UI-stats-outage |
| [NM-021](01-codebase-audit.md#nm-021) | Medium | Landing PG/coliving categories use a retired URL contract | Reproduced: ui-probes UI-pg-category |
| [NM-022](01-codebase-audit.md#nm-022) | Medium | Several standalone mobile targets are smaller than the design target | Reproduced: browser-audit target measurements; manual screenshot review |
| [NM-023](01-codebase-audit.md#nm-023) | Medium | Living-option cards are mouse-only div actions | Verified source |
| [NM-024](01-codebase-audit.md#nm-024) | Medium | Explore styling changes global root theme variables | Verified source |
| [NM-025](01-codebase-audit.md#nm-025) | Low | Legacy CSS payload contains many inactive screen rules | Verified source |
| [NM-026](01-codebase-audit.md#nm-026) | Low | Dormant helpers and legacy test reports contradict current contracts | Verified source |
| [NM-027](01-codebase-audit.md#nm-027) | Low | Help text points to settings for controls located elsewhere | Verified source |
| [NM-028](01-codebase-audit.md#nm-028) | Low | Illustrative-story label contains a literal question mark separator | Verified source |
| [NM-029](01-codebase-audit.md#nm-029) | Medium | Identity review refuses large owners without an implemented server fallback | Verified source |
| [NM-030](01-codebase-audit.md#nm-030) | Medium | Publisher cannot see pending/rejected identity details in Profile | Verified source |
| [NM-031](01-codebase-audit.md#nm-031) | Medium | Notification receipt retry does not retrigger unchanged receipt work | Verified source |
| [NM-032](01-codebase-audit.md#nm-032) | Medium | Saving optional preferences requires unrelated contact essentials | Verified source |
| [NM-033](01-codebase-audit.md#nm-033) | High | Abuse protection is incomplete at exposed write/read boundaries | Reproduced: SEC-anonymous-support; callable-source inspection |
| [NM-034](01-codebase-audit.md#nm-034) | Medium | Staged uploads have no demonstrated orphan lifecycle | Verified source |
| [NM-035](01-codebase-audit.md#nm-035) | Medium | Listing rule and callable limits disagree | Verified source |
| [NM-036](01-codebase-audit.md#nm-036) | Medium | Staff queue failures lack actionable retry | Verified source |
| [NM-037](01-codebase-audit.md#nm-037) | Medium | Personal pet ownership and pet acceptance use mixed answer semantics | Reproduced: logic-probes LOGIC-pet-semantics |

## Detailed reproducible findings
### NM-001

**High — Non-owner listing-object creation trusts client metadata** (Open; Reproduced: security-probes SEC-listing-object)

- Source: [app/storage.rules:144](../../app/storage.rules#L144).
- Reproduction: Authenticated audit attacker uploads listings/audit_readiness_room/foreign.png with metadata.ownerId equal to attacker while another user owns the listing.
- Actual: Loaded emulator rules allow creation. The object is publicly readable; own audit objects were removed.
- Expected: Creation under an existing listing prefix requires authoritative listing ownership and an active account; metadata cannot grant ownership.
- Impact/dependencies: Unauthorized public uploads, namespace pollution and storage abuse. This probe did not overwrite an existing object or change a listing document.
- Smallest proposed correction: Remove metadata-only authorization; require an owned draft/listing, immutable object identity and aligned MIME/size validation.
- Acceptance: Non-owner, nonexistent listing, suspended user and forged metadata deny; actual owner draft upload/retry succeeds.

### NM-002

**High — Preference writes accept malformed data that canonical readers assume is typed** (Open; Reproduced: security-probes SEC-preferences)

- Source: [app/firestore.rules:214](../../app/firestore.rules#L214).
- Reproduction: Own user update sets smoking=invalid-enum, numeric diet, negative budget and preferredCities as a string.
- Actual: Emulator accepts the malformed nested data; no authoritative preference enum/type schema or expected revision is enforced.
- Expected: Versioned preference updates validate domain, shape, options, bounds, applicability and revision at the trusted boundary.
- Impact/dependencies: Bad inputs can corrupt projections/scoring and make account/discovery reads fail. Peer-source privacy remained enforced.
- Smallest proposed correction: Introduce updatePreferencesV2 and restrictive version-aware preference writers; sanitize at read boundary without inventing answers.
- Acceptance: Actual-principal malformed writes deny; valid partial patch succeeds; stale revision and cross-domain keys reject.

### NM-003

**High — Administrator browser can bypass publication review provenance** (Open; Reproduced: security-probes SEC-admin-publication)

- Source: [app/firestore.rules:177](../../app/firestore.rules#L177).
- Reproduction: Verified admin principal directly updates a draft listing to active with ownerVerified=true and a fabricated contentApprovedVersion, without any review revision.
- Actual: Emulator accepts the write through broad admin permissions. The protected listingRevisions path does not protect source approval fields.
- Expected: Publication approval fields are owned by trusted review commands with exact revisions and audit; emergency maintenance uses a separately reviewed privileged process.
- Impact/dependencies: An admin browser/session can skip the agreed identity/content workflow and audit. This is a privileged capability gap, not anonymous escalation.
- Smallest proposed correction: Restrict source approval/state fields for browser staff; route normal moderation/publication through narrow capability commands.
- Acceptance: Admin and moderator direct approval writes deny; exact-version trusted approvals pass and create audit records.

### NM-004

**High — Staging pipeline cannot bootstrap a fresh compatible backend** (Open; Verified source)

- Source: [.github/workflows/deploy-beta.yml:41](../../.github/workflows/deploy-beta.yml#L41).
- Reproduction: Inspect a first release into an empty staging Firebase project.
- Actual: The workflow verifies an already accepted backend before deploying Hosting, and contains no Functions/rules/indexes deployment stage.
- Expected: Provisioned staging can deploy compatible backend/rules/indexes, migrate and run deployed acceptance before setting the readiness marker and promoting UI.
- Impact/dependencies: New staging cannot reach the marker through this pipeline; manually bypassing it risks UI/backend incompatibility.
- Smallest proposed correction: Separate backend staging deployment, migration rehearsal, deployed acceptance and Hosting promotion jobs. Keep production manually gated.
- Acceptance: Fresh isolated staging bootstraps without pre-forging readiness; failed acceptance blocks UI promotion.

### NM-005

**High — Configured cloud V2 discovery callable is absent** (Open; Reproduced: cloud-probe (HTTP status only))

- Source: [app/src/lib/discoveryGateway.ts:70](../../app/src/lib/discoveryGateway.ts#L70).
- Reproduction: Read-only public POST to readDiscoveryV2 in the configured nestmate-eb562 project; response body is not retained.
- Actual: HTTP 404 at 2026-11-25T16:33:58.857Z. Local demo hosting does not establish remote service availability.
- Expected: Target environment has the compatible callable, rules, indexes and projections before the V2 UI is promoted.
- Impact/dependencies: Core cloud discovery cannot operate through the new endpoint; this audit performed no cloud writes or deployment.
- Smallest proposed correction: Deploy and accept the backend in separate staging, then prepare a reviewed production promotion package.
- Acceptance: Real staged guest/member discovery and detail calls succeed; missing-callable UI retains Saved IDs and offers retry.

### NM-006

**Medium — Optional setup dismissal is lost on remount** (Open; Verified source)

- Source: [app/src/features/marketplace/Discovery.tsx:24](../../app/src/features/marketplace/Discovery.tsx#L24).
- Reproduction: Dismiss the inline setup invitation, leave Discovery and return or reload.
- Actual: Dismissal is component useState only; no persisted cooldown or account/context history exists.
- Expected: Account/context/schema-specific suppression lasts seven days; one optional invitation per session.
- Impact/dependencies: Repeated prompts disrupt browsing and cannot synchronize across devices.
- Smallest proposed correction: Pure prompt decision engine plus private persisted prompt history; keep inline-first UI.
- Acceptance: Reload, navigation, second device, account switch, seven-day boundary and failed history save.

### NM-007

**Medium — Unknown, skipped, no preference and not applicable collapse together** (Open; Verified source)

- Source: [app/src/features/marketplace/Profile.tsx:72](../../app/src/features/marketplace/Profile.tsx#L72).
- Reproduction: Compare an untouched desired smoking field with explicitly choosing No preference.
- Actual: Both persist the same empty string. Search blanks are also serialized into numeric zero or empty strings.
- Expected: A discriminated answer contract preserves four states, and explicit any is an answered preference.
- Impact/dependencies: Completeness, re-prompting and matching cannot distinguish consented choices from absent evidence.
- Smallest proposed correction: Schema registry with stateful answers and one conservative legacy adapter.
- Acceptance: Round-trip every state; unknown legacy values never become confirmed habits.

### NM-008

**Medium — Preferences marked complete by saving unrelated profile fields** (Open; Verified source)

- Source: [app/src/features/marketplace/Profile.tsx:45](../../app/src/features/marketplace/Profile.tsx#L45).
- Reproduction: Save Edit profile outside the essentials route while optional preferences are empty.
- Actual: The save expression sets preferencesComplete=true without deriving field completeness.
- Expected: Completeness is computed per applicable domain/action; saving a name does not complete optional preferences.
- Impact/dependencies: Setup invitations disappear incorrectly and stale booleans misrepresent evidence.
- Smallest proposed correction: Replace boolean gating with registry-derived completeness; preserve legacy boolean only as historical metadata.
- Acceptance: Unrelated profile saves do not change preference completeness; skipped/NA states handled separately.

### NM-009

**Medium — Personal location and desired search location are coupled** (Open; Verified source)

- Source: [app/src/features/marketplace/Profile.tsx:47](../../app/src/features/marketplace/Profile.tsx#L47).
- Reproduction: Provider living in Pune searches Bengaluru, or edits their personal city while keeping an existing search.
- Actual: The same draft.city/localities overwrite profile location and housingPreferences preferred locations.
- Expected: Personal profile, each active search and listing location keep separate owners and editors.
- Impact/dependencies: Dual-intent users cannot preserve independent housing requirements; legacy index/search locations may disagree.
- Smallest proposed correction: Separate search-domain fields and adapt discovery projections to canonical target locations without publishing a profile.
- Acceptance: Provider-first/seeker-first and cross-city dual-intent updates retain all unrelated domains.

### NM-010

**Medium — Profile writes can silently overwrite concurrent preference changes** (Open; Verified source)

- Source: [app/src/features/marketplace/Profile.tsx:32](../../app/src/features/marketplace/Profile.tsx#L32).
- Reproduction: Open the same profile in two sessions, save different fields from stale forms.
- Actual: Full draft groups are sent to updateDoc without expected revision or conflict handling.
- Expected: Scoped patch with expected revision rejects stale edits and keeps unsaved values for review.
- Impact/dependencies: Last writer can erase another device's intent, preference or personal edits.
- Smallest proposed correction: Revisioned trusted preference command; dirty-field profile patches and explicit stale-data recovery.
- Acceptance: Two independent sessions update disjoint and conflicting fields; no silent overwrite.

### NM-011

**Medium — Partial listing drafts require complete publication facts** (Open; Reproduced: logic-probes LOGIC-partial-draft)

- Source: [app/functions/listingService.js:47](../../app/functions/listingService.js#L47).
- Reproduction: Save a new draft containing only a title through the trusted listing handler.
- Actual: Handler rejects invalid-argument: Complete the listing facts. Initial client create also requires rent, city/locality and furnishing.
- Expected: Authorized partial drafts are recoverable; publication requirements apply at submit, not every draft save.
- Impact/dependencies: Users lose the intended progressive listing workflow when they cannot finish all facts in one session.
- Smallest proposed correction: Separate draft patch validation from submission validation; retain one stable draft ID and review version.
- Acceptance: Title-only draft, missing deposit/date, photo failure, resume, stale draft and final submit validation.

### NM-012

**Medium — Listing blanks become invented facts** (Open; Verified source)

- Source: [app/src/features/marketplace/Hosting.tsx:43](../../app/src/features/marketplace/Hosting.tsx#L43).
- Reproduction: Start a new listing without selecting room type/eligibility or entering deposit; inspect serialized fields.
- Actual: Private room and Any are defaults; blank deposit becomes zero. Initial backend creation can use Now for absent availability.
- Expected: Unknown values remain unknown; zero deposit and unrestricted eligibility require explicit selection.
- Impact/dependencies: Published facts and matching may assert choices the publisher did not make.
- Smallest proposed correction: Stateful listing answers; require explicit material facts at submit; preserve legacy unknowns.
- Acceptance: Blank versus zero deposit, unspecified versus Any eligibility, and missing availability round-trip distinctly.

### NM-013

**Medium — Calendar validation accepts impossible dates** (Open; Reproduced: logic-probes LOGIC-calendar-date)

- Source: [app/functions/listingService.js:19](../../app/functions/listingService.js#L19).
- Reproduction: Save a trusted listing draft with availableFrom=2026-02-31.
- Actual: Date passes the shape-only regular expression and is saved.
- Expected: Dates must exist in the calendar before persistence or filter comparison.
- Impact/dependencies: Invalid dates affect discovery eligibility and availability explanations.
- Smallest proposed correction: Shared strict calendar-day parser for preference, listing and discovery boundaries.
- Acceptance: Leap years, invalid day/month, malformed input and valid India-local calendar days.

### NM-014

**Medium — Partial room/occupancy evidence is reported as full factor coverage** (Open; Reproduced: logic-probes LOGIC-partial-factor)

- Source: [app/src/lib/compatibilityV3.ts:78](../../app/src/lib/compatibilityV3.ts#L78).
- Reproduction: Compute room fit with known city, budget and room type, but no occupancy on either side.
- Actual: Score=47, coverage=60; Room and occupancy is known with full 15 weight although only its 8-point room component is known. Missing occupancy is omitted.
- Expected: Coverage/explanations disclose missing subcomparisons without awarding points or changing approved bucket weights/thresholds.
- Impact/dependencies: Users can mistake missing occupancy evidence for a known mismatch or completed comparison.
- Smallest proposed correction: Add sub-evidence metadata while preserving current score weights and minimum bucket thresholds; version any wire addition.
- Acceptance: Type-only, occupancy-only, both-known, both-missing and same-context cross-view results.

### NM-015

**Medium — Management and inbox collections have unbounded listeners** (Open; Verified source)

- Source: [app/src/features/marketplace/data.ts:38](../../app/src/features/marketplace/data.ts#L38).
- Reproduction: Inspect useRecords callers in hosting, inbox, notifications and all staff queues.
- Actual: No limit/order/cursor is applied; staff subscribes to multiple full queues even when tabs are inactive.
- Expected: Bounded ordered pages, scoped subscriptions and server aggregates for global counts.
- Impact/dependencies: Read volume, memory and initial render cost grow with history. Launch-scale latency is not yet measured.
- Smallest proposed correction: Paged query contracts and subscription cleanup; subscribe active queues only.
- Acceptance: Hundreds of records, new-head arrivals, duplicate cursors, tab switch cleanup and truthful totals.

### NM-016

**Medium — Global invalidation refreshes unrelated discovery readers** (Open; Verified source)

- Source: [app/functions/index.js:88](../../app/functions/index.js#L88).
- Reproduction: Save a bookmark or make any user/listing/application/connection write while many clients watch Discovery.
- Actual: All such triggers update discoverySignals/global; each subscriber refetches, with an additional 60-second poll.
- Expected: Invalidation targets affected scopes/revisions and coalesces bursts.
- Impact/dependencies: Potential cross-user read amplification and contention; 100-user load target is unverified.
- Smallest proposed correction: Scoped/versioned signals, debounced/coalesced refresh and bounded fallback polling, preserving consent refresh correctness.
- Acceptance: Unrelated user updates do not refetch every city; rapid relevant edits converge to latest revision.

### NM-017

**Medium — Saved hydrates every bookmark concurrently** (Open; Verified source)

- Source: [app/src/features/marketplace/Discovery.tsx:36](../../app/src/features/marketplace/Discovery.tsx#L36).
- Reproduction: Open Saved with a large bookmark array or one transient entity failure.
- Actual: All IDs issue parallel detail calls; one non-not-found error rejects the entire load.
- Expected: Bounded paged hydration with independent loading/error/retry per entity; service outages never remove saved IDs.
- Impact/dependencies: Large request bursts and a single failed record hide otherwise valid favourites.
- Smallest proposed correction: Limit concurrent reads, retain successful records and expose per-record retry.
- Acceptance: Large Saved set, one denied/transient record, deleted entity and missing callable recovery.

### NM-018

**Medium — Filter typing performs a new remote search per keystroke** (Open; Verified source)

- Source: [app/src/features/marketplace/Discovery.tsx:69](../../app/src/features/marketplace/Discovery.tsx#L69).
- Reproduction: Type a locality or budget while the filter dialog is open.
- Actual: Each keystroke changes URL filters and invokes a new discovery request; cancellation only ignores stale results.
- Expected: Location autocomplete and an applied draft or debounce avoid incomplete-query request bursts.
- Impact/dependencies: Excess requests, transient errors for partially typed ranges and reduced responsiveness.
- Smallest proposed correction: Local filter draft committed by Show results; normalized autocomplete selection and cursor reset.
- Acceptance: Rapid typing produces a bounded request count; browser Back restores applied filters; delayed results cannot win.

### NM-019

**Medium — Landing Any budget silently applies a maximum** (Open; Reproduced: ui-probes UI-any-budget)

- Source: [app/src/components/landing/HeroSearchModule.tsx:59](../../app/src/components/landing/HeroSearchModule.tsx#L59).
- Reproduction: Submit landing search with untouched Any budget.
- Actual: Runtime URL contains max=100000. The ₹35,000+ option is also capped.
- Expected: Unbounded budget choices omit maximum; minimum-only range stays open-ended.
- Impact/dependencies: Valid high-rent inventory disappears despite the user choosing no maximum.
- Smallest proposed correction: Use nullable upper bounds consistently across URL and server contract.
- Acceptance: Any budget includes rent above ₹1,00,000; ₹35,000+ includes all larger amounts.

### NM-020

**Medium — Landing statistics fabricate counts on failure or zero** (Open; Reproduced: ui-probes UI-stats-outage)

- Source: [app/src/components/landing/StatsStrip.tsx:43](../../app/src/components/landing/StatsStrip.tsx#L43).
- Reproduction: Inject stats callable failure; inspect Registered Profiles and Active Listing Records.
- Actual: UI shows 500+ and 150+ instead of unavailable/zero. Runtime outage probe confirms both fallbacks.
- Expected: Display verified aggregates, actual zero, loading or neutral unavailable state.
- Impact/dependencies: Unsupported product claims and false confidence in inventory.
- Smallest proposed correction: Remove invented fallbacks; add a bounded authoritative aggregate or hide unknown counts.
- Acceptance: Zero, valid counts, missing callable, timeout and retry never produce fabricated numbers.

### NM-021

**Medium — Landing PG/coliving categories use a retired URL contract** (Open; Reproduced: ui-probes UI-pg-category)

- Source: [app/src/components/landing/LivingOptionsSection.tsx:29](../../app/src/components/landing/LivingOptionsSection.tsx#L29).
- Reproduction: Click PGs & Hostels from landing.
- Actual: Runtime navigates to tab=pg and renders Rooms & flats. Discovery expects tab=rooms&category=pg; propertyType=coliving is unsupported.
- Expected: Every category link maps to supported V2 filters with truthful scope.
- Impact/dependencies: Users entering through PG/coliving shortcuts receive mixed physical listings.
- Smallest proposed correction: Normalize all entry links to canonical category parameters; do not claim an unsupported coliving-only filter.
- Acceptance: Desktop/mobile PG and coliving entrypoints retain category through refresh and authentication.

### NM-022

**Medium — Several standalone mobile targets are smaller than the design target** (Open; Reproduced: browser-audit target measurements; manual screenshot review)

- Source: [app/src/pages/StaffPage.tsx:37](../../app/src/pages/StaffPage.tsx#L37).
- Reproduction: Measure mobile UI controls; inspect visible target screenshots.
- Actual: Staff close is about 21×30, listing menu 30×44 and notification Mark all read about 84×22 in measured samples.
- Expected: Standalone controls have at least 44×44 effective touch areas, preserving original visual icon size.
- Impact/dependencies: Harder touch interaction. Inline text links, labelled checkboxes and the intentionally hidden skip link are not automatically defects.
- Smallest proposed correction: Enlarge actual hit areas using reusable control tokens; validate effective targets, not every inline glyph.
- Acceptance: Mobile pointer hit tests at all eleven widths; keyboard focus remains visible.

### NM-023

**Medium — Living-option cards are mouse-only div actions** (Open; Verified source)

- Source: [app/src/components/landing/LivingOptionsSection.tsx:71](../../app/src/components/landing/LivingOptionsSection.tsx#L71).
- Reproduction: Navigate landing categories using keyboard only.
- Actual: Desktop and mobile category wrappers are clickable divs without native links or keyboard activation.
- Expected: Navigation uses semantic links reachable by Tab and activated by Enter.
- Impact/dependencies: Keyboard/screen-reader users cannot use an important entry path.
- Smallest proposed correction: Replace category action wrappers with native links while retaining card styling.
- Acceptance: Keyboard reaches every category and follows canonical destination without pointer input.

### NM-024

**Medium — Explore styling changes global root theme variables** (Open; Verified source)

- Source: [app/src/nestmate-explore.css:12](../../app/src/nestmate-explore.css#L12).
- Reproduction: Load Explore and inspect styles affecting other routes; repeat with system dark mode.
- Actual: The restored CSS contains global :root and dark-mode color-scheme rules in addition to scoped selectors.
- Expected: Original theme tokens have deliberate owners; loading a lazy screen does not silently restyle other routes/dialogs.
- Impact/dependencies: Cross-route/theme inconsistency; full contrast and theme navigation acceptance is unverified.
- Smallest proposed correction: Scope old tokens to the marketplace or intentional application theme and share approved component tokens.
- Acceptance: Landing→Explore→Help/Profile navigation under light/dark produces consistent readable controls.

### NM-025

**Low — Legacy CSS payload contains many inactive screen rules** (Open; Verified source)

- Source: [app/src/features/marketplace/marketplace.css:1](../../app/src/features/marketplace/marketplace.css#L1).
- Reproduction: Inspect production build sizes and stylesheet import ownership.
- Actual: The restored marketplace stylesheet bundle is roughly 271 kB / 43 kB gzip; original renderer-specific selectors remain.
- Expected: Retained original visuals use a measured scoped stylesheet; remove only proven unused selectors.
- Impact/dependencies: Payload/maintenance cost; no measured LCP regression is asserted.
- Smallest proposed correction: Build a selector/route usage inventory and extract tokens/components incrementally after visual baselines.
- Acceptance: Visual regression comparisons preserve original UI; CSS/bundle size and mobile LCP measured before/after.

### NM-026

**Low — Dormant helpers and legacy test reports contradict current contracts** (Open; Verified source)

- Source: [app/src/lib/matching.ts:9](../../app/src/lib/matching.ts#L9).
- Reproduction: Compare current canonical-v3 routes with legacy matching helpers and November 6 reports.
- Actual: File-level graph finds 29 runtime-unreachable candidates; legacy matching remains imported by broad backend adapters. Old reports still describe removed renderer/lint failures.
- Expected: One active domain path, explicit compatibility adapters and clear historical report status.
- Impact/dependencies: Maintenance ambiguity and risk of reactivating old scoring or relying on obsolete evidence.
- Smallest proposed correction: Record symbol-level consumers before retirement; link old reports to current audit rather than deleting history.
- Acceptance: Import/symbol audit and active-route regressions prove no supported consumer before removal.

### NM-027

**Low — Help text points to settings for controls located elsewhere** (Open; Verified source)

- Source: [app/src/pages/HelpPage.tsx:59](../../app/src/pages/HelpPage.tsx#L59).
- Reproduction: Follow privacy Help copy to Profile Settings.
- Actual: Copy mentions announcements/export and roommate discovery in Settings; discovery is under visibility and exports are environment-gated.
- Expected: Help copy and deep links match enabled controls and actual section routes.
- Impact/dependencies: Users search for controls that are unavailable or in another section.
- Smallest proposed correction: Route each action to its true section; describe environment-disabled services truthfully.
- Acceptance: Every Help destination is valid for guest/member and disabled capabilities have accurate copy.

### NM-028

**Low — Illustrative-story label contains a literal question mark separator** (Open; Verified source)

- Source: [app/src/components/landing/CommunityTestimonialSection.tsx:50](../../app/src/components/landing/CommunityTestimonialSection.tsx#L50).
- Reproduction: Read the visible illustrative-stories label.
- Actual: Text renders stories ? not customer testimonials.
- Expected: Correct punctuation without changing the truthful illustrative-story disclosure.
- Impact/dependencies: Minor copy quality issue.
- Smallest proposed correction: Replace the corrupted separator with explicit punctuation and inspect UTF-8 output.
- Acceptance: Exact label text renders correctly at mobile/desktop widths.

### NM-029

**Medium — Identity review refuses large owners without an implemented server fallback** (Open; Verified source)

- Source: [app/src/lib/nestmateBackend.ts:2019](../../app/src/lib/nestmateBackend.ts#L2019).
- Reproduction: Inspect/reach the identity review guard for a publisher with at least 498 listings.
- Actual: The browser throws requires server-side verification review before its transaction; no corresponding high-volume review command is exposed. The 497-listing path has 501 document writes, but its runtime failure has not been established.
- Expected: Supported high-volume publishers have a bounded trusted review/propagation path and clear actionable recovery; provider/SDK limits are measured rather than assumed.
- Impact/dependencies: Large owners cannot finish this review through the exposed workflow. No fixed service-wide 500-write failure is asserted.
- Smallest proposed correction: Move high-volume identity propagation to an audited resumable server workflow; test actual SDK/request/time boundaries before changing the guard.
- Acceptance: 496/497/498 listing owners, actual staging transaction limits, stale inspected document and all-or-nothing review feedback.

### NM-030

**Medium — Publisher cannot see pending/rejected identity details in Profile** (Open; Verified source)

- Source: [app/src/features/marketplace/Profile.tsx:76](../../app/src/features/marketplace/Profile.tsx#L76).
- Reproduction: Submit identity, reopen Verification, then attempt another submission.
- Actual: Profile shows generic identity review entry; it does not subscribe to pending/rejected status/review note. Submit helper rejects duplicates as already awaiting review.
- Expected: Owner sees actual submission status, actionable rejection reason and only valid resubmission actions.
- Impact/dependencies: Users cannot understand progress or recovery without trying another upload.
- Smallest proposed correction: Owner-only identity status loader and explicit loading/error/retry states, preserving private document paths.
- Acceptance: Pending, rejected, resubmission, approved, permission error and stale tab states.

### NM-031

**Medium — Notification receipt retry does not retrigger unchanged receipt work** (Open; Verified source)

- Source: [app/src/features/marketplace/Notifications.tsx:22](../../app/src/features/marketplace/Notifications.tsx#L22).
- Reproduction: Fail the first deliveredAt write, then click the receipt error retry with unchanged notifications.
- Actual: Retry reloads useRecords, but effect depends only on the unchanged receiptIds string; receipt write is not necessarily retried.
- Expected: Retry explicitly retries failed receipt IDs without marking them read.
- Impact/dependencies: Persistent error despite a recovered network; inaccurate delivered state.
- Smallest proposed correction: Own receipt retry generation/action and idempotent partial batching.
- Acceptance: First write fails, retry succeeds with identical IDs; duplicate retries preserve read/delivery distinction.

### NM-032

**Medium — Saving optional preferences requires unrelated contact essentials** (Open; Verified source)

- Source: [app/src/features/marketplace/Profile.tsx:40](../../app/src/features/marketplace/Profile.tsx#L40).
- Reproduction: New incomplete member edits only an optional budget and tries Save preferences.
- Actual: Shared save routine requires name, city and one-to-three localities for every save.
- Expected: Valid optional preference patches save independently; essentials gate only the actions that need them.
- Impact/dependencies: Progressive collection is blocked by unrelated onboarding requirements.
- Smallest proposed correction: Domain-specific validation and dirty patches; preserve action-specific essentials checks.
- Acceptance: Incomplete user saves one optional answer and still browses; Connect separately requests missing essentials.

### NM-033

**High — Abuse protection is incomplete at exposed write/read boundaries** (Open; Reproduced: SEC-anonymous-support; callable-source inspection)

- Source: [app/functions/index.js:77](../../app/functions/index.js#L77).
- Reproduction: Inspect callable options and submit an anonymous support document directly under loaded emulator rules.
- Actual: Callable source has no App Check enforcement or operation rate service. Anonymous support creates succeed without a timestamp. Infrastructure-level protection is not verified.
- Expected: Server-enforced operation budgets and validated support submission; guest discovery stays supported through approved client attestation.
- Impact/dependencies: Potential request/read/storage abuse beyond the five-pair business quota; actual remote abuse protections remain unknown.
- Smallest proposed correction: Define per-operation abuse controls, trusted support intake and staged attestation rollout with legitimate-client recovery.
- Acceptance: Burst/replay, guest browse, valid clients, spoofed fields, suspended principals and rate-limit recovery.

### NM-034

**Medium — Staged uploads have no demonstrated orphan lifecycle** (Open; Verified source)

- Source: [app/src/lib/nestmateBackend.ts:1898](../../app/src/lib/nestmateBackend.ts#L1898).
- Reproduction: Upload an avatar/identity/listing photo and discard or fail the subsequent record write.
- Actual: Upload can outlive the unsaved draft; no verified orphan cleanup lifecycle is attached to these stages.
- Expected: Keep referenced assets; safely expire unreferenced staged uploads with retry and retention rules.
- Impact/dependencies: Storage growth and retention of discarded private documents. Historical bearer-token revocation is also unverified.
- Smallest proposed correction: Stage manifest/reference lifecycle and reviewed cleanup worker; no blanket deletion or guessed legacy token cleanup.
- Acceptance: Discard/failure/retry, concurrent draft references, retained approved assets and private orphan expiry.

### NM-035

**Medium — Listing rule and callable limits disagree** (Open; Verified source)

- Source: [app/functions/listingService.js:15](../../app/functions/listingService.js#L15).
- Reproduction: Create/submit a draft with 21–30 house rules or compare image limits across initial create and trusted save.
- Actual: Callable accepts up to 30 house rules while initial Firestore create permits 20; image limits also differ across paths.
- Expected: One versioned validation contract per action; draft and submit differences are intentional and documented.
- Impact/dependencies: Different entry paths accept/reject the same inputs and can create unrecoverable form expectations.
- Smallest proposed correction: Share schema limits between browser, trusted handlers and rule enforcement where representable.
- Acceptance: Boundary values for rules, amenities, photos and questions across create/save/submit/legacy adapters.

### NM-036

**Medium — Staff queue failures lack actionable retry** (Open; Verified source)

- Source: [app/src/pages/StaffPage.tsx:38](../../app/src/pages/StaffPage.tsx#L38).
- Reproduction: Cause a transient staff queue listener error while staff grant remains valid.
- Actual: Combined queue Status omits retry; the queue can remain stale while other panes appear empty.
- Expected: Each active queue has independent loading/empty/error/stale/permission/retry states.
- Impact/dependencies: Staff cannot reliably recover moderation/support work without a page reload.
- Smallest proposed correction: Paged per-queue state ownership and explicit retry; inactive queues do not mask active queue state.
- Acceptance: One queue failure does not hide another; retry and revoked capability recover accurately.

### NM-037

**Medium — Personal pet ownership and pet acceptance use mixed answer semantics** (Open; Reproduced: logic-probes LOGIC-pet-semantics)

- Source: [app/src/features/marketplace/Profile.tsx:88](../../app/src/features/marketplace/Profile.tsx#L88).
- Reproduction: Choose Pet-friendly under Your own habits; compare that saved pets=yes answer with a No pets listing rule.
- Actual: Canonical roomFit returns Pets conflict with house rules even though the selected label disclosed acceptance, not ownership. No pets / allergic also merges separate meanings.
- Expected: Pet ownership, roommate pet acceptance and allergies/requirements are distinct declarations; missing ownership is not a known conflict.
- Impact/dependencies: False incompatibility explanation and unreliable personal evidence despite preserved score thresholds.
- Smallest proposed correction: Split ownership from desired/household acceptance; preserve mixed legacy answers as unconfirmed and request reconfirmation before using ownership comparisons.
- Acceptance: Pet-friendly without ownership is unknown for a No pets rule; explicit ownership conflicts; no pets/allergy/acceptance remain distinct.

## Historical reconciliation

See [A01–A52 reconciliation](legacy-reconciliation.md). Prior PASS counts apply to their original checkpoints. New findings never become resolved because an unrelated suite passes.
