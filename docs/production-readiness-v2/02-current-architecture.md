# Current Architecture

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Current runtime ownership

```mermaid
flowchart TD
    Browser[React Router App] --> Landing[Landing components]
    Browser --> Auth[AuthModal + singleton useAuth]
    Browser --> Shell[MarketplacePage]
    Shell --> Features[Discovery / Profile / Inbox / Hosting / Notifications]
    Browser --> Staff[StaffPage]
    Browser --> Help[HelpPage]
    Features --> Adapter[nestmateBackend + discoveryGateway]
    Landing --> Adapter
    Staff --> Adapter
    Help --> Firestore[(Firestore)]
    Auth --> Identity[Firebase Auth]
    Auth --> Firestore
    Adapter --> Callable[Trusted callable handlers]
    Adapter --> Firestore
    Adapter --> Storage[(Storage)]
    Callable --> Firestore
    Callable --> Fit[Generated canonical-v3 engine]
    Firestore --> Events[Projection / compatibility / global invalidation triggers]
    Events --> Firestore
    Features --> Listeners[Owner/participant listeners + global discovery signal]
    Listeners --> Firestore
```

- URL parameters own discovery filters, category, detail ID and selected conversation. React owns screen state; the removed imperative renderer is not a runtime owner.
- Firebase Auth has a shared external-store singleton and account-generation guards. Own profile/private contacts hydrate separately. Initial profile creation is account setup, not a legacy backfill.
- Zustand retains UI/auth-modal state and older search fields. Marketplace reads URL filters; several landing modules still write unused store filters.
- Private source users/listings are served through allowlisted callable payloads. V2 index documents narrow candidates; details reread source/owner and freshness.
- Existing direct browser writes include bookmarks, profile fields, draft creation, messages, receipts, reports, support and identity review. Trusted handlers own new request accounting, application decisions, content review, staff administration and support handling.
- Message head is limited to 50 with older-page loading. General useRecords listeners are unbounded. Full management totals currently rely on those loaded collections.
- Shared fit code is generated from TypeScript and checked for drift. Legacy helpers/adapters remain and require symbol-level retirement analysis.

## State boundaries

| Entity | Current states / authority | Important invariant |
|---|---|---|
| Listing | source status plus content revision and identity approval | Publication, availability and freshness are distinct; current status field partly combines them |
| Application | pending → shortlisted/selected/rejected; actor withdrawal/decline | Selection neither fills inventory nor creates new consent |
| Connection | pending → accepted/rejected/withdrawn; accepted → disconnected/blocked | Trusted pair locks and UTC monthly ledger for new requests |
| Conversation | stable pair room with separate communication grants | Unblock does not restore prior consent |
| Message | local draft/attempt → committed immutable retry ID | Atomic message, room preview/unread and notification |
| Notification | stored → deliveredAt / readAt | Receipt is not explicit read; storage is not push delivery |
| Preferences | values plus legacy completion flag | Answer-state/version/revision model incomplete |

Production deployment, actual trigger delivery and external providers are not represented by a local pass. See the API/data maps for exact sources and capabilities.
