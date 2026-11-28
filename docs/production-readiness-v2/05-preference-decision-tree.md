# Preference Collection Decision Tree

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Stateful answer contract (proposed)

```ts
type PreferenceAnswer<T> =
  | { state: 'unanswered' }
  | { state: 'answered'; value: T; confirmedAt: Timestamp; source: 'user' }
  | { state: 'skipped'; skippedAt: Timestamp }
  | { state: 'not_applicable'; applicabilityVersion: number };
```

Explicit no preference is an answered `any` choice only where the registry allows it (desired/search requirements). Personal facts have no `any` shortcut; optional non-disclosure uses skipped. Not-applicable is validated from intent/context; it cannot bypass mandatory contact/publication requirements. New fields are collection-only until a reviewed scoring version uses them.

The registry owns domain, options, type/range/length validation, priority, applicable intent/context, required actions and schema version. Keep personal, desired roommate, housing search and household/listing answer bundles separate. Legacy blanks/zeroes or ambiguous quiz origins remain unconfirmed; no login backfill.

```mermaid
flowchart TD
    Trigger[Browse / fit details / contact / listing action] --> Applicable{Applicable domain and intent?}
    Applicable -->|No| NA[Suppress or derived not applicable]
    Applicable -->|Yes| Required{Required for this action?}
    Required -->|Yes| Missing{Required answer missing?}
    Missing -->|Yes| Action[Contextual essentials form + review return]
    Missing -->|No| Continue[Continue action]
    Required -->|No| State[Read confirmed answers + prompt history]
    State --> Eligible{Missing, cooldown expired, session slot free?}
    Eligible -->|No| Suppress[Do not prompt; show missing evidence on demand]
    Eligible -->|Yes| Inline[Dismissible inline invitation]
    Inline -->|User opens| One[Collect one contextual group]
    One --> Validate[Trusted patch + expected revision]
    Validate --> Update[Recalculate completeness / invalidate affected fit]
```

## Field registry matrix

| Field | Requiredness / context | Validation and domain decisions |
|---|---|---|
| Search budget | optional while browsing; explicit rent/unit filter when applied | INR min/max, nullable open end; finite nonnegative, max>=min |
| Search location | optional browse; contact city/locality separate | supported canonical city/locality IDs; preserve search versus residence |
| Move-in date | optional | strict valid calendar day; no Now placeholder |
| Room type | optional search; explicit listing submit | Private room / Shared room / Entire flat; multi-choice search |
| Occupancy | optional search and household preference | single / shared; no unselected default |
| Furnishing | optional search; explicit listing submit | Furnished / Semi-furnished / Unfurnished |
| Food/diet | optional personal, desired or listing requirement | veg / non_veg / egg / flexible; requirement semantics separate |
| Smoking | optional personal/desired/household | existing never / outside / regular choices; domain-specific allowed values |
| Drinking | optional | never / occasionally / regularly; desired may explicitly answer any |
| Sleep | optional | early / late / flexible; personal fact versus household expectation |
| Cleanliness | optional | high / regular / relaxed; retain current supported vocabulary |
| Privacy | optional | low / moderate / high preference; no fabricated inference |
| Guests | optional | often / sometimes / rarely; policies separate from personal habits |
| Work from home | optional | never / hybrid / daily; actual listing suitability separate |
| Pets | optional | ownership none / has_pets; acceptance accepts / not_accepts; allergy separate; mixed legacy yes/no reconfirm |
| Noise tolerance | optional | low / moderate / high |
| Amenities | optional search and explicit listing facts | allowlisted multiselect; unknown distinct from explicit none |
| Lease duration | optional | positive month range, 1–60 months; explicit any allowed for desired search |
| Availability | required listing submit; draft may omit | valid calendar day and independent availability lifecycle |
| Rent / unit | required listing submit; draft may omit | positive INR monthly amount; room/property for new inventory; preserve legacy bed/PG |
| Deposit | required explicit answer at submit | zero is valid only if explicitly entered; unknown in draft |
| Listing location | required submit; draft may omit | supported city and actual locality; independent from publisher profile |
| Existing residents | optional disclosure for resident hosts | declared count/details only; no peer contact/private habit leakage |
| House rules | optional declared requirements | per-listing structured requirements plus reviewed text; never personal answers |
| Resident declaration | required explicit yes/no on submit | have_room discovery requires actual linked available resident listing |
| Authority | required on listing save/submit per operation contract | explicit authorized publisher declaration; identity approval is separate |

Contact-ready remains name, city, at least one locality and an introduction at the action. Lifestyle/optional search answers are never mandatory for browsing, contact or member publication. Completeness reports answered applicable weight and unresolved fields; it is not a universal onboarding lock. Skipped/NA fields are not positive compatibility evidence.
