# Database Relationship Diagram

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Current and proposed authoritative relationships

```mermaid
erDiagram
    AUTH_ACCOUNT ||--o| USERS : owns
    USERS ||--o| PRIVATE_USER_DATA : contacts
    USERS ||--o{ LISTINGS : publishes
    LISTINGS ||--o| LISTING_REVISIONS : stages
    LISTING_REVISIONS ||--o{ LISTING_REVIEW_AUDIT : reviewed
    USERS ||--o| VERIFICATIONS : submits
    USERS ||--o| OWNER_VERIFICATIONS : legacy_projection
    USERS ||--o{ APPLICATIONS : applies
    LISTINGS ||--o{ APPLICATIONS : receives
    USERS ||--o{ CONNECTIONS : participates
    USERS ||--o{ REQUEST_ALLOWANCE_MONTHS : uses
    CONNECTIONS ||--o{ COMMUNICATION_GRANTS : authorizes
    COMMUNICATION_GRANTS }o--|| CHAT_ROOMS : permits
    CHAT_ROOMS ||--o{ MESSAGES : contains
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ REPORTS : files
    USERS ||--o{ SUPPORT_TICKETS : submits
    USERS ||--o{ PREFERENCE_PROMPT_STATE : proposed_private_history
    USERS ||--o| DISCOVERY_PEOPLE_V2 : indexed
    LISTINGS ||--o| DISCOVERY_PLACES_V2 : indexed
```

| Record/path | Authority, ownership and integrity |
|---|---|
| Firebase Auth + users/{uid} | Stable identity + owner-private source; staff capability comes from admins registry, not user role |
| privateUserData/{uid}, userContacts/{uid} | Private contact storage; legacy contact values preserved read-only pending reviewed cleanup |
| users/{uid} preference bundle (proposed V2) | Separate personal/search/desired domains, schema/revision and typed state; single conservative legacy adapter |
| users/{uid}/preferencePromptState/{context} (proposed) | Owner-only prompt timestamps/version; explicit nested rules required |
| listings/{id}, listingRevisions/{id} | Stable owned inventory and staged exact content version; source approval fields require trusted authority |
| verifications/{uid}, ownerVerifications/{uid} | Private identity state plus compatibility projection; document paths require private authenticated byte access |
| applications/{id}, applicationPairs | Listing-specific intake, question snapshot, actor stage and duplicate guard; not reservation/consent |
| connections/{id}, connectionPairs | Directional pair locks and request provenance; duplicate/reverse-pending reuse |
| requestAllowances/{uid}/months/{YYYY-MM} | Trusted UTC monthly ledger; lifetime counter retained as audit only |
| acceptedPairs, listingPairs | Person/listing consent with revocation freshness; preserve legacy valid communication without creating new consent from selection |
| conversationPairs, chatRooms/{id}/messages/{retryId} | One stable pair room, paged immutable message history; participant and active-grant checks |
| notifications/{id} | Recipient-owned read/receipt; typed entity destination; not evidence of push delivery |
| admins, listingReviewAudit, supportAudit, staffAudit | Trusted capabilities and review provenance; direct source approval bypass is NM-003 |
| discoveryPlacesV2, discoveryPeopleV2 | Derived index records only; payloads reread authoritative source and apply visibility/block/freshness |
| Storage listing/profile/private identity/chat/export paths | Ownership/ref integrity and lifecycle; NM-001 and NM-034 require remediation |

## State transition contracts

| State machine | Allowed transitions | Failure/concurrency guard |
|---|---|---|
| Publication | partial draft → pending exact revision → approved/rejected; material edit stages new revision | expected content hash/version; identity approval independently required |
| Availability | active ↔ paused; active → filled/closed; valid owner can explicitly reopen | current approval/account status; pause/filled immediate; review cannot override it |
| Freshness | confirmed → needs confirmation at 14 days → discovery expiry at 45 days | explicit reconfirm; description edit never counts as confirmation |
| Application | pending → shortlisted/selected/rejected; applicant → withdrawn; selected → declined_by_applicant/rejected | actor-specific expected current state; no inventory side effect |
| Connection | pending → accepted/rejected/withdrawn; accepted → disconnected/blocked | pair transaction, decline history, quota and current revocation epochs |
| Message | draft → stable retry attempt → committed | same ID+payload idempotency; unauthorized/stale grant denies; keep draft |
| Notification | stored → receipt and explicit read independently | recipient only; duplicate receipt/read retries safe |
| Preference (proposed) | unanswered ↔ answered/skipped/derived NA through explicit validated patch | schema/domain applicability + expected revision; old values retained for audit |

Backfill is additive, restartable and report-driven. No migration runs on login, and no rollback restores private-source public reads. Source counts and stable identifiers must be verified before/after every rehearsal.
