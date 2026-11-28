# User Journey Flowcharts

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Main transitions

```mermaid
flowchart TD
    Entry[Landing / safe deep link] --> Browse[Guest Rooms]
    Entry --> People[Member People]
    Entry --> Draft[Authenticated partial listing draft]
    People --> Auth[Shared sign in / signup]
    Browse --> Detail[Stable-ID detail]
    Auth --> Resume[Restore requested destination]
    Detail --> Action[Save / Apply / Connect]
    Action --> Essentials{Action prerequisites met?}
    Essentials -->|No| Setup[Collect only missing essentials]
    Setup --> Review[Return to entity and review action]
    Essentials -->|Yes| Review
    Review --> Request[Trusted request or application]
    Request --> Inbox[Requests / applications / conversations]
    Draft --> Submit[Complete facts + authority]
    Submit --> Identity[Independent publisher identity]
    Submit --> Content[Exact content review]
    Identity --> Publish[Publish only when both approved]
    Content --> Publish
    Publish --> Manage[Applicants / pause / fill / reconfirm]
    Inbox --> Outcome[Private housing outcome + chosen ended intents]
    Manage --> Outcome
```

| Journey | Entry | Prerequisite | Database / side effects | Exit and UI response |
|---|---|---|---|---|
| Guest room seeker | Landing/Rooms | No mandatory setup | URL filters only until Save/Apply/Connect | Browse → detail → explicit authentication/action review |
| Seeker only | Signup or Rooms | Optional search preferences | private find_room/search bundle; no publication | Contact essentials only at action → request/application → Inbox |
| Provider only | List a room | Name + listing authority; identity only for publication | private draft/listing revision; preserve search domains | Submit → independent reviews → published inventory |
| Dual intent | Profile or action-specific setup | Explicit concurrent intents | separate personal/search/listing values | Browse and host without switching capability role |
| Change intent | Preferences | No inferred intent from role | revisioned activeIntents; explicit opt-in unchanged | Refresh eligibility; no silent listing fill or consent change |
| Provider then seeker | Existing inventory → Explore | Collect missing seeker answers optionally | add search domain; preserve listings/household requirements | Browse immediately; resume requested contact |
| Seeker then provider | Explore → List a room | Provider facts and authority | add listing domain; preserve personal/search answers | Recoverable draft → reviews |
| Skipped onboarding | Signup → Rooms | Browse permitted | unanswered/skipped metadata; prompt suppression | Inline invitation; essentials only on restricted action |
| Incomplete preferences | Discovery / fit details | No invented answers/score | valid partial patch only when user saves | Show missing evidence; continue browsing |
| Changed preferences | Inline editor / Preferences | Version check | patch + new revision; scoped invalidation | Same fit result refreshes across cards/details/applicants |
| Long return | Requested safe route | Restore account and persisted prompt state | no login migration; freshness prompt independent | Browse; reconfirm stale inventory explicitly |
| Existing/multiple listings | My listings | Owner access | independent listing revisions/availability; selected resident link explicit | Manage each listing/applicant set; global totals remain truthful |

## Failure and concurrent-action rules

Auth cancellation returns to the same entity without sending anything. Partial account setup retries the existing identity. Failed preference/draft saves retain user edits. Stale revision asks the user to reload/merge without inventing success. Removed/private/expired entity becomes neutral unavailability with a valid next action. Repeated/reverse requests reuse pair consent and do not charge again. Decline and block/revocation are checked server-side. Application decisions never mutate inventory. Filled/paused inventory disappears independently of application selection. Returning after expiry does not reconfirm through description edits.

Detailed entity transition tables are in the database report; positive/negative/concurrent coverage is in the test matrix. Every theoretical transition is not claimed exercised by this diagram.
