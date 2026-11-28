# A01–A52 current reconciliation

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

Resolved means only the stated source/local evidence. Superseded means the old implementation no longer owns the behavior; it is not a universal pass. Not verified stays outside confirmed defect closure.

| Prior ID | Historical finding | Current classification | Evidence / remaining boundary |
|---|---|---|---|
| A01 | Landing location/budget handoff | Reproduced | NM-019 unbounded-budget handoff remains broken; other URL filters implemented. |
| A02 | City treated only as locality text | Superseded | Current city/locality URL and V2 canonical predicates exist; autocomplete refinement NM-018. |
| A03 | Move-in/category handoff | Reproduced | NM-021 PG/coliving landing contract remains incorrect. |
| A04 | Fictional featured inventory | Resolved (bounded evidence) | Featured reads real gateway records; no fictional featured fallback in inspected source. |
| A05 | Featured heart disconnected from Saved | Resolved (bounded evidence) | Existing/current workflow Saved tests cover actual bookmark persistence; no universal entrypoint certification. |
| A06 | UID coerced to chat profile index | Resolved (bounded evidence) | Current chat profile URL uses stable UID, not numeric array position. |
| A07 | Chat photos bypass Storage | Superseded | Authenticated private Storage attachments replace old placeholder; lifecycle NM-034 remain. |
| A08 | No unread write model | Resolved (bounded evidence) | Atomic message/unread and read-through cursor exercised in current workflow. |
| A09 | All message separators Today | Superseded | Current message mapper uses actual timestamps; full multi-day rendering is Not verified. |
| A10 | Invented staff rent | Resolved (source) | Staff displays actual reviewed monthlyRent; invented rent removed. |
| A11 | Non-active staff listings shown Active | Superseded | New staff queues replace old status dashboard; all new states still need matrix. |
| A12 | ID metadata mismatch | Superseded | Exact private document/type review exists; owner progress NM-030. |
| A13 | Ban versus listing visibility | Resolved (source/local subset) | V2 place loader checks active owner before serving; actual deployed sanctions remain unverified. |
| A14 | Broadcast saved presented as delivered | Superseded | Broadcast remains disabled unless environment accepted; no new delivery claim. |
| A15 | Staff grant called invitation | Superseded | Trusted manageStaffV2 records grant/audit with superadmin capability; deployed access pending. |
| A16 | Fake purge/reset successes | Resolved (source) | No active purge/reset control or fabricated purge success. |
| A17 | Resolve before sanction succeeds | Not verified | Report/sanction failure/retry combinations not re-exercised in this checkpoint. |
| A18 | Applicant decline before backend completion | Resolved (local subset) | Independent application actor transitions exercised; stage and inventory remain separate. |
| A19 | Applicant refresh | Resolved (local subset) | Real owner application listener/current browser workflow; pagination NM-015. |
| A20 | Saved/Connections only hydrate loaded entities | Resolved (local subset) | Saved independent stable-ID/tombstone/outage recovery; fan-out NM-017. |
| A21 | Shared links depend on first discovery page | Resolved (local subset) | V2 place/person actions resolve ID without first-page lookup. |
| A22 | Internal versus browser history | Superseded | React Router/URL own navigation; exhaustive Back/Forward/scroll is Not verified. |
| A23 | Footer legal/help routes absent | Superseded | Dead footer legal placeholders replaced with supported Help/Profile links; approved standalone legal content remains unverified. |
| A24 | Clipboard success not awaited | Superseded | Old imperative sharing control removed; clipboard-denial feature is not certified. |
| A25 | Invented comparison inputs | Reproduced | NM-014 partial coverage/missing-factor disclosure defect; fabricated inputs otherwise removed. |
| A26 | Basic edit erases localities | Superseded | Localities draft retained, but personal/search location coupling NM-009 remains. |
| A27 | Avatar commits before Save | Superseded | Avatar stages until Save; orphan lifecycle NM-034 remains. |
| A28 | Quota points at absent upgrade | Superseded | Trusted monthly V2 ledger replaces lifetime quota; no new payment flow. |
| A29 | Raw user/listing source public reads | Resolved (fresh negative probe) | SEC-private-peer denies private source read; allowlisted callable projections in source. |
| A30 | Moderator blanket admin authority | Resolved (local subset) | Separate moderator/admin/superadmin boundaries tested; NM-003 broad admin source write remains distinct. |
| A31 | Delegated action attributes in untrusted markup | Superseded | Active renderer replaced by React; no blanket claim about every dormant HTML helper. |
| A32 | Stale ID review | Resolved (local subset) | Exact inspected identity path/version and separate content review; NM-029/030 remain. |
| A33 | Historic token/retention exposure | Not verified | Historic tokens/retention require real inventory; NM-034. |
| A34 | Deletion report fields mismatch | Not verified | Account deletion remains disabled; old local coverage does not enable release. |
| A35 | Wrong bucket/shared-history deletion | Not verified | Actual bucket/shared-history retention remains staged disabled capability; no production claim. |
| A36 | Active/freshness policy contradictions | Superseded | 14/45-day source rules retained; deployed full lifecycle/freshness is Not verified. |
| A37 | Multiple matching engines | Superseded | Active current V3 fit engine generated; dormant/adapters NM-026 and coverage NM-014. |
| A38 | Incomplete settings/data/unblock | Superseded | Explicit visibility/block settings wired; disabled services remain disabled; partial prefs NM-032. |
| A39 | Manufactured staff activity | Reproduced | NM-020 fake landing aggregate fallbacks remain; old staff activity dashboard removed. |
| A40 | Contradictory dormant services | Reproduced | NM-026 dormant helper/report inventory needs retirement reconciliation. |
| A41 | Source suites cannot execute | Resolved (fresh source run) | Current broad source tests execute with no import failure; skipped cases reported separately. |
| A42 | Old browser suite uses removed routes | Not verified | Current suite uses current routes; all historical Playwright suites were not rerun or retired. |
| A43 | Hosting bypasses validation | Reproduced | NM-004 staging backend bootstrap/readiness ordering gap; direct deployment scripts and remote policies need review. |
| A44 | Stale capability documentation | Reproduced | NM-026 stale old reports; this indexed package records current boundaries. |
| A45 | Duplicate responsive input IDs | Not verified | useId exists; exhaustive DOM ID/assistive-technology audit not performed. |
| A46 | Draft/location boundary inconsistencies | Reproduced | NM-009/011/012/032 preserve concrete domain/draft boundaries requiring correction. |
| A47 | Language/background push promises | Superseded | Disabled/unverified services remain out of enabled release scope; no fake integration. |
| A48 | Abuse/deployment controls | Reproduced | NM-033 server/source abuse gaps; deployed controls/alerts are Not verified. |
| A49 | Screening/application intake disconnected | Resolved (local subset) | Application question snapshot/intake and stage workflows exercised; larger questionnaire matrix pending. |
| A50 | Dormant automatic verification | Superseded | Deprecated automatic verification throws; dormant retirement NM-026. |
| A51 | Sitemap advertises missing routes | Not verified | Sitemap not re-accepted in this audit; prior route-only claim remains historical. |
| A52 | Production badge on demo | Superseded | Current staff UI has no production-ready badge; real environment acceptance remains explicit. |
