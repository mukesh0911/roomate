# Feature Dependency Mapping

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Component-level dependencies

| Component | Authoritative input | Actions | Records / notifications | Cross-screen and recovery |
|---|---|---|---|---|
| Room card | public room projection + viewer-safe fit | detail ID; bookmark; details expose Apply/Connect/report | saved own IDs; request/application commands only on reviewed action | inventory/fit refresh; entity unavailable and service errors distinct |
| Roommate card | member allowlisted person + goal/link/fit | stable person detail; bookmark; Connect through review | private Saved IDs; explicit person consent | opt-in/account/block/linked inventory invalidates eligibility |
| Applicant card | listing-owned application + fit snapshot | shortlist/select/reject; view answers/detail | trusted application transition + recipient notification | new stage refreshes Inbox/host; never fills room or unlocks chat |
| User profile card | owner private profile or peer allowlisted identity | edit/visibility/identity/action-specific setup | revisioned own patch; explicit publication | stale/save/upload error retains draft; no inferred household habits |
| Saved room card | own saved ID + independent entity loader | open/remove/retry | arrayUnion/arrayRemove; no contact quota | missing entity tombstone; outage preserves IDs |
| Connection card | participant request + current peer context | accept/decline/withdraw/block | trusted decision or allowed narrow withdrawal; notification/grant | reverse/duplicate atomic reuse; decline/revocation rules |
| Message card | authorized room history + authenticated attachment | send/retry/read/load older/report/block | atomic retry-ID message + room unread + notification | paged history; read-through cursor; blocked composer denied |
| Preference form | private domain bundle + schema/revision | answer/skip/save/discard | trusted preference patch + prompt state | completion and fit refresh; invalid/stale state stays editable |
| Fit component | canonical safe FitResult | open explanation; intentional missing-info editor | no write on viewing score | same revision/context result everywhere; null/zero separate |
| Listing detail | stable ID source visibility + reviewed projection | gallery/save/inquiry/apply/report | independent domain commands after eligibility | filled/private/removed neutral state; retry on service failure |

## Per-control traceability

[Control inventory](control-inventory.md) enumerates native controls, React ActionButton/Field declarations and custom event-bearing wrappers with source/event attributes. Each row has a feature-contract key from this report/API map. Inputs mutate local drafts until their owning form's save; navigation has no domain write. Mapped arrays produce additional runtime instances. Conditional controls are not marked exercised without evidence.

Every domain command must check current permissions, target status, block/revocation, expected state/revision and idempotency before side effects. If two users conflict, transaction/revision checks decide the outcome; UI must reload the authoritative result and retain any unsent text. Notification creation belongs to the same atomic operation where required. No successful toast precedes persistence.
