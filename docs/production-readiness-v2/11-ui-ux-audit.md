# UI/UX Issue Report

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Original UI remains the approved visual baseline

Orange/Figtree identity, rail and mobile Post navigation, compact cards, Profile sections, split Inbox, listing workspace and landing layout are retained. Corrections target behaviour, accessibility, factual copy and consistency; no wholesale redesign is proposed.

## Reproduced/source-confirmed UI issues

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| [NM-006](01-codebase-audit.md#nm-006) | Medium | Optional setup dismissal is lost on remount | Verified source |
| [NM-008](01-codebase-audit.md#nm-008) | Medium | Preferences marked complete by saving unrelated profile fields | Verified source |
| [NM-011](01-codebase-audit.md#nm-011) | Medium | Partial listing drafts require complete publication facts | Reproduced: logic-probes LOGIC-partial-draft |
| [NM-012](01-codebase-audit.md#nm-012) | Medium | Listing blanks become invented facts | Verified source |
| [NM-018](01-codebase-audit.md#nm-018) | Medium | Filter typing performs a new remote search per keystroke | Verified source |
| [NM-019](01-codebase-audit.md#nm-019) | Medium | Landing Any budget silently applies a maximum | Reproduced: ui-probes UI-any-budget |
| [NM-020](01-codebase-audit.md#nm-020) | Medium | Landing statistics fabricate counts on failure or zero | Reproduced: ui-probes UI-stats-outage |
| [NM-021](01-codebase-audit.md#nm-021) | Medium | Landing PG/coliving categories use a retired URL contract | Reproduced: ui-probes UI-pg-category |
| [NM-022](01-codebase-audit.md#nm-022) | Medium | Several standalone mobile targets are smaller than the design target | Reproduced: browser-audit target measurements; manual screenshot review |
| [NM-023](01-codebase-audit.md#nm-023) | Medium | Living-option cards are mouse-only div actions | Verified source |
| [NM-024](01-codebase-audit.md#nm-024) | Medium | Explore styling changes global root theme variables | Verified source |
| [NM-027](01-codebase-audit.md#nm-027) | Low | Help text points to settings for controls located elsewhere | Verified source |
| [NM-028](01-codebase-audit.md#nm-028) | Low | Illustrative-story label contains a literal question mark separator | Verified source |
| [NM-030](01-codebase-audit.md#nm-030) | Medium | Publisher cannot see pending/rejected identity details in Profile | Verified source |
| [NM-031](01-codebase-audit.md#nm-031) | Medium | Notification receipt retry does not retrigger unchanged receipt work | Verified source |
| [NM-032](01-codebase-audit.md#nm-032) | Medium | Saving optional preferences requires unrelated contact essentials | Verified source |
| [NM-036](01-codebase-audit.md#nm-036) | Medium | Staff queue failures lack actionable retry | Verified source |

## Visual inspection record

The browser audit captured 121 default-screen/viewport combinations, plus Filters and listing-draft dialogs at 320/390/768/1440. Representative filters-320, listing-draft-320, landing-390, preferences-390 and preference-save viewport images were manually inspected. The raw measurements also record target sizes and controls outside the viewport; scrollable carousels/off-canvas closed menus are not automatically overflow defects.

Small target samples include staff navigation close, host More menu and Mark all read. The 1×1 unfocused skip link and checkbox glyph sizes are excluded as standalone defect evidence. Profile Save was tested with a no-side-effect Playwright trial and remained actionable after browser scroll; an inaccessible-save defect was **not** established. Virtual keyboard overlap and physical-device behaviour remain unverified.

## Per-screen state audit

| Screen | Current positive evidence | Remaining state/interaction checks |
|---|---|---|
| Landing | Responsive render, actual featured record, category/budget probes | stats unavailable/zero correction; PG links; semantic category cards; external images/performance |
| Auth | Email sign-in/sign-up and return path in workflow suite | real Google popup/blocked/cancel/session/provider and reset-email delivery |
| Discovery/Saved | Canonical filters, gallery, nullable fit, stale continuation, missing-callable recovery | persisted invitations; filter draft debounce; large Saved/per-item recovery |
| Detail | Stable ID, actual gallery, trust caveat, explicit action review | all removed/private/deleted combinations, physical focus/keyboard, owner-context clarity |
| Profile | Save/Discard, explicit visibility, section draft retention | separate search/residence, stateful partial preferences, concurrent edits, identity progress |
| Inbox | Independent requests/applications/chats, draft retention and blocked composer | bounded lists, multi-day history, attachment retry, offline reload draft policy |
| Hosting | Own inventory, exact content review, availability and applicant actions | partial draft, explicit unset facts, bulk owner identity propagation, paged counts |
| Notifications | Stored/receipt/read distinction, typed destinations | receipt retry, large pages and all destination variants |
| Staff | Independent identity/content/support capability routes | queue-specific errors/retry, paged inactive queues, all review states on mobile |
| Help | Real support intake/receipt and safe destination | copy/section alignment, intake abuse protection, cross-account draft handling |

Full screen-reader, contrast, zoom/reflow, dark-mode transitions and physical-device interaction acceptance remain required. A screenshot is not proof of every control working.
