# NestMate Master Test System: Flow Map (FLOW_MAP)

> **Specification Authority:** Principle 3 ("Flow Graph First, Tests Second").  
> Every node represents an application screen or modal state. Every edge represents a user interaction with explicit preconditions, side effects, and dependent screens. Test runs derive their execution paths and coverage assertions directly from this graph.

---

## 1. Graph Summary
* **Total States / Nodes:** 32
* **Total Directed Edges (Actions):** 58
* **Scope Exclusions (per user decree):**
  * Admin / Moderator portal (`/admin`) is excluded from end-user test flows.
  * Digital rental agreements & OTP modals (`#nm-agreement-modal-ov`) are marked `DECOMMISSIONED_OUT_OF_SCOPE`.

---

## 2. Interactive Element Manifest (Per Screen / Node)

| Node ID | Screen / Component | DOM Selector / Target | Element Type | Interaction Mode | Required Test State |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `NODE_LANDING` | Landing Page | `[data-n="explore"]`, `.nav-link` | Nav Link | Click, Touch | Visible to anonymous |
| `NODE_LANDING` | Landing Page | `[data-cta="hero-search"]`, `.hero-btn` | Button | Click, Enter key | Triggers Explore |
| `NODE_LANDING` | Landing Page | `[data-action="open-login"]` | Button | Click | Opens `NODE_AUTH_MODAL` |
| `NODE_AUTH` | Auth Modal | `input[type="email"]`, `#auth-email` | Input | Fill, Clear | Email validation |
| `NODE_AUTH` | Auth Modal | `input[type="password"]`, `#auth-pwd` | Input | Fill | Min 6 chars |
| `NODE_AUTH` | Auth Modal | `button[type="submit"]` | Button | Click, Enter | Submits credentials |
| `NODE_AUTH` | Auth Modal | `button[data-provider="google"]` | Button | Click | Emulator Google Popup |
| `NODE_AUTH` | Auth Modal | `button[data-modal-close]` | Button | Click, Escape key | Closes modal |
| `NODE_ONB_INTENT` | Intent Selector | `button[data-intent="find_room"]` | Card / Button | Click | Selects Seeker |
| `NODE_ONB_INTENT` | Intent Selector | `button[data-intent="have_room"]` | Card / Button | Click | Selects Host |
| `NODE_ONB_INTENT` | Intent Selector | `button[data-intent="team_up"]` | Card / Button | Click | Selects Team-Up |
| `NODE_ONB_INTENT` | Intent Selector | `button[data-intent="both"]` | Card / Button | Click | Selects Dual Role |
| `NODE_ONB_PREFS` | Profile Quiz | `button[data-city-option]` | Dropdown/Button | Click | Selects city |
| `NODE_ONB_PREFS` | Profile Quiz | `input[data-locality-tag]` | Input / Chip | Type, Enter, Remove | 1–3 localities |
| `NODE_ONB_PREFS` | Profile Quiz | `input[name="budgetMin"]`, `input[name="budgetMax"]` | Numeric Input | Type, Slider | Enforces Min $\le$ Max |
| `NODE_ONB_PREFS` | Profile Quiz | `select[name="moveInDate"]` | Select | Choose option | Immediate / Days |
| `NODE_ONB_PREFS` | Profile Quiz | `input[name="gender"]` | Radio Group | Click | Male / Female / Other |
| `NODE_ONB_PREFS` | Profile Quiz | `input[name="diet"]`, `input[name="smoke"]`, etc. | Radio Chips | Click | Lifestyle habits |
| `NODE_ONB_PREFS` | Profile Quiz | `button[data-action="save-profile"]` | Button | Click | Sets `onboardingComplete` |
| `NODE_EXPLORE` | Explore Header | `button.city[data-pop="c"]` | Button / Dropdown | Click | City chooser popover |
| `NODE_EXPLORE` | Explore Header | `input#q` | Text Input | Type, Clear (`#sqc`) | Search query |
| `NODE_EXPLORE` | Explore Rail | `button[data-nav="rooms"]` | Tab | Click | Filter Rooms |
| `NODE_EXPLORE` | Explore Rail | `button[data-nav="roommates"]` | Tab | Click | Filter Roommates |
| `NODE_EXPLORE` | Explore Rail | `button[data-nav="pg"]` | Tab | Click | Filter PG / Coliving |
| `NODE_EXPLORE` | Explore Rail | `button[data-nav="saved"]` | Tab | Click | Saved bookmarks |
| `NODE_EXPLORE` | Explore Rail | `button[data-nav="messages"]` | Tab | Click | Inbox |
| `NODE_EXPLORE` | Explore Rail | `button[data-nav="listings"]` | Tab | Click | Host dashboard |
| `NODE_EXPLORE` | Filter Bar | `button[data-filter="budget"]` | Dropdown | Slider / Apply | Sets budget cap |
| `NODE_EXPLORE` | Filter Bar | `button[data-filter="furnishing"]` | Dropdown | Checkbox | Furnished/Semi |
| `NODE_EXPLORE` | Filter Bar | `select[data-sort]` | Select | Change | Sort m / recent / asc / desc |
| `NODE_ROOM_DETAIL`| Room Detail Drawer| `button[data-action="apply"]` | Button | Click | Opens Screening Modal |
| `NODE_ROOM_DETAIL`| Room Detail Drawer| `button[data-action="chat"]` | Button | Click | Opens Chat |
| `NODE_ROOM_DETAIL`| Room Detail Drawer| `button[data-action="bookmark"]` | Toggle Button | Click | Saves / Un-saves |
| `NODE_ROOM_DETAIL`| Room Detail Drawer| `button[data-why-match]` | Button / Pill | Click | Opens Match Breakdown |
| `NODE_SCREENING` | Application Modal | `textarea[data-question-idx]` | Textarea | Fill (max 2000c) | Answers required qs |
| `NODE_SCREENING` | Application Modal | `button[data-action="submit-application"]`| Button | Click | Locks & creates app |
| `NODE_POST_ROOM` | Post Room Wizard | `input[type="file"]`, `button[data-browse]` | File Input / Drag | File upload | Max 10 photos |
| `NODE_POST_ROOM` | Post Room Wizard | `input#listing-title`, `input#rent` | Inputs | Type | Validates rent > 0 |
| `NODE_POST_ROOM` | Post Room Wizard | `button[data-action="next"]` | Button | Click | Progresses step 1..4 |
| `NODE_POST_ROOM` | Post Room Wizard | `button[data-action="publish"]` | Button | Click | Creates active listing |
| `NODE_MY_LISTINGS`| Host Dashboard | `button.opt2[data-action="pause"]` | Menu item | Click | Flips status to paused |
| `NODE_MY_LISTINGS`| Host Dashboard | `button.opt2[data-action="filled"]` | Menu item | Click | Flips status to filled |
| `NODE_MY_LISTINGS`| Host Dashboard | `button.opt2[data-action="delete"]` | Menu item | Click + Confirm | Sets `isDeleted: true` |
| `NODE_APPLICANTS` | Applicants View | `button[data-stage-filter]` | Tab Chips | Click | All / New / Short / Sel |
| `NODE_APPLICANTS` | Applicant Card | `button[data-decide="shortlist"]` | Action Button | Click | Transitions to short |
| `NODE_APPLICANTS` | Applicant Card | `button[data-decide="select"]` | Action Button | Click | Transitions to selected |
| `NODE_APPLICANTS` | Applicant Card | `button[data-decide="reject"]` | Action Button | Click | Transitions to rejected |
| `NODE_APPLICANTS` | Applicant Card | `button[data-action="undo"]` | Toast / Button | Click | Rolls back transition |
| `NODE_CHAT` | Chat Window | `input#chat-input` | Text Input | Type, Enter | Message content |
| `NODE_CHAT` | Chat Window | `button#chat-send` | Button | Click | Appends message |
| `NODE_CHAT` | Chat Header | `button[data-action="block-user"]` | Action Button | Click + Confirm | Blocks user |
| `NODE_CHAT` | Chat Header | `button[data-action="report-user"]`| Action Button | Click | Opens Report Modal |

---

## 3. Nodes & Edge Transitions

```mermaid
stateDiagram-v2
    [*] --> NODE_LANDING
    
    NODE_LANDING --> NODE_AUTH : Click "Sign In"
    NODE_LANDING --> NODE_EXPLORE : Click "Explore Rooms"
    
    NODE_AUTH --> NODE_ONB_INTENT : New User Auth Success
    NODE_AUTH --> NODE_EXPLORE : Existing Onboarded User
    
    NODE_ONB_INTENT --> NODE_ONB_PREFS : Choose Intent (Seeker/Host/Both)
    NODE_ONB_PREFS --> NODE_EXPLORE : Submit Preferences (onboardingComplete=true)
    
    NODE_EXPLORE --> NODE_ROOM_DETAIL : Click Room Card
    NODE_EXPLORE --> NODE_MESSAGES : Nav to Messages
    NODE_EXPLORE --> NODE_MY_LISTINGS : Nav to My Listings (Host)
    NODE_EXPLORE --> NODE_POST_ROOM : Click "Post a Room"
    
    NODE_ROOM_DETAIL --> NODE_MATCH_BREAKDOWN : Click Match % Pill
    NODE_ROOM_DETAIL --> NODE_SCREENING : Click "Apply to Room"
    NODE_ROOM_DETAIL --> NODE_CHAT : Click "Message Host"
    
    NODE_SCREENING --> NODE_ROOM_DETAIL : Submit Application (Side-effect: applicationLock)
    
    NODE_POST_ROOM --> NODE_MY_LISTINGS : Finish Wizard & Publish Listing
    
    NODE_MY_LISTINGS --> NODE_APPLICANTS : Click Listing "View Applicants"
    NODE_APPLICANTS --> NODE_CHAT : Click Applicant "Message"
    NODE_APPLICANTS --> NODE_APPLICANTS : Shortlist / Select / Reject Decision
    
    NODE_MESSAGES --> NODE_CHAT : Select Thread
    NODE_CHAT --> NODE_CHAT : Send Message
    NODE_CHAT --> NODE_EXPLORE : Block User (Side-effect: user vanished)
```

---

## 4. Comprehensive Edge Specifications

### Edge E01: Landing $\rightarrow$ Auth Modal
* **Action:** Click "Sign in" or "Get Started".
* **Preconditions:** Unauthenticated.
* **Side Effects:** None.
* **Dependent Screens:** Opens `NODE_AUTH`.

### Edge E02: Auth Modal $\rightarrow$ Onboarding Intent
* **Action:** Submit new user email/password or Google Auth Popup.
* **Preconditions:** Auth credentials valid; user does NOT exist in Firestore.
* **Side Effects:** Writes `users/{uid}` with `onboardingComplete: false, status: 'active', createdAt: serverTimestamp()`. Writes `privateUserData/{uid}`.
* **Dependent Screens:** `NODE_ONB_INTENT`.

### Edge E03: Onboarding Intent $\rightarrow$ Preferences Form
* **Action:** Select intent chip (`find_room`, `team_up`, `have_room`, `both`).
* **Preconditions:** Authenticated, `onboardingComplete == false`.
* **Side Effects:** In-memory state transition; saves draft intent.
* **Dependent Screens:** `NODE_ONB_PREFS`.

### Edge E04: Preferences Form $\rightarrow$ Explore (Finish Onboarding)
* **Action:** Enter Name, City, Localities (1–3), Budget, Gender, Habits quiz $\rightarrow$ Click Save.
* **Preconditions:** All required fields filled.
* **Side Effects:** Writes `users/{uid}` with `onboardingComplete: true, roommateDiscoveryEnabled: true`. Triggers `invalidateMemberDiscovery` function.
* **Dependent Screens:** `NODE_EXPLORE`, `NODE_PROFILE`, Roommate search queries.

### Edge E05: Explore Card $\rightarrow$ Room Detail Drawer
* **Action:** Click on listing card.
* **Preconditions:** None (publicly accessible).
* **Side Effects:** Increments `listingViews/{id}`. Fetches owner compatibility.
* **Dependent Screens:** Opens `NODE_ROOM_DETAIL`.

### Edge E06: Room Detail $\rightarrow$ Application Screening Modal
* **Action:** Click "Apply to Room".
* **Preconditions:** Authenticated, `onboardingComplete == true`, listing `status == 'active'`, applicant is NOT the listing owner, no active lock on `applicationLocks/{listingId}___${uid}`.
* **Side Effects:** None yet (modal open).
* **Dependent Screens:** Opens `NODE_SCREENING`.

### Edge E07: Submit Room Application
* **Action:** Fill screening answers $\rightarrow$ Click "Submit Application".
* **Preconditions:** Answers provided for all screening questions.
* **Side Effects:**
  1. Atomic batch write: creates `applications/{appId}` with status `'pending'`.
  2. Creates lock document `applicationLocks/{listingId}___${uid}`.
  3. Creates `notifications/{ownerId}_pending`.
  4. Appends system card message in `chatRooms/{roomId}`.
* **Dependent Screens:**
  * Applicant: `NODE_ROOM_DETAIL` button changes to "Application Pending" (disabled).
  * Host: `NODE_APPLICANTS` count increments by +1; New applicant card appears.
  * Host: `NODE_NOTIFICATIONS` unread badge counter +1.
  * Chat: New application card rendered in thread.

### Edge E08: Host Shortlists Applicant
* **Action:** In `NODE_APPLICANTS`, host clicks "Shortlist".
* **Preconditions:** Host owns listing; application status is `'pending'`.
* **Side Effects:**
  1. Updates `applications/{appId}` $\rightarrow$ `status: 'shortlisted'`.
  2. Creates `notifications/{applicantId}_shortlisted`.
  3. Updates `chatRooms/{roomId}` status pill.
* **Dependent Screens:**
  * Host: Applicant moves to "Shortlisted" tab.
  * Applicant: Notification received; application badge shows "Shortlisted".

### Edge E09: Host Selects Applicant
* **Action:** In `NODE_APPLICANTS`, host clicks "Select".
* **Preconditions:** Host owns listing; status is `'pending'` or `'shortlisted'`.
* **Side Effects:**
  1. Updates `applications/{appId}` $\rightarrow$ `status: 'selected'`.
  2. Creates `notifications/{applicantId}_selected`.
  3. Unlocks mutual direct contact if accepted pair created.
* **Dependent Screens:**
  * Host: Applicant moves to "Selected" tab.
  * Applicant: Notification received; application badge shows "Selected! Host made an offer".

### Edge E10: Host Rejects Applicant
* **Action:** In `NODE_APPLICANTS`, host clicks "Decline".
* **Preconditions:** Host owns listing; status is `'pending'`, `'shortlisted'`, or `'selected'`.
* **Side Effects:**
  1. Updates `applications/{appId}` $\rightarrow$ `status: 'rejected'`.
  2. Creates `notifications/{applicantId}_rejected`.
  3. Removes lock from `applicationLocks` or allows future re-application.
* **Dependent Screens:**
  * Host: Applicant moves to "Declined" tab.
  * Applicant: Badge updates to "Declined".

### Edge E11: Applicant Withdraws Application
* **Action:** Applicant clicks "Withdraw application" in room detail or chat.
* **Preconditions:** Application status is `'pending'`, `'shortlisted'`, or `'selected'`.
* **Side Effects:**
  1. Updates `applications/{appId}` $\rightarrow$ `status: 'withdrawn'`.
  2. Unlocks `applicationLocks` for re-application.
* **Dependent Screens:**
  * Host: Applicant card vanishes from active tabs into "Declined / Withdrawn".
  * Applicant: Button resets to "Apply to Room".

### Edge E12: Host Pauses Listing
* **Action:** Host clicks `⋯` menu $\rightarrow$ "Pause Listing" on `NODE_MY_LISTINGS`.
* **Preconditions:** User is listing owner; listing is `'active'`.
* **Side Effects:**
  1. Updates `listings/{listingId}` $\rightarrow$ `status: 'paused'`.
  2. Triggers `invalidateListingDiscovery`.
* **Dependent Screens:**
  * Explore: Listing disappears immediately from Rooms & PG tabs.
  * Seekers with bookmarks: Listing badge shows "Temporarily Paused".
  * Applicants: Apply button disabled.
  * Host: Listing badge shows "Paused".

### Edge E13: Host Marks Listing Filled
* **Action:** Host clicks `⋯` menu $\rightarrow$ "Mark as Filled" on `NODE_MY_LISTINGS`.
* **Preconditions:** User is listing owner; listing is `'active'` or `'paused'`.
* **Side Effects:**
  1. Updates `listings/{listingId}` $\rightarrow$ `status: 'filled'`.
  2. Triggers `invalidateListingDiscovery`.
* **Dependent Screens:**
  * Explore: Listing removed from discovery.
  * Applicants: Notification that listing has been filled.

### Edge E14: Host Deletes Listing (Soft Delete)
* **Action:** Host clicks `⋯` menu $\rightarrow$ "Delete Room" $\rightarrow$ Confirms modal.
* **Preconditions:** User is listing owner.
* **Side Effects:**
  1. Updates `listings/{listingId}` $\rightarrow$ `isDeleted: true, status: 'closed'`.
  2. Triggers `invalidateListingDiscovery`.
* **Dependent Screens:**
  * Explore: Vanishes from all feeds.
  * Host: Removed from My Listings active list.

### Edge E15: User Blocks Another User
* **Action:** In chat or user profile, click "Block user" $\rightarrow$ Confirm.
* **Preconditions:** Authenticated, not blocking self.
* **Side Effects:**
  1. Appends target UID to `users/{uid}.blockedUserIds`.
* **Dependent Screens:**
  * Discovery: Blocked user completely vanishes from Explore Roommates and Host applicants.
  * Chat: Conversation disabled; message send blocked by security rules.
  * Applications: Blocked user cannot apply.
