# API and Service Dependency Map

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Service map

| API/path | Inputs | Records/output | Security and errors |
|---|---|---|---|
| readDiscoveryV2 | places/place/people/person; filters/ID/cursor | V2 indexes + current source; safe DTO | public Rooms; active member People; bounded page and recovery |
| readDiscovery (legacy) | landing stats/featured and old adapters | legacy gateway source projection | retain only supported consumers; reconcile entrypoints before retirement |
| getInteractionContext | target UID, optional listing/room | pair history/grants and peer-safe identity | member; block, account and revocation enforced |
| sendConnectionRequestV2 | target, context, introduction | pair lock/request/month ledger/notification | active sender essentials; quota and dedup transaction |
| decideConnectionRequestV2 | request ID + accept/reject | request/grant/room/index/notification | current recipient; stale/block/revocation guards |
| getRequestAllowance | current UID | trusted current UTC month summary | owner only; do not reinterpret lifetime usage |
| submitRoomApplication | listing ID + note/answers | application/question snapshot/room context/notification | active applicant; listing-specific duplicates; consent separate |
| decideRoomApplication | application ID + next stage | application/system event/recipient notification | actor stage checks; selection not fill/unlock |
| manageListingV2 | listing ID/action/expectedVersion/fields | draft revision/availability/removal | active owner authority; proposed partial draft validation |
| reviewListingV2 | listing/version/decision/note | approved source/revision/audit/notification | content staff + independently approved identity |
| updateSupportTicket | ticket/status/expectedStatus/note | support record + handling audit | support staff capability and stale status check |
| manageStaffV2 | target email/role/active/expectedRevision/reason | registry + audit | superadmin; self/bootstrap changes forbidden |
| updatePreferencesV2 (proposed) | schemaVersion/expectedRevision/domain patch | saved revision/completeness/invalidation | owner; typed values; no publication/intent inference |
| Direct SDK writes (current) | profile/bookmarks/draft/messages/receipts/reports/identity | corresponding source documents | actual rules enforce; preference and admin gaps need narrower authority |
| Account jobs | export/broadcast/deletion capabilities | private jobs/files/status | remain disabled unless environment accepted; deletion remains disabled |

`updatePreferencesV2` is an additive interface, not yet implemented. Proposed request carries schema version, expected revision and an allowlisted domain patch. Response carries saved revision, field completeness and affected source revision. Invalid argument, unauthenticated, permission denied, failed precondition (stale/unsupported version), resource exhausted and transient unavailable remain distinct. A failed command must not be retried as a different operation or turned into success.

## Event and infrastructure dependencies

- users/listings writes → V2 projectors → index documents; current-source checks prevent serving stale/private records.
- users/listings changes → compatibility synchronization for active applications and application cards. Late events reread latest sources; volume needs bounded job processing.
- connections/applications/users/listings writes → global invalidation today; proposed scoped signals preserve current consent revalidation without cross-user storms.
- accountExports/broadcasts/deletion jobs → retryable workers; cleanup scheduler is separate deployed infrastructure. Source wiring is not proof of delivery.
- Auth provider setup, email delivery, actual Storage bucket/CORS, composite indexes, Eventarc/IAM and schedulers must pass real staging tests. Project IDs and bucket names come from environment provisioning, never guessed aliases.
- Current hosting workflow only deploys Hosting after an already accepted marker. The new pipeline must first deploy and accept compatible backend/rules/indexes into separate staging.

See the control inventory for event handlers and the database map for ownership. Raw tokens, contacts, quiz answers, identity bytes and environment credentials are never audit-log fields.
