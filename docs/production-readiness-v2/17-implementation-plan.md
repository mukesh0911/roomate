# Prioritized Implementation Plan

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Phase A — prepared review package

The 20 reports, baseline, control inventory, findings, legacy reconciliation and fresh verification artifacts are the concrete first deliverable. Review the architecture/schema/prompt/rate/retention decisions before runtime changes, as explicitly requested. Existing uncommitted source is preserved; no reset/rewrite is part of this audit.

## Phase B — dependency-ordered work after checkpoint

| Priority/package | Findings / changes | Dependencies | Completion gate |
|---|---|---|---|
| P0 authorization/integrity | NM-001/002/003/033: authoritative upload ownership, typed preference writer, narrow source approval capability and intake abuse protection | Approved schema/capability policy; additive backend/rules first | New exploit probes deny misuse; legitimate owners/staff/guests still work |
| P0 environment integration | NM-004/005: separate staging bootstrap and missing compatible backend | Provision approved separate Firebase project/credentials | Actual staged endpoints, rules, indexes and trigger delivery accepted |
| P1 preference foundation | NM-006–010/014/032: registry, answer state, scoped drafts/revisions, pure prompt manager, fit evidence | Trusted preference command and conservative legacy adapter | State/cooldown/concurrency/private-projection tests pass |
| P1 hosting/data truth | NM-011–013/029/030/034/035: partial drafts, explicit facts, strict dates, identity progress/bounds and upload lifecycle | Shared registry and approved retention process | Recoverable drafts; exact review; no publication/availability regression |
| P1 discovery/communication | NM-015–019/021/031/036: bounded pages, scoped refresh, applied filter drafts, entry links, receipt retry, staff recovery | Query/revision contracts; preserve all pair/quota states | Independent user + stale/retry tests; same source/result contexts |
| P2 original UI quality | NM-020/022–024/027/028: truthful stats, targets, semantic cards, scoped tokens and copy | Approved old-UI baseline and functional contracts | Eleven widths, effective pointer targets, keyboard/focus/contrast and real devices |
| P3 measured cleanup | NM-025/026 and performance measurements | Correct bounded functionality and visual baseline | Symbol/selector consumer proof, same-workload improvement and no regressions |

Do not batch unrelated corrections without shared cause. Each task records root cause, changed files, dependencies, tests and remaining risk. No changes to canonical weights, five-request business quota, consent/application separation, explicit publication, stable IDs or disabled services are bundled as cleanup.

## Phase C — new separate staging (not yet provisioned)

Use environment-supplied `NESTMATE_STAGING_PROJECT_ID`; it must differ from the existing configured production project. Register a dedicated web app, exact bucket/config, Auth domains/providers/email templates, Firestore/Storage, compatible Functions in the existing region, required Eventarc/IAM/schedulers and CI staging credentials. No production data copy. Synthetic launch dataset only.

Pipeline: validate source/security → staging backend/rules/indexes deployment → reviewed dry-run/apply rehearsal → real service and provider acceptance → set reviewed readiness marker → staging UI acceptance. Production promotion remains explicit/manual with independent credentials/environment review. Never pre-set deployedAcceptance to make bootstrap pass.

Stage attestation/rate controls with allowed client/error recovery. Per-operation budgets and alert thresholds are reviewed configuration, separate from monthly pair allowance. Identity retention/token cleanup requires an inventory and concrete reviewed lifecycle; this package does not authorize deleting legacy assets.

## Phase D — release evidence and rollback

Retain prior compatible Hosting/backend artifacts and service rollback switches. Additive backfills preserve source counts/IDs and checkpoint resumes. Rehearse disabling operations and reverting UI without reopening private reads or deleting source history. Monitor auth/setup, discovery read/latency, quota, retry, review backlog and job errors. Require the launch load, physical-device and deployed OAuth/email/index/worker evidence before readiness review.
