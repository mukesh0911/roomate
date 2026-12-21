# Browser evidence, interaction design and performance

Chromium, isolated demo users, local Auth, Firestore, Storage and callable server. The workflow runner aborts external browser requests. The shortcuts in the login screens belong to emulator mode. No production telemetry, customer records or live payments were used.

## Measured responsiveness

Times are milliseconds. [First DOM frame](latency.json) is the first animation-frame callback following a DOM mutation observed after the click, measured inside the page. It may include incidental mutations. [Visible result and confirmation](browser.json) use Playwright action start and include automation overhead. Separate runs measured the two columns. Do not subtract them, treat them as latency percentiles or infer production network performance.

| Action | First DOM frame | Observed UI result | Completion evidence |
|---|---:|---:|---|
| Connect | 50 | 369 | Pending request observed at 469 |
| Accept | 62 | 351 | Accepted record observed at 437 |
| Message | 46 | 192 | Composer visible at 193, no send yet |
| Send | 13 | 95 on [delivery run](recovery.json) | Chat summary persisted at 569 in first run. Other session rendered message at 977 in delivery run. |
| Save profile | 25 | 343 | Profile field observed at 325 |
| Save preferences | 24 | 237 | Budget answer observed at 231 |
| Submit application | — | 587 | Application record observed at 517 |
| Pause | 20 | 246 | Paused at 415, another browser's new search excluded it |
| Resume | — | 217 | HTTP 400 at 291, no active write observed |

Polling reads were made from the isolated test harness at approximately 100 ms intervals after click. Confirmation means first observed state, not exact commit time. [Pause and resume results](follow-up.json) demonstrate why an instant success message is unsafe. A [deliberate 2.2-second delay followed by failure](recovery-mobile-0.jpg) also showed “Profile saved” before acknowledgement and the bio draft was lost. The first Send text locator did not isolate the message pane. The second run observed both sender and recipient. One sample per action cannot establish a performance budget pass.

The [recovery trace](requests.json) saw 25 callable POST attempts in one browser across several navigations, including 8 places, 4 people, 6 listing-compatibility, 3 interaction-context and 2 person reads, one attempted preference write and one request. These counts exclude direct SDK traffic and the peer browser. They do not prove identical payloads. The exact billable read count and concurrent listener high-water mark are unknown. The owner loader subscribes to listings, applications and incoming connections. The relationship loader separately subscribes to both directions. The per-applicant profile loop can add sequential calls after the bulk fit response. Confirm overlap by normalized identity, query, cursor and revision before sharing any listener.

**Correction contract.** Show pending state immediately and reserve success for acknowledgement. Keep distinguishable timestamps for input, visible feedback, command acknowledgement, rendered confirmation and peer convergence. Consolidate identical reads per signed-in session. Dispose on route or identity change. Use bounded sets and server-provided summaries before reading individual profiles. Compare p50 and p95 across repeated cold and warm runs, including errors and slower networks. Never log message bodies, user answers or contact data. Real OAuth, delivery providers and hosted performance remain unverified.

## Visual evidence index

Each labeled panel is a browser screenshot. Numeric route labels map to [requested and resolved routes](browser.json). The review includes 143 captures, including intermediate, failed and repeated states. They are not 143 distinct pages.

| Sample | Mobile | Desktop |
|---|---|---|
| Account, draft, pending, applications, post and landing | [M0](mobile-0.jpg) | [D0](desktop-0.jpg) |
| Explore, details, saved and inbox | [M1](mobile-1.jpg) | [D1](desktop-1.jpg) |
| Profile, preferences, verification, settings | [M2](mobile-2.jpg) | [D2](desktop-2.jpg) |
| Help, account actions, privacy, terms, not found | [M3](mobile-3.jpg) | [D3](desktop-3.jpg) and [D4](desktop-4.jpg) |
| Signup, guest access, bookmarks, sharing, moderation, listings | [F0](follow-up-mobile-0.jpg) and [F1](follow-up-mobile-1.jpg) | [F0](follow-up-desktop-0.jpg) and [F1](follow-up-desktop-1.jpg) |
| Failed save, live peer update, filters, view modes and unread | [Recovery](recovery-mobile-0.jpg) | [Recovery](recovery-desktop-0.jpg) |
| Admin settings, suspend, restore, sign-out, visits, agreements | [Staff](edges-mobile-0.jpg) | [Staff and thread](edges-desktop-0.jpg) |

The guest and mobile staff timeouts in the first run were recovered through explicit signup controls and desktop staff navigation followed by mobile resizing. The first search screenshot caught a transition. The next panel labeled hero-blocked shows the correct Pune empty result at ₹10,000. The mobile List button was unavailable. Both view toggles worked at desktop width. Screenshots reflect observed stages, including loading and overlays. No inference of complete accessibility or full device coverage follows from viewport capture.

## Proposed screen behavior and wireframes

Keep the established orange brand, white surfaces, compact typography, rounded controls and desktop rails. The blocks below show reading order. Reuse the same data and permissions on both layouts.

```text
ROOMS                    ROOMMATES                ROOM DETAIL
City    Search   Alerts  City    Search   Alerts  Back       Save    Share
Rooms  People  PG        Rooms  People  PG        Gallery
Budget · Filters · Sort  Co-rent    Resident      Title · area · rent/unit
One optional next step   Visibility · Edit        Availability · deposit
Photo   Rent / month     Avatar  Name · intent    Household and restrictions
        Area · room              Area · budget    Fit or missing inputs
        Fit or missing           Fit or missing   Host · Report
Save    View room        Save    Request          [Inquire] [Apply]
Explore Saved Post Inbox Account                  safe bottom inset

PROFILE EDIT             LISTING MANAGEMENT       REQUEST
Back       Edit profile  My listings        Add   Back · Listing inquiry
Name · location          Active · Paused · Draft  Person · property
Bio and habits           Photo · status · rent    Introduction
Inline validation        Review or missing items  Current fit if eligible
Draft retained on error  Applicants · Edit · More Existing contact context
[Discard] [Save/Retry]   Pending status change    [Decline] [Accept]

DESKTOP
Navigation rail | Search and filters | Main results or selected thread | Context panel
                | Saved navigation   | Listing gallery and details     | Rent and actions
```

- **Explore and cards.** The two explanatory banners and a completion prompt compete with the first result. Replace with one contextual, dismissible prompt. Expand numerical methodology on demand. Show the person formula only for Team Up. Keep PG reachable without offscreen discovery. Replace “From Not provided” with a single unknown label. Give rent, locality and a clear primary action priority over secondary metadata.
- **Profile and settings.** Bring the selected chip fully into view. Keep unsaved changes separate from fixed bottom navigation. Reserve bottom space for the keyboard, sticky controls and safe insets. Keep draft text on error and announce status in an accessible live region. Separate public profile completion, verification and matching readiness.
- **Listing and applicant.** Preserve the desktop split pane and mobile stage tabs. Provide text alternatives for shortlist, selection and decline. Keep status visible during confirmation. Remove the promotional share card when it pushes active work out of view. Show why approval prevents publication before the owner taps Resume.
- **Inbox and requests.** Mark a listing inquiry with its property and subject, distinct from an application. Keep 85% filtering explicit and reversible. When a tab is empty show one useful next step. Explain current follow-up rights. Never derive party roles, deposit or start date for an agreement from a missing thread context. Require user confirmation for all prefilled draft terms.
- **Access and staff.** Preserve the clear sign-in boundary and support route. Make the moderator dashboard summarize actionable queues instead of repeating Reports. Keep role changes and suspensions behind confirmation and restore focus to the initiating row. Give empty results and unauthorized states different copy.
- **Accessibility.** Target 44 px primary controls, readable body copy, explicit focus styles and non-color-only status. Verify focus trap, Escape, keyboard order, pinch zoom, enlarged text, lower-end mobile hardware, landscape and assistive technology during acceptance. Small target counts in JSON are inspection hints, not formal accessibility failures.

Remaining evidence gaps include complete upload and rejection sequences, every modal permutation, long histories under realistic load, all physical keyboard and screen-reader interactions, external Google callbacks, delivered email and actual push notifications. The captured data supports architecture review only.
