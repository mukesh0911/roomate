# NestMate — Changelog

## Mobile and workflow review, 10 December 2026

See the [issue register](docs/production-readiness/UI_AND_FLOW_REVIEW.md) for the responsive search and photo gallery changes, account and staff flow fixes, verification results, and outstanding launch checks.


## Product refinement — 9 December 2026

- Explore synchronizes search controls with the URL, restarts bounded listing searches when filters change, and keeps late detail responses from overriding navigation. Saved and Connections retain their selected tabs across reloads.
- Cards and detail views share one bookmark handler keyed by record ID. Saved shows loading, retry, and unavailable states. Missing records can be removed from Saved.
- Mobile room details expose Apply, and Roommates supports keyboard navigation in the role dropdown. The landing carousel, footer links, mobile menu, and search controls work with their existing layouts.
- My Listings surfaces read failures with Retry. Listing edits open the stored revision and submit it for review. Staff see the submitted fields and approve the version they reviewed. Declined first submissions display their rejected status.
- Current listing chat requests stay in Inbox. Owner and roommate updates retain the identity of the selected listing, applicant, or profile. Listing review and verification notifications open their relevant account views.
- Inbox follows the server's communication permission. Selecting an applicant updates their application, and an independently authorized chat stays open when the application closes.
- Authentication resumes the requested section, account reads and Saved lookups share work already in progress, and support retries reuse the same request ID.
- Public counts and publication messages reflect available records and actual workflow state. PG publishing and browser push remain outside the configured product capabilities.

## Repository maintenance - 8 November 2026

- Archived obsolete audit reports, generated screenshots, one-off scripts and unreachable legacy scaffolding outside the repository with a recovery manifest.
- Reduced browser runtime dependencies to nine and removed the root-package dependency cycle, unused map styles and empty map/chart bundles.
- Added a current documentation index, architecture boundaries and maintained testing/setup guidance. Current product contracts and release gates remain unchanged.
- Verified 474 source regressions plus type, lint, production build, Functions and documentation/asset integrity checks. No deployment performed.


All notable product and engineering changes after the production baseline.

Format: newest first. Each entry should include what / why / files / testing when material.

---

## 2026-08-03 — Premium redesign: Head of Design process (Phases 1–6 docs)

### What changed
- Phase 1–4 written research: product brief, competitive UX, design principles, IA redesign under `docs/design/`
- Phase 5 low-fi wireframes (390) as reviewable HTML — search-first landing, browse, detail, auth sheet, chat, shell
- Phase 6 hi-fi mobile + click prototype + self-critique HTML; Figma sync bootstrap script
- React implementation explicitly gated (`06-REACT_GATE.md`)

### Why
- Redesign NestMate as a premium consumer product using research → principles → IA → lo-fi → hi-fi — not incremental UI tweaks

### Strategy preserved
- Guest browse / auth-on-action / Demo only on explicit click
- No React presentation changes in this pass

### Testing / regression
- Docs + static HTML only (no app code)
- Figma MCP: blocked in cloud (needs Cursor desktop auth); HTML is interim source of truth

### Files
- `docs/design/**`
- `CHANGELOG.md`, `PROJECT_STATUS.md`

---

## 2026-08-03 — Landing mobile alignment fix

### What changed
- Hero showcase: `no-scrollbar` → `scrollbar-hide`; tighter card padding; Connect CTA full-width then prev/Skip/next row; compatibility chips use `line-clamp-2`
- Landing: social proof wraps with `min-w-0`; mobile hides redundant Browse/Flatmates (search tabs cover them); Instant Demo kept; showcase column less padded on small screens

### Why
- Screenshot bugs: horizontal scrollbar, overlapping/“duplicated” Connect row, truncated chips, social-proof overflow, CTA clutter — without changing guest/auth/demo strategy

### Strategy preserved
- Guest browse / auth-on-action / Demo only on explicit click

### Testing / regression
- `npm run build` (Vite) — pass
- Layout classes reviewed for ~390 / 768 / 1280 (2-row CTA, desktop browse buttons restored at `sm+`)

### Files
- `app/src/components/HeroMatchShowcase.tsx`, `app/src/pages/LandingPage.tsx`
- `CHANGELOG.md`, `PROJECT_STATUS.md`, `MOBILE_DESIGN_AUDIT.md`

---

## 2026-08-03 — Mobile-first responsive audit

### What changed
- Safe-area + mobile shell utilities (`pb-safe`, `bottom-above-nav`, `h-app-mobile`, `touch-target`)
- Layout: overflow guard, safe-area main padding, larger bottom-nav touch targets; Demo remains explicit-only (no auto pulse)
- MatchDetail CTA + BrowseRooms map FAB cleared above bottom nav
- Chat/Map heights respect mobile bottom nav without double scroll
- AuthModal mobile bottom-sheet; Landing/BrowseSeekers/Settings spacing polish
- Smoke expanded: mobile browse, horizontal overflow check, tablet dashboard

### Why
- Fixed clipped CTAs, underlapped chat/map, missing safe-area, and uneven mobile padding without redesigning

### Strategy preserved
- Guest browse without forced login
- Auth modal only on account actions with redirect context
- Demo only on explicit Demo / demo buttons

### Testing / regression
- `tsc -b` + `npm test` — pass
- Local smoke — **33/33**, P0=0, P1=0 (desktop + mobile + tablet)
- Auth strategy untouched

### Files
- `app/src/index.css`, `Layout.tsx`, `AuthModal.tsx`
- `MatchDetail.tsx`, `BrowseRooms.tsx`, `BrowseSeekers.tsx`, `ChatPage.tsx`, `MapView.tsx`, `LandingPage.tsx`, `RoomDetail.tsx`, `SettingsPage.tsx`, `SeekerDashboard.tsx`
- `app/scripts/smoke-browser.ts`, `PROJECT_STATUS.md`

---

## 2026-08-03 — Hosting deploy: UI/UX polish

### What changed
- Built production bundle and deployed to Firebase Hosting (`nestmate-eb562`)
- Live client version: `index-D7-Bo4nk.js` + `index-DiyJV2-4.css`

### Why
- Ship the verified UI/UX polish pass so production matches the local polished build

### Deployment
- `npm run build` — exit 0
- `firebase deploy --only hosting` — success
- URL: https://nestmate-eb562.web.app

### Testing / regression
- Local vs prod asset hashes: **match**
- Production smoke: **30/30**, P0=0, P1=0

---

## 2026-08-03 — UI/UX polish pass

### What changed
- Shared NestMate UI primitives: `StateEmpty`, `StateLoading` / `StateSkeletonGrid`, `PageShell`
- `.btn-primary` aliased to `.btn-fire`
- Unified empty/loading chrome; practical `aria-label`s; subtle `page-transition`

### Testing / regression
- Local smoke 30/30; unit tests 21; tsc clean

---

## 2026-08-03 — Production baseline

Security hardening (trust locks, private PII), demo email auth, hosting + smoke verified. See prior session notes in `PROJECT_STATUS.md`.
