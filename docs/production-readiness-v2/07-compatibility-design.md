# Compatibility Engine Design

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Current canonical contract to preserve

`compatibilityV3.ts` is the authoritative pure engine; checked-in Functions output is generated and drift-checked. UI receives `kind`, nullable `score`, `factors`, `missingFactors`, `conflicts`, `coverage`, `engineVersion` and source revision. It never receives raw private habits.

| Context | Approved factor weights |
|---|---|
| Room fit | budget 25; location 20; declared eligibility 20; household 20; room/occupancy 15 |
| Team-up | location 25; budget 25; lifestyle 30; room preferences 10; occupancy 10 |

- Score is the rounded sum of earned known-factor points; unknown data earns no points. It is not normalized to pretend unknown factors match.
- At least three known factor buckets are required for a percentage; lifestyle requires at least five actual comparisons. Unknown is `null`, known mismatch may be `0`.
- Current cross-city adjustment multiplies by 0.6 and caps at 60. Explicit gender conflict caps at 40. Keep conflict explanations adjacent to the score.
- Verification contributes no fit points. Hard eligibility is separately evaluated; a soft score alone does not authorize interaction/publication.
- Resident host comparisons use linked household/listing context, not a landlord personality score. Team-up comparison is symmetric for the same sources.

## Confirmed gap and minimum correction

NM-014 reproduces partial room/occupancy coverage: room known, occupancy missing still marks the full 15-weight factor covered. Preserve bucket weights/score thresholds while adding accurate sub-evidence/missingness. No new preference fields gain weight in this release. Any scoring formula or threshold change needs a separately reviewed engine version and golden cases.

## Revision and privacy boundaries

Profile/listing edits must invalidate both explanation and score across discovery/detail/applicant/application card views. Expected-revision preference writes prevent silent source overwrites. Background synchronization rereads current sources in a transaction; bounded/resumable processing must replace unbounded fan-out without letting late events restore old fit. Cache keys include source revisions, context and engine version. Invalid legacy types are normalized conservatively; uncertain habits are not confirmed.

## Test evidence and required extensions

Fresh logic probes establish insufficient input returns null and a team-up A/B versus B/A case returns the same 64. They do not prove all combinations. Required regression cases include empty/partial/complete evidence, known zero, exact threshold boundaries, explicit conflict caps, city aliases, each partial subfactor, source updates, delayed jobs, applicant/detail/card equality, resident contexts and private-payload field allowlists.

## Pet semantic evidence

NM-037 reproduces a separate source/meaning problem: the current personal answer labelled Pet-friendly stores `pets=yes`, which the room engine interprets as a conflict with No pets. This label does not establish ownership. The proposed registry separates pet ownership, desired acceptance and allergies; mixed legacy answers require reconfirmation. Preserve the current bucket weights and thresholds while correcting which evidence is eligible for comparison.
