# Matching review • decision M1

**Recommendation for approval:** Withdraw the generic High Match label and the fixed 70% cutoff until ranked outcomes can be calibrated. Keep ordinary discovery and explicit filters. Offer “Fits my requirements” for complete evidence that meets the member's declared requirements. Offer “Best match” as a sort. Neither should grant permission to contact someone. Preserve the old URL key as a visibly explained transition, never silently activate different filtering semantics. Retain the Inbox 85% control only as a clearly labeled optional numeric filter for valid scores. Unknown scores remain accessible in All.

## Evidence

[42 controlled cases](fit.json) use the current generated Functions code. The room costs ₹12,000 per month in Baner, Pune. The base member seeks a private single room there. Change one condition at a time. All 18 Team Up pairs returned equal numbers when arguments were reversed. This is a symmetry check, not a guarantee of UI parity or a user outcome study.

| Minimum score | Missing required evidence admitted | Other cases flagged for review as unsuitable admitted | Aligned controls retained |
|---|---:|---:|---:|
| 60 | 13 | 7 | 3 |
| 70 | 13 | 7 | 3 |
| 75 | 11 | 7 | 3 |
| 80 | 8 | 5 | 3 |
| 85 | 5 | 5 | 3 |
| 90 | 5 | 3 | 3 |
| 95 | 1 | 3 | 3 |
| 100 | 1 | 0 | 3 |

These are shared-engine threshold comparisons before additional UI guards. The second column tests approved evidence requirements. The third uses proposed affordability, city and explicit restriction checks. Other exploratory cases are reported separately in the data. This designed set overrepresents edge cases. Do not use these counts as market error rates or to optimize a cut point.

| Decision boundary | Current calculation | Consequence |
|---|---|---|
| Four comparable habits | Team 70, live-in room 80 | Both reach 70 despite failing the approved minimum of five. |
| Five comparable but conflicting habits | Team 70, room 80 | Evidence quantity does not imply agreement. Explain disagreements. |
| Missing budget | 75 on both engines | The room display adapter may suppress this. Backend must still return null. |
| ₹6,000 budget versus ₹12,000 rent | 75 | Zero budget points leave 75 other points. Do not recommend as affordable. |
| ₹8,999 → ₹9,000 and ₹10,199 → ₹10,200 | Room 75 → 87 and 87 → 95 | One rupee can change rank sharply. Application of the budget maximum is independent of the provisional weight curve. |
| No smoking rule versus regular smoker | 96 | A hard conflict loses only four points. Flag the conflict independently of the sum. |
| Unknown pet ownership against no pets | 100 | Other known habits can conceal a missing applicable restriction. |
| No household in a nonresident listing | 100 with no lifestyle evidence | An inapplicable factor should be excluded. One satisfied rule alone currently changes this to 80. |
| Incomplete listing without eligibility and household evidence | V3 null → V2 45 | The final room resolver rebuilds a legacy number despite receiving an authoritative null. |

## Product contract

1. **Eligibility first.** Validate account, ownership, visibility, available inventory, category, blocks and viewer access. Ordinary browsing can include eligible unscored candidates. A listing may be public without a discoverable resident.
2. **Context next.** Team Up uses an unordered pair and both current preference revisions. Room fit always uses the seeker's UID and that exact listing ID, published revision, effective price unit and relevant household revision. Both viewers compare the same inputs. A host's other room, a prior application or the first listing in an array cannot substitute. Two resident members without a selected listing see Team Up fit only when both participate in that context.
3. **Evidence.** Require location, comparable positive monthly budget/rent or two budgets, room and occupancy choices or supported explicit flexibility, applicable eligibility and answers to every mandatory household restriction. Require five distinct relevant comparisons for Team Up and live-in households. Deduplicate repeated dimensions and never infer pet ownership from friendliness. For a nonresident room, assess explicit restrictions independently and omit the household lifestyle weight where no shared household exists.
4. **Calculate once.** Proposed provisional room weights for budget, location, declared eligibility, household and preferences are 25/20/20/20/15. Team location, budget, lifestyle, room and occupancy are 25/25/30/10/10. Preserve raw evidence and conflict explanations. Round only the final result. These weights are current behavior under evaluation, with no evidence of predictive calibration. Retain as an explainable comparison during local validation only. Never call the score a probability.
5. **Filter and rank.** Proposed requirements filter excludes explicit hard conflicts, rent above a declared maximum, city mismatch and unmet required room/occupancy restrictions. Honor explicit flexibility. Never convert a soft lifestyle difference into a hard restriction. Rank eligible scored rows by fit, freshness, then stable ID. Place unknown fit after scored rows for match ordering. Do not drop them from ordinary price or date sorts. Preserve zero and 34 as real values when supported by current evidence.
6. **Show one truth.** Bind score, status, applicable factors, missing labels, conflicts, engine version and per-context input revision together. Render “More information needed” for incomplete evidence and “Updating match” during invalidation. Never expose peer answers. Only prompt the member for missing data they control. Hide stale scores immediately. A failed refresh offers retry. No numerical fallback from redacted profiles, history or client-supplied scores.
7. **Verify changes.** With two simultaneous sessions, change budget, a fifth lifestyle response, location, consent, intention, listing price, availability and household rules independently. Require the new revision on cards, detail, saved items, request, applicant view and conversation. Test the reverse order of delayed responses and refresh after failure. Preserve the original comparison context after reload. A notification links to current state without reusing an old badge.

## What the screenshots establish

The seeker pending card in [mobile evidence](mobile-0.jpg) shows 45%. The host's incoming request in [desktop evidence](desktop-0.jpg) shows 65% before the later profile and preference edits. These are the same two accounts and listing. The request also says “Applying for room” before the separate application. The disagreement is confirmed. The exact source of the host's 65 needs tracing through the response and adapter before attributing it to one formula. The separate null-to-45 reproduction uses shared modules directly.

Calibration for release needs owner-reviewed examples of acceptable and unacceptable results followed by consented, representative outcomes. No single cutoff is supported by this experiment. A high score must never bypass an eligibility, evidence or permission decision.
