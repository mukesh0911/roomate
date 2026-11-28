# Complete Functionality Checklist

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Checklist semantics

Implemented describes source wiring. Local verified requires a named current test/probe. External Not verified means no remote/provider/device evidence was obtained. A visible control, passing build or historical report never upgrades a row to complete.

| Capability | Existing implementation / local evidence | Partial/missing/broken or unverified | Dependencies / open issues |
|---|---|---|---|
| Signup/login/logout | Implemented; local email workflows exercised | Real provider/email delivery not verified | AuthModal/useAuth; preserve intended destination |
| Google/reset/session recovery | Wired with cancellation/error/setup recovery | Deployed Google/blocked popup/reset delivery not verified | Auth staging setup |
| Rooms/people/details | Implemented; canonical current routes | Cloud V2 endpoint fails 404; launch load pending | V2 gateway + member/public policy |
| Search/filter/sort | Server filtering/cursor and unit sort implemented | Landing Any budget / PG handoff fail; typing bursts | NM-018/019/021 |
| Saved/unsave | Actual ID storage + independent loaders | Large fan-out / per-record recovery incomplete | NM-017 |
| Profile save/discard/avatar | Wired and locally exercised | Unrelated completeness, concurrent writes, orphan lifecycle | NM-008/010/034 |
| Progressive preferences | Partial raw preference editor | Typed states/registry/trusted revisioned API missing | NM-002/006/007/009/032 |
| Fit/explanations | Single canonical-v3 engine and nullable evidence | Partial factor coverage defect; expanded cross-view matrix needed | NM-014 |
| Create/edit/remove room | Persisted draft/review/soft removal wired | Partial draft and explicit unknown facts fail | NM-011/012/013/035 |
| Identity/content/publication | Independent review handlers exist | Direct admin bypass; owner identity progress; high-owner boundary | NM-003/029/030 |
| Availability/freshness | Pause/fill/reconfirm independent of selection | Deployed propagation and full legacy expiry matrix pending | 14/45-day policy retained |
| Applications | Questions, stages, withdrawal/selection independent | Multiple/stale/changed-question matrix extended in test plan | No automatic reservation or chat consent |
| Connect/accept/decline | Trusted pair/quota/consent transactions | Deployed and abuse/load acceptance pending | 5 outbound pairs/month; no new payments |
| Messaging | Paged head/history, retry IDs, drafts, attachments | Attachment negative cases and physical offline/keyboard checks | participant + current grant enforced |
| Notifications | Real stored/receipt/read records and destinations | Receipt retry and bounded list gaps | NM-015/031 |
| Report/block/unblock | Real receipt, pair-wide deny, revocation preserved | Abuse budgets and all stale-session variants pending | NM-033 |
| Host dashboard/staff queues | Actual source/application data | Unbounded listeners, retry states, launch-scale totals | NM-015/036 |
| Support | Persisted receipt + audited staff handling | Anonymous direct creates/rate protection mismatch | NM-033 |
| Export/broadcast/deletion | Environment-gated/disabled as documented | Not enabled or certified by this audit | Deletion remains disabled |
| Staging/production readiness | Compatible tooling exists | Separate project, full deployment/monitoring/rollback pending | NM-004/005; no production mutation |

Use the companion control inventory for each declaration/handler, not only this feature summary. The test matrix names positive/negative/edge cases still required. No feature is marked universally complete in this audit.
