# Proposed Architecture

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Retain and extend the current system

```mermaid
flowchart LR
    UI[Original NestMate React UI] --> Eligibility[Action eligibility + typed domain adapters]
    UI --> Prompt[Pure preference prompt manager]
    Prompt --> History[Owner-only prompt history]
    Eligibility --> Pref[updatePreferencesV2]
    Eligibility --> Existing[Existing listing / request / application commands]
    Pref --> Sources[Private versioned preference domains]
    Existing --> Sources
    Sources --> Events[Scoped revision events + bounded jobs]
    Events --> Index[Allowlisted discovery indexes]
    Sources --> Engine[Single canonical fit engine]
    Index --> Query[Server-filtered paged discovery]
    Engine --> Query
    Query --> UI
    Existing --> Consent[Consent / applications / inventory kept independent]
    Existing --> Audit[Immutable staff/domain audit]
    Existing --> Metrics[Privacy-safe operations metrics]
```

## Module contracts

Every row below is a module boundary, not a proposal for 22 new services or a replatform.

| Module | Inputs | Outputs | Relationships, failure and security |
|---|---|---|---|
| Authentication & identity | Firebase token + provider result | session / private publisher review | Auth, users, verifications; recover partial setup; identity staff only |
| Personal profile | self-confirmed introduction/habits | private profile; allowlisted disclosure | own source; dirty patch/revision; no inference from a house rule |
| Intent management | explicit concurrent choices | find_room/team_up/have_room flags | private search bundle; listing-linked resident validation |
| Seeker | search choices + essentials | discovery inputs / contact-ready status | preferences + discovery; browse requires no quiz |
| Provider | authority + actual inventory | draft and applicant workspace | listings + identity/content services; owner only |
| Listing | draft facts and review revision | published facts / availability | source, revision, audit; draft and submit validators differ |
| Preference management | typed answer patches | revisioned domain bundles | trusted command; invalid/stale/domain-mixed writes reject |
| Preference collection | context + completeness + history | inline invitation or action prerequisite | pure decision engine; private prompt state |
| Compatibility | normalized confirmed sources | nullable fit + factors/coverage/revision | one generated pure engine; private answers never returned |
| Recommendations | explicit discovery predicates + fit | bounded candidate pages + individual badges | existing Newest default; no global Best match or ML service |
| Rooms discovery | location/unit/range/date/type/sort/cursor | public accommodation page | indexed server query; source visibility/freshness checks |
| People discovery | member + target locations + cursor | opted-in people page | membership, block, intent, account and resident-source checks |
| Search/filter | applied URL filter draft | canonical query and reset cursor | location autocomplete; no unsupported arbitrary full-text promise |
| Saved | explicit bookmark IDs | independent entity pages/tombstones | owner-only; bounded hydration; per-item retry |
| Applications | listing answers + actor transition | application stage + notification | trusted atomic handler; stable application ID |
| Connections | introduction + pair context | request / grant / allowance result | trusted transaction, block/revocation, dedup, UTC ledger |
| Messaging | active grant + retry ID + optional object path | message head/history and read cursor | participant-only, paged; preserve draft on retry |
| Notifications | domain event + typed destination | stored receipt and read state | recipient-only; bounded pages; stable IDs |
| Availability | owner pause/fill/reconfirm | immediate discoverability/freshness | listing command; explicit confirm only |
| Reporting/blocking | target + reason / block decision | moderation receipt / revoked communication | validated intake; pair-wide denial and private reports |
| Staff/moderation | trusted grant + exact reviewed revision | review/support/staff audit | separate capabilities, stale guards; no source approval bypass |
| Monitoring | operation/outcome/timing/counters | metrics/alerts and release evidence | no raw answers/contact data; environment-specific dashboards |

## Interface and rollout decisions

- Add a shared registry and discriminated PreferenceAnswer type. User preference commands accept an expected revision and a domain-limited patch; return saved revision/completeness. Reject unsupported schema versions with refresh-required feedback.
- Keep canonical answers on owner-private source data; never turn a client-readable projection into an authority. Introduce one versioned bundle and a conservative legacy adapter; compatibility mirrors, if needed during rollout, are written only by that adapter/command.
- Publisher requirements remain per-listing and use the existing versioned listing command. Do not copy them into personal habits. Draft save accepts partial valid fields; submission validates the complete material schema.
- Store prompt history at users/{uid}/preferencePromptState/{context}; owner-only rules explicitly cover that subcollection. It contains no answers/contacts and grants no capability. Account switch clears session-only prompt/UI state.
- Prefer scoped changes to current hooks/services. Bounded query contracts include page items, continuation and recovery; aggregated totals are independent from loaded-page size.
- Hard eligibility filtering uses explicit requirements/filters; soft fit remains explanatory. Trust and identity approval are never compatibility points.
- Rehearse additive changes in separate staging. Keep existing IDs and previous approved listing content. Existing working UI remains the visual baseline.

## Review checkpoint

Approve the findings/severities, preference registry and prompt policy, narrow staff/write boundaries, bounded query approach and separate staging rollout before runtime remediation. No production promotion or data migration is authorized by this documentation checkpoint.
