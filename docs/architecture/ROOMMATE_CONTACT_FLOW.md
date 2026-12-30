# Roommate contact and applications

Implementation notes for the feature branch. Deploy rules, functions and client together after staging checks. No live deployment is included.

## Product decision

Team Up describes finding a home together. Connect asks a person for permission to start a conversation. Accepting lets both people chat. It never makes them a team, combines budgets, signs a lease, reserves a bed or shares a new listing. A persistent group with joint applications would need a separate invitation and membership model.

Roommates has one search with All, Team Up and Has a room filters. Show a profile visibility shortcut beside the filters. In Preferences, separate “Looking for a home together” from “I live here and need a roommate”. Preview the published identity, city, budget or rent and associated room before opt-in. Browsing, connecting and publishing a listing never change visibility. Preserve existing explicit visibility and allow hiding without deleting listings.

| Viewer and subject | Card | Review before sending | Recipient sees |
|---|---|---|---|
| Seeker viewing a seeker who opted in | Team Up badge, Connect | Find a home together, optional introduction | Wants to look together |
| Live-in host viewing a seeker who opted in to room offers | Offer room | Pick one available live-in listing and show rent, location and note | Offers a room, View room |
| Seeker viewing a live-in host | Has a room, View room | Open linked detail then Contact host or Apply for room | Question about room or a separate application |
| Seeker viewing a room or PG | View details, Contact host | Ask about the displayed listing | Question about this listing |
| Owner viewing own property | Edit, Applicants | No introduction | None |
| Owner without a live-in room | Manage listings, Applicants | No unsolicited room offers in Roommates | None |
| Both goals active | Show both relevant badges, one primary action | Explicitly choose Look together or Offer my room if eligible. Keep View room as a navigation link | Exactly the chosen intent |
| Hidden, blocked, unavailable, no compatible purpose | No send control | Explain next step without disclosing private details | None |

Room offers require explicit opt-in under Settings → Privacy on a discoverable seeker profile. Hiding clears opt-in. A user with a listed property can still explicitly search together as a seeker. Never attach their property to a personal request by default.

## Implementation

- `connectionService.js` records purpose, listing and actor. Look-together requests target a Team Up seeker. Enquiries target the owner. Offers originate from the live-in host. Check ownership, availability and consent again at acceptance. Decisions on purpose-aware requests and all grant writes require trusted functions.
- `exploreEngine.js` renders the same contact controls on cards and details. Review is local until Send request. Inbox and notifications wait for a confirmed decision and use the returned room ID. Application review never calls the send endpoint. Selected applicants can message. A pending or shortlisted application alone is insufficient.
- `listingGrants.js` keeps a list of grant references for each pair and projects one for existing Firestore and Storage rules. A selection or accepted enquiry adds a reference. Ending a selection removes its own source and restores the previous projection. The gateway checks the source record against the participants and scope. Older single-source pairs are read on demand. This cannot reconstruct references lost before the change.
- `roomScore.ts` separates calibrated scores from estimates. The UI displays a percentage including zero for a valid final match. An incomplete comparison gets Limited match data. Only the breakdown may show an estimate. The owner sees Your listing and no self-comparison. No synthetic percentage is generated when the server comparison is absent.

## Verification

Use a fresh local demo-nestmate project for the four-person browser suite. Start Auth, Firestore and Storage, the test callable server and the app in Vite test mode with emulators enabled. Point CONTACT_TEST_PORT at Vite and set VITE_FIREBASE_AUTH_EMULATOR_PORT, VITE_FIRESTORE_EMULATOR_PORT and VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT to the corresponding loopback ports. Run `node scripts/test-contact-flow.cjs` from the repository root. Optional CHROMIUM_PATH and EVIDENCE select the browser executable and an existing screenshot folder.

The browser suite checks explicit review, duplicate requests, decisions, messaging, offer opt-in and withdrawal of consent, application status, alerts and owner versus viewer scores on small and large viewports. The separate workflow browser suite covers listing enquiries, saved items, mobile layouts and account flows. Firestore and Storage regression suites require isolated emulators.

## Before release

- Confirm staging identity, indexes, live-in listing eligibility and notification delivery. Check actual mobile devices and screen reader navigation.
- Review historical grants for multi-listing pairs before any backfill. Never derive authorization from a chat ID or a cached unlocked flag. Monitor pair sizes and permission errors during rollout.
- Keep a joint household or shared tenancy out of this workflow. It would need separate consent from every participant.
