# Phase 17 • proposed business architecture

[Current ownership and screens](../ARCHITECTURE.md) · [Issues and approval history](../DECISIONS.md) · [Matching](MATCHING.md) · [UX evidence](UX.md)

## What members see

| Surface | Who and what appears | Actions and outcome |
|---|---|---|
| Explore | Public entry to active accommodation. All listings combines Rooms and PG with explicit price units. People are a separate signed-in experience. | Browse, search, change category and open details. Save, apply or contact after sign-in. Resume the exact destination. |
| Rooms | Available approved rooms and flats matching current filters. Exclude stale, suspended, deleted, blocked, unavailable and unapproved inventory. Own rooms may be accessed for management but never recommended to their owner. | Details, save, share, inquire or apply. Show Manage on own records. A place can be public while its owner is hidden from people results. |
| Roommates | Signed-in eligible viewer. Others must be active, discoverable, unblocked and either participating in Team Up or verified residents linked to an eligible room. No self, commercial-only hosts or inferred consent. | Filter people by intent. A resident card identifies the correct room. A personal introduction is separate from that room's inquiry. |
| Team Up | A member wants to find a person before finding a property. Intent and visibility are separate. Multiple intents may be active. | Opt into discovery or search privately. Starting an introduction requires eligibility. Sharing a search does not create inventory, occupancy or a tenancy. |
| Room Match | A comparison attached to a specific seeker and listing, available to the seeker and an authorized owner in the relevant workflow. No separate listing pool. | Review fit, missing information and conflicts. Update applicable preferences. Never show a percent on inadequate evidence. |
| My Listings | The authorized publisher sees owned drafts, revisions, review decisions, active and unavailable records. | Add or edit a draft, submit, respond to review, manage availability and applicants. PG bed occupancy requires a distinct actual move-in or release. |
| Connections | Incoming and outgoing introductions by personal or listing context, accessible through Inbox Requests and legacy redirects. | Approve, decline or withdraw the exact request. Indicate remaining allowance. Keep applications in a distinct state even when both appear in Inbox. |
| Messaging | One thread per pair with originating context visible. Current permission controls sending. Retained history is subject to access rules. | Send, attach, mark read, report or block. Existing accepted listing follow-up survives filled/closed. A different subject requires its own consent. |

## Capability decisions

F = find a place, H = have a room, T = team up. All active members can browse eligible inventory. Intent chooses defaults and next actions, never staff permissions or proof of ownership. A hidden user can search privately. Public results below require separate confirmed consent.

| F | H | T | Default needs | Potential personal discovery |
|---|---|---|---|---|
| 0 | 0 | 0 | Explore or choose a goal | None |
| 1 | 0 | 0 | Room criteria | None |
| 0 | 1 | 0 | Publish or manage | Eligible linked resident only |
| 0 | 0 | 1 | Co-renter preferences | Team Up |
| 1 | 1 | 0 | Search and manage independently | Eligible linked resident only |
| 1 | 0 | 1 | Find a place alone or together | Team Up |
| 0 | 1 | 1 | Manage and seek a co-renter | Team Up and eligible residence |
| 1 | 1 | 1 | All three | One person with distinct eligible actions |

Use the [72-case matrix](../visibility.csv) as historical input only. In the target, every false or missing flag yields zero personal exposure. For positive controls, require evidence of explicit choice. A person with several listings needs a chosen eligible association for the host comparison. Never take the first available listing as proof. No person record is required to contact a listing's publisher.

## Authoritative transitions

```mermaid
flowchart LR
  G[Guest] -->|sign in| U[Active member]
  U --> I[Independent intents]
  I --> D[Private search]
  I -->|explicit consent and eligible role| V[Visible person]
  V -->|hide or lose eligibility| D
  I --> L[Publisher draft]
  L --> R[Review]
  R -->|request changes| L
  R -->|approved and available| P[Public place]
  P -->|pause, fill, expire or close| X[Unavailable]
  X -->|valid renewed availability and approvals| P
  P --> Q[Listing inquiry]
  V --> J[Personal introduction]
  Q --> C[Scoped consent]
  J --> C
  C -->|accepted| M[Pair thread]
  P --> A[Application]
  A --> S[Selection]
  S -->|actual move-in recorded| O[Occupancy]
```

| State and actor | Authoritative operation | Update and rejection behavior |
|---|---|---|
| Guest or expired session | Restore session before loading private records. Preserve a safe local return URL. | Do not flash the prior identity. After identity changes detach subscriptions, cancel old responses and clear private UI. |
| Member editing profile | Validate fields and expected revision. Submit once. Keep draft separate from confirmed profile and dependent state. | Acknowledgement refreshes completion and affected matches. Failed or partly committed writes reload server state and preserve unsaved fields with retry. |
| Member hides, restores or revokes | Store affirmative visibility evidence separately from active intentions. Publish no personal projection for ambiguous consent. | Remove from pagination, direct discovery, saved profiles and invitations. Keep authorized history and minimal public-place identity. Never write consent from a listing. |
| Owner edits an approved place | Keep the last permitted published revision separate until new content passes review. | Recheck verification and freshness on publication, renewal and reactivation. Show an error and keep prior availability on denial. |
| Sender requests A | Require valid target, account, context, current inventory for new inquiries, reciprocal block checks, sender prerequisites and allowance. | Exact pending duplicate returns existing request. Reverse pending shows Respond. Different subjects remain independent. Personal disclosure is never implied. |
| Recipient accepts A | Update pending request, subject grant, pair room, participant indexes and notification transactionally. | Both views converge on Message for A. B remains untouched. Decline and withdrawal cannot race into two outcomes. Recheck applicable permissions at decision time. |
| Owner fills or closes | Reject new inquiries. Proposed treatment for still-pending inquiries is to archive them without granting permission. | Existing accepted conversations stay authorized unless revoked. Mark old cards unavailable and retain permitted history. |
| Block or account restriction | Deny new grants and sends across contexts where restricted. | Unblock does not reinstate revoked grants. Remove stale recommendations and show read-only history where authorized. |
| Applicant and owner | Keep submission, shortlist, selection, decline, withdrawal, rejection and occupancy distinct. | Reject stale decisions and refresh both actors. Last-bed allocation is atomic. Removal cannot silently reassign inventory. |
| Staff and account jobs | Check capability for each operation. Keep verification, support, broadcasts, export and deletion independently authorized. | Show actual job state. Private evidence stays restricted. Preserve permitted anonymized history. |

## Data and interface changes for approval

- Keep Authentication UID, existing member and listing IDs and approved versions. Use the current callable names. Extend read models with context identity, permission state, nullable fit, source revision and eligibility reasons. Require the backend to derive the acting UID and validate record relationships.
- An absent listing ID denotes personal consent. A present listing ID must match a valid publisher. Use stable canonical pair plus subject for idempotency and grants. Keep one thread with subject metadata for messages. Preserve legacy pair indexes for old readers without treating them as blanket permissions. A client-supplied score cannot grant access or establish evidence.
- Store per-recipient monthly markers within the existing sender period. Within one transaction read the appropriate locks, ledger, previous recipient marker and current subject permission. Only a first distinct outbound recipient consumes a unit. Include the UTC period inside transaction retries. Preserve the prior counter, recognize provable charges and never reset a period early. New periods start at zero.
- Keep the existing TypeScript evidence model and generated server equivalents. Recompute at trusted boundaries when either revision changes. Return safe explanations only. Clear in-flight state even on rejection. Use authorized by-ID hydration for saved and relationship references. Never use a loaded discovery page as the source of existence.
- For old visibility flags lacking provenance, keep the underlying value and require a member confirmation event before personal projection. For legacy permissions lacking a subject, retain readable shared history and require positive evidence before sending. No silent write-through conversions or deletion of existing records.
- Deploy-compatible sequence for later authorized work is additive readers, validated server operations and rules, then UI consumers and reconciliation checks. Roll back through compatible readers with privacy checks intact. Do not run live conversions or deploy from this branch.

## Cross-feature verification contracts

| Test | Trigger and observable proof |
|---|---|
| A01 | Toggle F/H/T in all eight combinations. Existing listings, preferences, saved references and unrelated relationships survive. |
| A02 | Withdraw visibility while another session has a profile open. List, saved and direct lookup stop exposing the profile. Listing inquiry still works. |
| A03 | Submit, reject, revise and approve a room. Approval exposes one appropriate result. Pause removes it, failed resume leaves it paused and no self-score appears. |
| A04 | Both sessions read identical fit for one subject. Change each input, including fifth lifestyle response, consent, intent and rent. Old percentage disappears before a current result renders. |
| A05 | Race A, B and personal requests against the same peer. Separate permissions, one recipient charge, no duplicate events. Test recipients five and six, legacy counters and UTC rollover. |
| A06 | Accept A, close the room, follow up, block, unblock and retry. No new inquiry on the closed room or automatic restored rights. |
| A07 | Fail, delay or partially commit saves. Preserve draft, reconcile state, never announce success early and never restore another account's data. |
| A08 | Apply independently of connection, shortlist, select and record actual occupancy. Verify peer, owner, remaining applicants, discovery and notification outcomes. |
| A09 | Inspect a member as guest, moderator and admin. Confirm role changes propagate, protected evidence remains denied and all staff actions reflect persisted state. |
| A10 | Exercise sign-in, back, refresh, browser links, cursor invalidation, archived messages, exports and deletion with multiple sessions and failed network. |

These are target checks. Existing passes for portions of a journey do not mark the full contract accepted.
