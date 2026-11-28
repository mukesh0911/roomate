# Popup Trigger and Suppression Rules

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Fixed product policy

| Context/event | Decision | Suppression / recovery |
|---|---|---|
| New signup | Go to Rooms or safe requested destination | No goal/quiz modal; no automatic publication |
| Guest browse | Show supported results | No account-specific optional prompt history |
| Signed-in Rooms/People browse | Optional inline invitation for next eligible search group | One invitation per session; no automatic optional modal |
| User dismisses invitation | Persist dismissedAt by account/context/schema | Seven days; navigation/reload/device restore do not reset it |
| User skips a question | Persist skipped answer and askedAt | That question suppressed for 30 days |
| User opens compatibility details | Explain known, missing, conflict and coverage | Offer an intentional edit link; missing peer/household evidence is not asked as the viewer's fact |
| Apply/Connect | Ask only missing essentials/action answers | Mandatory requirements ignore optional cooldown; return to explicit action review |
| Listing save | Validate supplied draft fields and authority | Preserve partial data and stable draft ID on failure |
| Listing submit | Ask missing actual listing facts and declaration | Identity/content remain independent review prerequisites |
| Complete/inapplicable answers | Suppress those questions | Recompute on intent/schema change; do not infer new answers |
| Preferences updated | Save revision, recompute and invalidate | A save failure retains edits and does not mark completion |
| Account switch | Clear session decision/display state | Load only the new account's private history |
| Another modal open | Defer optional invitation | Never stack optional prompts over authentication or action review |

## Deterministic priority and persistence

1. User-requested action prerequisites.
2. User-opened compatibility missing-info editor.
3. Optional browse groups: target location → budget → move-in → room/occupancy → amenities/lease → voluntary lifestyle.

Decision output: context, question/group ID, reason, mandatory, canSkip, suppressionReason and nextEligibleAt. Inputs: active intents, registry version, confirmed answer states, persisted history, current time, session invitation slot and modal state. Pure engine has no Firebase/UI imports.

History is owner-only under users/{uid}/preferencePromptState/{context}, schema-versioned. Server timestamps anchor persisted cooldown; session state never grants capabilities. Cross-device updates re-evaluate eligibility. History failure keeps browsing available; do not falsely claim dismissal persisted, and suppress further invitations for the current session. Existing skipped answers remain stored when a cooldown expires; only a user action changes them.

The field priority is fixed by registry order, not an opaque AI model. Prompt views use existing NestMate card/dialog/form styles and accessible focus return. Tests use an injected clock for exact seven-/30-day boundaries.
