# Mobile Responsiveness Audit

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Measured responsive coverage

Run: `2026-11-25T16:34:09.489Z`. Boundary: local demo fixtures in headless Chromium; these are not physical device tests.

| Width | Screens sampled | Document overflow detected | Method |
|---|---|---|---|
| 320 | 11 | 0 | Chromium desktop viewport simulation |
| 360 | 11 | 0 | Chromium desktop viewport simulation |
| 375 | 11 | 0 | Chromium desktop viewport simulation |
| 390 | 11 | 0 | Chromium desktop viewport simulation |
| 414 | 11 | 0 | Chromium desktop viewport simulation |
| 430 | 11 | 0 | Chromium desktop viewport simulation |
| 768 | 11 | 0 | Chromium desktop viewport simulation |
| 1024 | 11 | 0 | Chromium desktop viewport simulation |
| 1280 | 11 | 0 | Chromium desktop viewport simulation |
| 1440 | 11 | 0 | Chromium desktop viewport simulation |
| 1920 | 11 | 0 | Chromium desktop viewport simulation |

Samples cover Landing, Rooms, room detail, Help, Profile, Preferences, Saved, Inbox requests, Notifications, Hosting and Staff. 0 unhandled exceptions and 0 HTTP failures were observed in this default-state layout run. Images may still be lazy/unloaded in full-page screenshots; screenshot completeness does not establish network performance or image quality.

Filters and new-listing dialogs have additional screenshots at 320/390/768/1440. The independent workflow suite separately exercises populated conversations, requests, uploads, applications and recovery; 121 default layouts are not 121 full user journeys.

## Findings and cautions

NM-022 records manually triaged standalone small targets. NM-023 records inaccessible category wrappers; NM-024 records global theme leakage. No document-wide horizontal overflow was found in the sampled fixture states. This does not prove every long title, error, populated staff queue, keyboard-open form, nested popup or translated/browser-font state fits.

Target fixes must enlarge hit areas while retaining the old visual design. Verify 200% zoom, keyboard focus restoration, native select behaviour, safe areas, sticky headers/footers and errors with real content. Long label/avatar/photo/date fixtures and slow/offline states belong in regression screenshots.

## Physical device gates — Not verified

| Device/browser | Required evidence |
|---|---|
| Physical Android Chrome | Sign-in/provider popup, keyboard open in profile/listing/chat, attachments, scrolling, back, touch hit areas and safe-area screenshots |
| Physical iPhone Safari | Same flows plus viewport/keyboard resizing, photo picker, browser-back restore and dialog focus/scroll |

Record hardware, OS/browser version, test date, scenario IDs and actual outcomes. Desktop resizing, mobile user-agent emulation and Playwright WebKit do not substitute for these physical checks.
