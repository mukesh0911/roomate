# Product review • working decisions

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

**Acceptance.** A and B each persist one pending request and one notification, one total unit for that recipient. Accept A while B remains pending. A personal request is independent. Reject, cancel, reverse, block and retry under race conditions. Exercise the fifth and sixth recipients, a known recipient at the cap, month rollover, stale indexes and legacy ledgers. Preserve history, contact privacy and unrelated applications. Decide send rights for historical threads and unavailable listings before implementing.

### G03 • P1 candidate • Fit evidence • F25, F30, F55, BR-006

**Observed.** Shared calculation returned 53 for a room without a seeker budget and 58 for two people missing lifestyle and occupancy evidence. These are function outputs. Their visibility on each rendered screen remains to be tested.

**Cause.** `compatibilityV3.ts:65–78` uses a count of known factors. Room type alone can mark the combined room/occupancy factor known. The Explore fallback at lines 379–389 prefers a local result, special-cases 34 and can call an older calculation. A public profile projection has less evidence than the private server inputs.

**Proposal.** Require comparable money and location, explicit room and occupancy answers or supported flexibility, declared room restrictions and applicable lifestyle evidence. Validate whether five comparisons are required, and when nonresident household evidence is inapplicable. Preserve existing factor weights during calibration. Room weights are budget 25, location 20, eligibility 20, household 20, preferences 15. Person weights are location 25, budget 25, lifestyle 30, room 10 and occupancy 10. Review conflict caps against realistic boundary cases before approving them.

Return an explicit nullable result with evidence, revision and context. Respect an authoritative null. Avoid recomputation from redacted peer data. Test valid scores including 0 and 34, missing inputs, city aliases, PG rent units, stale revisions, different host listings, explicit flexibility, conflicting requirements and duplicate candidates. Null must never become zero or a fallback percentage. Preserve ordinary discovery for otherwise eligible records.

### G04 • P2 candidate • Premature save success • F53–55

**Source trace.** `exploreEngine.js:7182–7218` applies a local profile copy and announces success before awaiting persistence on the ordinary save path. On failure it restores the previous profile and may replace the draft while telling the member edits remain. `nestmateBackend.ts:2262–2292` can perform a revision-checked callable followed by a separate update. A later failure can leave only the first operation committed.

**Proposal.** Show saving immediately. Publish success after acknowledgement, retain an independent editable draft on failure and reload authoritative state after partial commits. Invalidate matching from the confirmed revision. Test rejected writes, conflicts, slow networks, account changes and navigation during submission. Do not roll back a successful server mutation with a stale local copy.

### G05 • Policy review • Intent versus visibility • F55, F58

`profileEditor.ts:301–313` can add or remove team_up when the discoverability answer changes. A member may want to keep searching privately. Decide whether hiding a profile should preserve Team Up intent. Recommended default is to keep intent and participation preferences intact and require an independent explicit action to leave Team Up. Test all eight intent combinations and ensure a visibility change cannot discard find_room or have_room.

## Dependency order after approval

1. Protect existing C1–C40 behavior except documented policy conflicts. Convert the observations into target assertions alongside each correction.
2. Resolve visibility and intent contracts before changing projections, profile lookup and personal request eligibility.
3. Resolve revision ownership and save recovery before tuning matching and ranking.
4. Approve subject-specific grants, legacy ledger treatment and thread permissions together. Update all readers and rules before switching writers, with a reversible compatibility period.
5. Revalidate multi-user workflows, mobile states, security and latency before staging. Keep the deployment lock in place.

Architecture approval remains open. No permanent data conversion, eligibility policy expansion or infrastructure change is authorized by this assessment.
