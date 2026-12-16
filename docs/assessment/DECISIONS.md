# Product review • Phase 17 issue register

The approved decisions below supersede conflicting November proposals and earlier open questions. Review evidence is local to this branch. Every G entry remains open for corrective implementation. The five original observations remain below to preserve their audit context.

| Additional approved decision | Effect |
|---|---|
| BR-007 historical visibility | Require confirmation for unproven opt-in. Keep the room listed. An old true flag alone cannot establish intent. |
| BR-001 visibility | Hiding does not end Team Up or discard answers. |
| BR-002 follow-up | Accepted conversations can continue after closure or filling. Reject new inquiries. Revocation, blocking and inactive account restrictions take priority. |
| BR-006 prerequisites | Location, comparable monetary inputs, room type, occupancy, applicable restrictions and five lifestyle comparisons for Team Up or live-in households. |
| BR-004 transition | Preserve usage this UTC month, recognize proven recipients, count exactly starting next month. |

### Additional defects and evidence

| ID / severity | Current result and cause | Target correction and regression proof |
|---|---|---|
| G06 P1 • F25/27 | The V3 source returns null and matching.ts:706 falls through to V2, producing 45. [Reproduction](review/fit.json) | Respect authoritative null, reject stale revisions. Assert card, detail, saved and PG parity for null, 0, 34 and a valid positive score. |
| G07 P1 • F25/34/50 | The [sender](review/mobile-0.jpg) saw 45%, the [recipient](review/desktop-0.jpg) saw 65% before any preference edit. Multiple adapters consume local, stored and projected values. Exact provenance of 65 still needs a per-response trace. | Require identical context and revision on both sides. Compare every consumer before and after edits, not just rounded percentages. |
| G08 P1 • F25/55 | 70 admits incomplete evidence and conflicting rules. A known smoke-free conflict scores 96. Missing pet ownership with a no-pets rule scores 100. [Threshold analysis](review/MATCHING.md) | Require each mandatory answer independently. Keep hard conflicts separate from weighting. Re-test all 42 scenarios and their explanations. |
| G09 P1 • F30/55 | getActiveUserSignal derives a range from 70–125% of a single budget. [Roommate detail](review/mobile-1.jpg) shows ₹18k–31k after [preferences](review/mobile-2.jpg) showed ₹10k–25k. A default ₹25k can enter room suggestions. | Read the saved range or display only declared bounds. No recommendation from synthetic budget, owner rent or transient filter. Compare profile, card, both details and applicant. |
| G10 P1 • F48 | Resume reported success at 217 ms. The callable returned HTTP 400 at 291 ms. Inventory stayed paused. exploreEngine.js:4988 announces success before acknowledgement. | Validate approval before offering resume and show pending status. Test denied, retried and concurrent changes against both owner and discovery. |
| G11 P1 risk • F25/34 | nestmateBackend.ts:1395–1434 adds a pending key but never removes it on failure. The cached key omits preference and listing revisions. The listing trigger comparison omits rentAmount even though roomFit reads it first. | Clear pending keys in finally. Key results by subject and revisions, invalidate changed sources, include normalized rent dependencies. Test transient failure then retry within one subscription. |
| G12 P2 • F34/37/49 | A pending listing introduction appears under roommate requests labeled Applying for room before an application exists. | Show Listing inquiry plus property title and request state. Create application UI only from an application ID. Verify C24 and C28 independently. |
| G13 P2 • F22/25/30/55 | The person tab explains the room formula, while the preferences screen announces matching active and reports 0 of 0 loaded rooms. Prompts compete with results. | Use contextual factor labels and one next action. Suppress counts without an eligible sample. Test unscored, partial and empty results. |
| G14 P2 • F23/34/50 | Multiple listing compatibility calls in one journey. Applicant loader can perform sequential profile lookups after a bulk response. Existing development timer covers a different hook. | Instrument current operations and measure query identity before coalescing. Validate request counts, replay safety, confirmation and recipient display separately. See [measurements](review/UX.md). |
| G15 P2 • F26/45/53/62 | Active account tab can sit outside the visible strip. Mobile cards have clipped metadata and stacked banners. Staff dashboard repeats reports for moderators. | Apply [interaction specifications](review/UX.md) and verify keyboard focus, touch reachability, text expansion and desktop parity. |
| G16 P2 candidate • F67 | Admin market view includes a paused listing in the locality view. Zero supply falls back to raw demand for a ratio. | Distinguish total supply from available supply. With no active inventory, show no active listings instead of seekers per listing. Test zero, one and multiple active rooms. |
| G17 P1 - Thread tools | [Host browser](review/edges-desktop-0.jpg) places the applicant in the host field. exploreEngine.js:3544-3565 defaults unknown roles to peer-as-host, substitutes twice the rent for a falsy deposit and sets a future move-in. | Use confirmed subject and actual party roles. Preserve explicit zero. Missing terms stay blank. Test both perspectives, unknown role, zero and missing deposit before any preview, copy or export. |

Scope is the checkout at 3cf6d82. C numbers refer to [observed workflows](workflows.tsv), F numbers to [historical features](features.tsv). G numbers identify gaps. These proposals do not authorize release or changes to live records.

## What must stay independent

One UID can search, publish and team up concurrently. Publishing authority, actual residence, identity review, consent to appear in Roommates, fit evidence and permission to message have different owners and lifetimes. Keep the existing separation of applications, selection and occupancy demonstrated by C3, C7, C8, C28 and C29.

[FlatMate](https://www.flatmate.in/listing) separates finding accommodation from seeking someone for an existing room. [Roomies](https://www.roomies.com/team-ups) lets people signal willingness to search together. These are useful entry points for NestMate. Neither determines how NestMate should authorize messages, calculate compatibility or charge allowances.

| ID | Authority | Decision and consequences |
|---|---|---|
| BR-001 | Approved | Intents can coexist. Switching views preserves drafts, preferences, existing inventory and relationships. |
| BR-002/003 | Approved | Personal and per-listing permissions stay separate. A pair can share history. An accepted request is not a tenancy decision or authorization for a new context. |
| BR-004/005 | Approved | Five distinct outbound recipients per UTC month. New context requires fresh permission, same recipient costs no additional unit within that month. |
| BR-006 | Approved | Only current, valid mandatory evidence permits a percentage. Mandatory factors and weights still need product validation. |
| BR-007 | Approved | Personal discovery requires affirmative visibility, including legacy resident hosts. This does not hide an otherwise public room. |
| BR-008–011 | Approved | Preserve working behavior and data, respect infrastructure lock, require hosted staging before release and obtain approval for significant architecture changes. |
| D06 (November) | Superseded | The proposal for a single general permission per pair conflicts with BR-002. Retain the historical document for context. |

## Gaps and regression criteria

### G01 • P1 • Roommate visibility • F30, F58, BR-007

**Observed.** In the two-listing fixture the opted-out host appeared in people results and by ID. The affirmative control also returned the host. See [observations](observations.json) and the visibility matrix. This was a local emulator observation with a completed seeker account.

**Cause.** Explore loads via `exploreEngine.js:2385` → `nestmateBackend.ts:659` → `readDiscovery`. The main query filters opt-in, then `discoveryGateway.js:485–515` supplements the first page from listings. Its eligibility checks at lines 150–153 exempt resident hosts. The projection sets visibility to true at line 95. Direct lookup uses the same eligibility helper. The V2 path checks explicit visibility. The passing Functions test at `discoveryGateway.node-test.cjs:175` expects automatic inclusion.

**Write-side cause.** Listing draft, revision and reactivation paths in `listingService.js:79,124,139` can set a missing flag to true when residence is declared. An existing true value alone therefore cannot always prove a deliberate choice. Review consent provenance before any legacy conversion.

**Proposed correction.** Remove automatic visibility writes from listing operations. Gate every personal discovery projection, by-ID read and new personal request on the same explicit consent check. Keep a separate minimal publisher identity for an authorized listing or historical thread. Invalidate discovery pages, person details and saved references on consent changes. Preserve active inventory and existing history. Regression risk is accidentally hiding a listing or authorized peer along with a person.

**Acceptance.** Missing and false visibility return no discoverable profile, including supplemental results. Active eligible opted-in controls remain visible. Verify both gateways, pagination, profile bookmarks, direct links, listing inquiry and a second signed-in browser after withdrawal. Replace the conflicting test expectation only with the policy correction.

### G02 • P1 • Request identity and allowance • F34–38, BR-002–005

**Observed.** Same-listing retries reused the initial ID. A second listing reused that same ID while pending and after acceptance. The database contained only A and the monthly count was one. The count alone cannot establish correct recipient accounting.

**Cause.** `relationshipState.ts` accepts only a UID pair and an authorized thread. The sender guard at `nestmateBackend.ts:1845` also keys by pair. `connectionService.js:51–52` returns a current pair request before checking the requested listing. The allowance write increments a scalar for each new request. The accepted listing registry at lines 122–125 has only one slot per direction. C26 expects reuse across surfaces and needs a distinction between opening an existing authorized conversation and requesting a new context.

**Proposal requiring approval.** Give every request a stable subject (personal or immutable listing ID) within the canonical pair. Read and write grants by subject. Keep one pair conversation and open it in the selected authorized subject. Preserve existing pair locks for serialization. Store an idempotent recipient marker below the sender's UTC monthly ledger in the same transaction as the request and notification. Check for an existing charge before enforcing the limit. Reuse the current permission only for an exact context. Keep historical records readable. Count prior scalar usage conservatively and credit only recipients established by attributable outbound records for that period. Do not infer broader grants from legacy conversations.

**Acceptance.** A and B each persist one pending request and one notification, one total unit for that recipient. Accept A while B remains pending. A personal request is independent. Reject, cancel, reverse, block and retry under race conditions. Exercise the fifth and sixth recipients, a known recipient at the cap, month rollover, stale indexes and legacy ledgers. Preserve history, contact privacy and unrelated applications. Verify accepted follow-up after closure and prevent new inquiries.

### G03 • P1 • Fit evidence • F25, F30, F55, BR-006

**Observed.** Shared calculation returned 53 for a room without a seeker budget and 58 for two people missing lifestyle and occupancy evidence. These are function outputs. Their visibility on each rendered screen remains to be tested.

**Cause.** `compatibilityV3.ts:65–78` uses a count of known factors. Room type alone can mark the combined room/occupancy factor known. The Explore fallback at lines 379–389 prefers a local result, special-cases 34 and can call an older calculation. A public profile projection has less evidence than the private server inputs.

**Proposal.** Require comparable money and location, explicit room and occupancy answers or supported flexibility, declared room restrictions and applicable lifestyle evidence. Five comparisons are required for Team Up and live-in households. Apply restrictions independently in nonresident accommodation. Preserve existing factor weights during calibration. Room weights are budget 25, location 20, eligibility 20, household 20, preferences 15. Person weights are location 25, budget 25, lifestyle 30, room 10 and occupancy 10. Review conflict caps against realistic boundary cases before approving them.

Return an explicit nullable result with evidence, revision and context. Respect an authoritative null. Avoid recomputation from redacted peer data. Test valid scores including 0 and 34, missing inputs, city aliases, PG rent units, stale revisions, different host listings, explicit flexibility, conflicting requirements and duplicate candidates. Null must never become zero or a fallback percentage. Preserve ordinary discovery for otherwise eligible records.

### G04 • P1 confirmed • Premature save success and lost draft • F53–55

The [delayed failure](review/recovery-mobile-0.jpg) showed success before an aborted profile command. The draft check returned [false](review/requests.json). Retain pending input until server acknowledgement or intentional discard.

**Source trace.** `exploreEngine.js:7182–7218` applies a local profile copy and announces success before awaiting persistence on the ordinary save path. On failure it restores the previous profile and may replace the draft while telling the member edits remain. `nestmateBackend.ts:2262–2292` can perform a revision-checked callable followed by a separate update. A later failure can leave only the first operation committed.

**Proposal.** Show saving immediately. Publish success after acknowledgement, retain an independent editable draft on failure and reload authoritative state after partial commits. Invalidate matching from the confirmed revision. Test rejected writes, conflicts, slow networks, account changes and navigation during submission. Do not roll back a successful server mutation with a stale local copy.

### G05 • P1 • Intent versus visibility • F55, F58

`profileEditor.ts:301–313` can add or remove team_up when the discoverability answer changes. A member may want to keep searching privately. The approved decision is to keep intent and participation preferences intact and require an independent explicit action to leave Team Up. Test all eight intent combinations and ensure a visibility change cannot discard find_room or have_room.

## Dependency order after approval

1. Protect existing C1–C40 behavior except documented policy conflicts. Convert the observations into target assertions alongside each correction.
2. Resolve visibility and intent contracts before changing projections, profile lookup and personal request eligibility.
3. Resolve revision ownership and save recovery before tuning matching and ranking.
4. Approve subject-specific grants, legacy ledger treatment and thread permissions together. Update all readers and rules before switching writers, with a reversible compatibility period.
5. Revalidate multi-user workflows, mobile states, security and latency before staging. Keep the deployment lock in place.

Architecture approval remains open. No permanent data conversion, eligibility policy expansion or infrastructure change is authorized by this assessment.
