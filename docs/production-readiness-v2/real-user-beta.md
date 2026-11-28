# Real-user beta and mobile verification

The user requested live data and real-user testing on 2026-11-27. Existing accounts/listings/chats remain preserved. No production data was deleted or replaced. Product copy, supported city options and decorative artwork are presentation assets; published housing/member records, prices, reviews, counts and success states must come from their authoritative services.

## Environment boundary

- A staging production build uses `npm --prefix app run build:staging`. This selects the isolated staging web configuration and compiles with development/emulator features disabled. Serve the build from `app` with `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 3002 --strictPort`.
- Port 3002 is a local preview connected to actual staging services. It is not a public deployment and must not be described as a completed real-user beta.
- Port 3001 and `demo-nestmate-workflows` are an isolated automated-test environment. Its fixtures are never copied to staging/production. A passing emulator result is not real-user evidence.
- Staging billing was still disabled on the latest metadata check. Auth configuration, Functions/Storage delivery, Google/email and deployed journeys must pass before inviting real participants. Do not route participants to the existing production backend to bypass this gate.
- No seed/import/reset command belongs in the real-user beta startup. Load-test fixtures must remain in their isolated test environment and must not be mixed with a beta cohort.

## Implemented corrections

Removed invented community quotes/names, decorative member-avatar social proof, and in-app demo account creation/shortcuts. Removed invented server statistics on query failure: the callable now returns `unavailable`, and the UI retains an explicit unavailable state. Published listing prices include their declared unit or say the unit is unconfirmed. Known marked demo/mock records, their publishers and the known seeded account IDs are excluded consistently from old/new discovery reads and direct links. This does not identify unmarked historical test records; any data cleanup needs a separately reviewed record manifest.

Mobile fixes preserve the existing orange/cream UI: 44px button/select targets, 16px editable text, a usable explicit search submit button, a second search row on narrow screens, wrapping result controls, dialog title/close-button sizing, and body-scroll restoration for authentication. Navigation exposes its expanded state, keeps focus within the open menu, makes background content inert, restores focus on Escape, and recovers when resized to desktop.

## Automated reproduction

Run `npm run test:accessibility` with the emulator ports free. It runs 33 states across the eleven specified widths, axe checks at four widths, mobile control-size/text checks, and then seven mobile interaction configurations. The interaction checks cover six phone widths and a reduced-height viewport, navigation focus cycling/Escape, search submission, authentication scrolling, absent demo shortcuts, scroll restoration and resize recovery. While an isolated preview is already running, run `node scripts/test-mobile-beta-ui.cjs` directly.

Automated mobile emulation does not certify physical Android/iOS, an actual virtual keyboard, screen-reader behavior or deployed provider delivery. Results and source fingerprints are recorded in the current readiness report; historical failures remain distinct from accepted evidence.

## Participant journeys after staging services pass

Use two consenting seekers, a resident host and a separately authorized reviewer, each with their own real email/account. Participants enter their own information and listing photographs. No fabricated profile, review, verification badge or listing is created to make the beta appear populated. Empty inventory remains empty. Reviewers perform real identity/content checks; the UI must never auto-approve test participants.

| Journey | Expected evidence |
|---|---|
| Guest browses, changes location/budget and opens a deep link | Search values survive; unavailable records have a clear reason/recovery; sign-in is contextual |
| New member signs up without preferences | Browsing works; optional prompts can be dismissed; no automatic directory publication |
| Member edits and discards profile/preferences | Saved values remain authoritative; household rules do not become personal habits |
| A requests B, B accepts/declines; reverse/duplicate retry | One pair request/conversation, correct monthly allowance, no false success |
| Member applies; host shortlists/selects/rejects | Application and chat/inventory states remain independent |
| Host saves an incomplete draft, submits and edits after approval | Upload retry works; identity/content approvals stay independent; pause/filled propagates |
| A blocks B with both sessions open | Stale composers become unusable; unblock does not restore previous messaging consent |
| Phone keyboard opens on auth/search/chat/listing forms | Focused field and action stay reachable; no horizontal clipping or stuck body scrolling |
| Connection drops/session expires during an action | Accurate error, retained draft, safe retry without duplicate operations |

Record device model, OS/browser version, viewport, tested revision, journey, result and reproducible steps. Keep participant contact information, private answers, identity documents and message contents out of public evidence/logs. Mark each unperformed check **Not verified**. Production promotion remains a separate review of staging, migration and rollback evidence.
