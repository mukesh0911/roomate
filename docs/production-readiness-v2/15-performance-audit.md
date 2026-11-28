# Performance Audit

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Launch target and evidence

Accepted synthetic target: 10,000 accounts, 5,000 active listings, 100 concurrent users. No 100-user load run or deployed cold-start measurement was performed at this checkpoint. Production-scalability claims are **Not verified**.

Targets: discovery p95 ≤2 s; core mutation p95 ≤1.5 s; unexpected error rate <1%; representative mobile LCP ≤2.5 s and CLS ≤0.1. These are chosen project gates, not measurements from the local screenshots/build. Report sample count, duration, warm/cold distribution, network/hardware, exclusions and fixture distribution.

## Confirmed structural risks

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| [NM-015](01-codebase-audit.md#nm-015) | Medium | Management and inbox collections have unbounded listeners | Verified source |
| [NM-016](01-codebase-audit.md#nm-016) | Medium | Global invalidation refreshes unrelated discovery readers | Verified source |
| [NM-017](01-codebase-audit.md#nm-017) | Medium | Saved hydrates every bookmark concurrently | Verified source |
| [NM-018](01-codebase-audit.md#nm-018) | Medium | Filter typing performs a new remote search per keystroke | Verified source |
| [NM-025](01-codebase-audit.md#nm-025) | Low | Legacy CSS payload contains many inactive screen rules | Verified source |
| [NM-029](01-codebase-audit.md#nm-029) | Medium | Identity review refuses large owners without an implemented server fallback | Verified source |

Discovery V2 performs a bounded 240-candidate server scan, applies predicates before producing results, then rereads source/owner for matching candidates. Sparse filters retain continuation correctly, but can amplify reads and sequential latency. Candidate People reads can query up to 30 active listings per profile. Measure scanned/result ratio, source/owner reads, p95 and cost under skewed city/locality filters before selecting the indexed query correction.

General management listeners are unbounded; all staff queues subscribe even on inactive tabs. Saved has unbounded Promise.all detail requests. Compatibility synchronization loads all active matching applications and starts transactions concurrently. Pair request/decision paths also query pair histories or user rooms; validate long-history limits and use stable indexes where proven.

## Measurement and implementation order

1. Separate staging with synthetic dataset only; no production export. Seed owner/seeker/dual intents, sparse filters, stale/private/removed records, long histories and multiple applications/listings.
2. Run ramp-up then steady 100-user workloads for at least 15 minutes, plus cold-start samples; record retry contention separately from unexpected failures.
3. Capture per-operation latency, read/scan counts, mutations, job backlog, browser LCP/CLS and bundle/image transfer sizes. Do not log source payloads.
4. Implement bounded pages/active subscriptions/scoped signals/filter drafts first. Add indexed predicates where measurement shows scan amplification; retain stable cursor binding and exact filters-before-pagination.
5. Repeat the same workload and correctness cases. Optimizations cannot bypass consent, freshness, review or privacy checks.

Static/dynamic Firebase import notices are present in successful build output. Do not claim lazy loading eliminates SDK transfer while the same modules remain statically imported. Original UI assets/typography stay intact unless a measured optimization preserves appearance.
