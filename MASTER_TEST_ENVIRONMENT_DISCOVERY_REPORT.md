# NestMate Master Architecture & Test Environment Discovery Report

> **Investigation Scope & Compliance Notice:**  
> This report is strictly **DISCOVERY ONLY**. No source code has been altered, no deployments have been triggered, and no databases have been mutated. Every assertion is verified against the codebase with explicit `file:line` citations.

---

## TABLE OF CONTENTS
1. [SECTION A: DATA MODEL (FIRESTORE)](#section-a-data-model-firestore)
   - [1. Collections & Subcollections Architecture](#1-collections--subcollections-architecture)
   - [2. Enums and Allowed Values](#2-enums-and-allowed-values)
   - [3. Visibility and Eligibility Flags](#3-visibility-and-eligibility-flags)
   - [4. Cloud Functions vs Client Writes & Triggers](#4-cloud-functions-vs-client-writes--triggers)
   - [5. Firestore Security Rules Summary & Indexes](#5-firestore-security-rules-summary--indexes)
2. [SECTION B: USER JOURNEYS AND ROLES](#section-b-user-journeys-and-roles)
   - [6. User Types & Roles Derivation](#6-user-types--roles-derivation)
   - [7. Onboarding Branches & Persistence](#7-onboarding-branches--persistence)
   - [8. Route Registry, Guards & Initial Queries](#8-route-registry-guards--initial-queries)
3. [SECTION C: MATCHING + DISCOVERY](#section-c-matching--discovery)
   - [9. Explore Pipeline & Data Loading Architecture](#9-explore-pipeline--data-loading-architecture)
   - [10. computeMatch Inputs, Parsing & Failure Modes](#10-computematch-inputs-parsing--failure-modes)
   - [11. Match % Display Locations & Transported Payloads](#11-match--display-locations--transported-payloads)
4. [SECTION D: TEST INFRASTRUCTURE (CURRENT STATE)](#section-d-test-infrastructure-current-state)
   - [12. Firebase Emulator Configuration & Ports](#12-firebase-emulator-configuration--ports)
   - [13. Playwright, Vitest & Seed Scripts Status](#13-playwright-vitest--seed-scripts-status)
   - [14. Multi-User Authentication in Tests](#14-multi-user-authentication-in-tests)
   - [15. Storage & Image Handling](#15-storage--image-handling)
   - [16. Timestamps, Relative Dates & Clock Control](#16-timestamps-relative-dates--clock-control)
5. [SECTION E: LIMITS AND RISKS](#section-e-limits-and-risks)
   - [17. Codebase Performance Limits](#17-codebase-performance-limits)
   - [18. Known Weak Spots & Technical Debt](#18-known-weak-spots--technical-debt)
   - [19. Missing & Optional Data Edge Cases](#19-missing--optional-data-edge-cases)
   - [20. Essential Features Requiring E2E Test Coverage](#20-essential-features-requiring-e2e-test-coverage)
6. [SECTION F: RECOMMENDATIONS](#section-f-recommendations)
   - [21. Master Seeded Dataset Architecture (Deterministic)](#21-master-seeded-dataset-architecture-deterministic)
   - [22. Multi-Layer Testing Hierarchy](#22-multi-layer-testing-hierarchy)
   - [23. Top 10 Production Launch Risks (Ranked)](#23-top-10-production-launch-risks-ranked)
   - [24. Short Questions for Owner Input](#24-short-questions-for-owner-input)
   - [25. UNKNOWN / Needs Owner Input](#25-unknown--needs-owner-input)

---

## SECTION A: DATA MODEL (FIRESTORE)

### 1. Collections & Subcollections Architecture

| Collection / Subcollection | Document ID Format | Core Fields & Schema Types | Required vs Optional | Derived / Computed Fields | Queries & Access Patterns |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`users`** | Firebase Auth `UID` (28 chars, e.g. `u_abc123...`) | `name` (string), `email` (string), `role` (`'seeker'\|'owner'\|'admin'\|'moderator'`), `status` (`'active'\|'suspended'\|'banned'\|'deleting'\|'deleted'`), `city` (string), `localities` (array\<string\>), `budget` (number), `moveInDate` (string), `gender` (string), `roommateGenderPreference` (string), `onboardingComplete` (boolean), `roommateDiscoveryEnabled` (boolean), `isVerified` (boolean), `verificationLevel` (number 0–3), `quizAnswers` (map), `householdExpectations` (map), `housingPreferences` (map), `blockedUserIds` (array\<string\>), `createdAt` (timestamp), `updatedAt` (timestamp) | **Req:** `name`, `role`, `status`, `onboardingComplete`<br>**Opt:** `budget`, `moveInDate`, `gender`, `quizAnswers`, `localities` | `onboardingComplete` is derived from valid `name`, `city`, and 1–3 `localities` (`firestore.rules:154-162`). | `where('roommateDiscoveryEnabled', '==', true)` (`discoveryGateway.js:378`), `where('status', '==', 'active')`, `doc('users/{uid}')` |
| **`privateUserData`** | Auth `UID` | `phone` (string), `email` (string), `workEmail` (string), `whatsappNumber` (string), `updatedAt` (timestamp) | **Req:** `updatedAt`<br>**Opt:** all contact fields | None (strict PII quarantine vault). | `doc('privateUserData/{uid}')` by owner or admin only (`privateUserData.ts:5-11`, `firestore.rules:250-258`). |
| **`publicProfiles`** | Auth `UID` | `displayName` (string), `avatar` (string), `city` (string), `localities` (array\<string\>), `budgetBand` (string), `lifestyleBadges` (array\<string\>), `isVerified` (boolean), `updatedAt` (timestamp) | **Req:** `displayName`, `city`<br>**Opt:** `avatar`, `lifestyleBadges` | Sanitized projection of `users/{uid}` without PII (`firestore.rules:262-288`). | Public read for authenticated active users (`firestore.rules:270`). |
| **`publicListings`** | Auto-generated ID matching `listings/{id}` | `title` (string), `city` (string), `locality` (string), `monthlyRent` (number), `furnishing` (string), `images` (array\<string\>), `isOwnerVerified` (boolean) | **Req:** `title`, `city`, `monthlyRent`<br>**Opt:** `images`, `furnishing` | Projection of public-safe fields from `listings` (`firestore.rules:315-321`). | Anonymous or public explore queries. |
| **`userContacts`** | Auth `UID` | `phone` (string), `whatsappNumber` (string), `allowedUids` (array\<string\>), `updatedAt` (timestamp) | **Req:** `whatsappNumber`<br>**Opt:** `phone` | Populated on mutual connection acceptance (`firestore.rules:323-331`). | `doc('userContacts/{uid}')` by mutual accepted partners (`firestore.rules:325`). |
| **`acceptedPairs`** | `${userA}_${userB}` (lexicographically sorted) | `userA` (string), `userB` (string), `createdAt` (timestamp) | **Req:** All | Lock record validating mutual contact disclosure. | Security rule helper `isAcceptedConnection()` (`firestore.rules:334-340`). |
| **`listings`** | Auto-generated Firestore ID (20 chars) | `ownerId` (string), `title` (string), `description` (string), `city` (string), `locality` (string), `flatType` (string), `roomType` (string), `monthlyRent` (number), `partnerShare` (number), `totalRent` (number), `deposit` (number), `maintenance` (number), `furnishing` (`'unfurnished'\|'semi-furnished'\|'fully-furnished'`), `availableFrom` (string), `preferredGender` (string), `images` (array\<string\>), `amenities` (array\<string\>), `houseRules` (array\<string\>), `screeningQuestions` (array\<string\>), `isLiveInRoom` (boolean), `status` (`'active'\|'paused'\|'filled'\|'closed'\|'pending_verification'`), `isDeleted` (boolean), `createdAt` (timestamp), `updatedAt` (timestamp) | **Req:** `ownerId`, `title`, `city`, `locality`, `monthlyRent`, `status`, `createdAt`<br>**Opt:** `screeningQuestions`, `images`, `amenities`, `deposit` | `isLiveInRoom` (derived from host co-living choice), `rent` aliases. | `where('status', '==', 'active')` (`discoveryGateway.js:378`), `where('ownerId', '==', ownerId)` (`nestmateBackend.ts:1034`), `where('city', '==', city)` |
| **`connections`** | Auto-generated Firestore ID | `fromUserId` (string), `toUserId` (string), `listingId` (string/null), `status` (`'pending'\|'accepted'\|'rejected'\|'blocked'`), `type` (`'inquiry'\|'roommate'`), `note` (string), `createdAt` (timestamp), `updatedAt` (timestamp) | **Req:** `fromUserId`, `toUserId`, `status`, `createdAt`<br>**Opt:** `listingId`, `note` | None. | `where('fromUserId', '==', uid)` (`firestore.indexes.json:128`), `where('toUserId', '==', uid).where('status', '==', status)` (`firestore.indexes.json:142`) |
| **`connectionPairs`** | `${fromUserId}___${toUserId}` | `fromUserId` (string), `toUserId` (string), `connectionId` (string), `createdAt` (timestamp) | **Req:** All | Dedup concurrency lock (`nestmateBackend.ts:1648`). | Direct doc `get()` before request dispatch. |
| **`conversationPairs`** | `${minUid}___${maxUid}` | `participants` (array\<string\>), `roomId` (string), `createdAt` (timestamp) | **Req:** All | Dedup lock for chat room initialization (`firestore.rules:684-690`). | Direct doc `get()`. |
| **`chatRooms`** | `${minUid}___${maxUid}` | `participants` (array\<string\>), `lastMessage` (string), `lastMessageAt` (timestamp), `lastMessageSenderId` (string), `unreadCounts` (map\<uid, number\>), `listingId` (string), `threadType` (`'direct'\|'application'`), `latestApplicationId` (string), `latestApplicationStatus` (string) | **Req:** `participants`, `lastMessageAt`<br>**Opt:** `listingId`, `latestApplicationId` | `unreadCounts`, `latestApplicationStatus`. | `where('participants', 'array-contains', uid).orderBy('lastMessageAt', 'desc')` (`firestore.indexes.json:68`) |
| **`chatRooms/{roomId}/messages`** | Auto-generated Firestore ID | `senderId` (string), `recipientId` (string), `content` (string), `type` (`'text'\|'system_card'\|'application_status'`), `createdAt` (timestamp), `read` (boolean), `readAt` (timestamp/null) | **Req:** `senderId`, `content`, `createdAt`<br>**Opt:** `readAt`, `type` | None. | Ordered by `createdAt asc` on room subscription (`nestmateBackend.ts:740-755`). |
| **`notifications`** | Auto or `${refId}_${status}` | `userId` (string), `type` (`'connection_request'\|'connection_accepted'\|'new_message'\|'application_update'\|'verification'`), `title` (string), `message` (string), `link` (string), `read` (boolean), `createdAt` (timestamp) | **Req:** `userId`, `type`, `title`, `message`, `read`, `createdAt`<br>**Opt:** `link` | None. | `where('userId', '==', uid).orderBy('createdAt', 'desc')` (`firestore.indexes.json:160`) |
| **`applications`** | Auto-generated Firestore ID | `listingId` (string), `ownerId` (string), `applicantId` (string), `screeningAnswers` (map\<string, string\>), `status` (`'pending'\|'shortlisted'\|'selected'\|'rejected'\|'withdrawn'\|'declined_by_applicant'`), `createdAt` (timestamp), `updatedAt` (timestamp) | **Req:** `listingId`, `ownerId`, `applicantId`, `screeningAnswers`, `status`, `createdAt`<br>**Opt:** `updatedAt` | Status machine governed (`applicationState.ts:1-40`). | `where('ownerId', '==', ownerId)` (`nestmateBackend.ts:1035`), `where('applicantId', '==', uid)` (`nestmateBackend.ts:2504`), `where('listingId', '==', listingId)` (`nestmateBackend.ts:1148`) |
| **`applicationLocks`** | `${listingId}___${applicantId}` | `listingId` (string), `applicantId` (string), `applicationId` (string), `createdAt` (timestamp) | **Req:** All | Atomic concurrency lock enforcing 1 active application per applicant per listing (`firestore.rules:1096-1102`). | `doc('applicationLocks/${listingId}___${applicantId}')` |
| **`listingViews`** | Auto-generated ID | `listingId` (string), `viewerId` (string), `createdAt` (timestamp) | **Req:** `listingId`, `createdAt`<br>**Opt:** `viewerId` | None. | Incremental view count logging (`firestore.rules:868`). |
| **`ratings` / `reviews`** | Auto-generated ID | `authorId` (string), `targetUserId` (string), `listingId` (string), `score` (number 1–5), `comment` (string), `status` (`'published'\|'hidden'`), `createdAt` (timestamp) | **Req:** `authorId`, `targetUserId`, `score`, `createdAt`<br>**Opt:** `listingId`, `comment` | Aggregate user ratings. | `where('targetUserId', '==', targetUid).orderBy('createdAt', 'desc')` (`firestore.indexes.json:201`) |
| **`reports`** | Auto-generated ID | `reporterId` (string), `reportedUserId` (string), `reportedListingId` (string), `category` (`'spam_or_scam'\|'harassment'\|'inappropriate'\|'other'`), `details` (string), `status` (`'open'\|'under_review'\|'resolved'\|'dismissed'`), `createdAt` (timestamp) | **Req:** `reporterId`, `category`, `status`, `createdAt`<br>**Opt:** `reportedUserId`, `reportedListingId`, `details` | None. | Queried by Admin dashboard (`AdminPage.tsx:142`, `firestore.rules:1025`). |
| **`verifications` / `ownerVerifications`** | Document ID is user `UID` | `userId` (string), `documentType` (`'aadhaar'\|'passport'\|'voter_id'`), `documentUrl` (string), `status` (`'SUBMITTED'\|'UNDER_REVIEW'\|'APPROVED'\|'REJECTED'\|'RESUBMISSION_REQUIRED'`), `reviewNote` (string), `submittedAt` (timestamp), `reviewedAt` (timestamp) | **Req:** `userId`, `documentType`, `status`, `submittedAt`<br>**Opt:** `reviewNote`, `reviewedAt` | Sets `user.isVerified = true` upon approval (`AdminPage.tsx:30`). | Read by owner and admin (`firestore.rules:974, 999`). |
| **`agreements`** | Auto-generated ID | `listingId` (string), `hostId` (string), `tenantId` (string), `monthlyRent` (number), `deposit` (number), `startDate` (string), `status` (`'draft'\|'pending_otp'\|'executed'\|'cancelled'`), `createdAt` (timestamp) | **Req:** All except cancellation reason | None. | Read by participants (`firestore.rules:935`). |
| **`agreementOTPs`** | Agreement ID | `tenantOtpHash` (string), `hostOtpHash` (string), `expiresAt` (timestamp) | **Req:** All | Short-lived auth signing secrets (`firestore.rules:940`). | Write-only via functions / admin. |
| **`admins`** | Lowercased admin email (e.g. `mukvr46@gmail.com`) | `email` (string), `role` (`'admin'\|'moderator'\|'superadmin'`), `active` (boolean), `enabled` (boolean), `createdAt` (timestamp) | **Req:** `email`, `role`, `active`<br>**Opt:** None | Authoritative registry referenced by security rules (`firestore.rules:195-199`). | Read strictly by authenticated user matching `token.email` or staff (`firestore.rules:196`). |
| **`config`** | Config key (`'admin'`, `'maintenance'`) | `adminEmails` (array\<string\>), `banner` (string), `isMaintenanceMode` (boolean) | **Req:** None | Read-only app flags (`firestore.rules:204-207`). | Client loads during bootstrap. |
| **`discoverySignals`** | `'global'` | `updatedAt` (server timestamp) | **Req:** `updatedAt` | Signals client when active listings/users change (`index.js:69-91`). | Client snapshot listener (`index.js:69`). |
| **`accountExports`** | Auth `UID` | `userId` (string), `status` (`'queued'\|'processing'\|'completed'\|'failed'`), `downloadUrl` (string), `createdAt` (timestamp), `expiresAt` (timestamp) | **Req:** `userId`, `status`, `createdAt`<br>**Opt:** `downloadUrl` | GDPR Data Archive (`index.js:96-100`). | Read by owner (`firestore.rules:182`). |
| **`accountDeletionJobs`** | Auth `UID` | `userId` (string), `status` (`'queued'\|'processing'\|'completed'\|'failed'`), `reason` (string), `requestedAt` (timestamp) | **Req:** `userId`, `status`, `requestedAt` | GDPR deletion pipeline (`index.js:25-28`). | Read by owner (`firestore.rules:186`). |

---

### 2. Enums and Allowed Values

* **Roles:** `'seeker'`, `'owner'`, `'admin'`, `'moderator'` (`firestore.rules:22, 165`).
* **Housing Intent Values:** `'find_room'`, `'team_up'`, `'have_room'`, `'room_and_roommate'`, `'both'` (`sharedUserIntent.js:226, 242`).
* **Listing Status:** `'active'`, `'paused'`, `'filled'`, `'closed'`, `'pending_verification'` (`firestore.rules:446`).
* **Application Stages:** `'pending'`, `'shortlisted'`, `'selected'`, `'rejected'`, `'withdrawn'`, `'declined_by_applicant'` (`firestore.rules:1124-1128`, `applicationState.ts:4-10`).
* **Listing Types:** `'Private room'`, `'Full flat'`, `'PG / Coliving'` (`exploreEngine.js:3697`).
* **Room Types:** `'1 BHK'`, `'2 BHK'`, `'3 BHK'`, `'4+ BHK'` (`exploreEngine.js:3697`).
* **Gender Preferences:** `'Any'`, `'Female'`, `'Male'` (`exploreEngine.js:3703`, `matchEngine.ts:75-84`).
* **Lifestyle Fields:**
  * `smoke`: `'non_smoker'`, `'outside_only'`, `'smoker'` (`matchEngine.ts:121-125`).
  * `diet`: `'vegetarian'`, `'eggetarian'`, `'non_veg'`, `'flexible'` (`matchEngine.ts:127-132`).
  * `pets`: `'no_pets'`, `'pet_friendly'`, `'has_pets'` (`matchEngine.ts:140-144`).
  * `sleep`: `'early_riser'`, `'night_owl'`, `'flexible'` (`matchEngine.ts:134-138`).
  * `clean`: string tokens normalized via `normalizeHabit('clean', val)` (`matchEngine.ts:554-562`).
* **Move-In Values:** `'Immediately'`, `'Now'`, `'In 15 days'`, `'In a month'`, or raw ISO-8601 Date strings (`matchEngine.ts:87-113`, `exploreEngine.js:3700`).
* **Notification Types:** `'connection_request'`, `'connection_accepted'`, `'new_message'`, `'application_update'`, `'verification'`, `'system'` (`nestmateBackend.ts:2604-2617`).
* **Chat States / Thread Types:** `threadType`: `'direct' | 'application'`; `latestApplicationStatus`: matches application stages (`nestmateBackend.ts:778-782`).

---

### 3. Visibility and Eligibility Flags

| Flag | Document / Path | Rule / Logic Triggered | Evidence |
| :--- | :--- | :--- | :--- |
| `roommateDiscoveryEnabled` | `users/{uid}` | Must be `true` for a seeker or roommate candidate to appear in explore roommate feeds and discovery gateway queries. | `discoveryGateway.js:378`, `firestore.rules:241-304` |
| `onboardingComplete` | `users/{uid}` | Must be `true` to view member profiles, match breakdowns, and post listings. Trigger requires non-empty `name`, `city`, and 1–3 `localities`. | `firestore.rules:154-162`, `exploreEngine.js:2164` |
| `status` (`'active'`) | `users/{uid}` | If `status in ['banned', 'suspended', 'deleting', 'deleted']`, user is denied read/write access via `isActiveUser()` security rule and omitted from all discovery queries. | `firestore.rules:11-13, 48-52`, `discoveryGateway.js:13` |
| `isLiveInRoom` | `listings/{id}` | `true` marks the listing as an occupied home where the host is seeking a co-living flatmate, classifying host as "Live-in Host". `false` marks commercial property. | `sharedUserIntent.js:268-287`, `discoveryGateway.js:11` |
| `isDeleted` | `listings/{id}` | Soft-delete flag. Excluded from discovery gateway and listing lookups. | `discoveryGateway.js:95, 234` |
| `status` (`'active'`) | `listings/{id}` | Only `'active'` listings are publicly readable and returned in discovery queries. Drafts, paused, filled, or expired are hidden. | `firestore.rules:446`, `discoveryGateway.js:378` |
| `isVerified` / `verificationLevel` | `users/{uid}` | Level $\ge 2$ unlocks the "ID Verified" chip in matching, bypasses review gates on listing publication, and adds verification trust badges. | `matchEngine.ts:597`, `exploreEngine.js:3605` |
| `isAdmin` / `admins/{email}` | Firebase Auth / `admins` | Email must be verified and exist in `admins/{email}` with `role in ['admin', 'moderator', 'superadmin']` to access `/admin` route and security rule overrides. | `firestore.rules:27-41`, `AdminPage.tsx:149-172` |

---

### 4. Cloud Functions vs Client Writes & Triggers

* **Documents Written Exclusively by Cloud Functions:**
  * `discoverySignals/global`: Updated by `invalidateListingDiscovery` (`index.js:76`) and `invalidateMemberDiscovery` (`index.js:84`) whenever compatibility-relevant fields change.
  * `accountExports/{uid}`: Populated with archive download URLs by `accountJobs.runExport` (`index.js:98`).
  * `accountDeletionJobs/{uid}`: Managed by `deletionService.processJob` (`index.js:25`).
  * `chatRooms/{roomId}` canonical compatibility fields: Recomputed and synchronized via `applicationChatService.syncCompatibilityForEntity` (`index.js:80-89`).
* **Documents Written Directly by Client (governed by Firestore Security Rules):**
  * `users/{uid}`: Initial signup and profile updates (`firestore.rules:138-180`).
  * `listings/{listingId}`: Listing draft creation and edits by owner (`firestore.rules:440-480`).
  * `connections/{connectionId}` & `connectionPairs/{key}`: Connection requests and status updates (`firestore.rules:507-550`).
  * `chatRooms/{roomId}/messages/{msgId}`: Real-time chat messages by participants (`firestore.rules:700-740`).
  * `applicationLocks/{key}` & `applications/{id}`: Created simultaneously in client batch or Cloud Function (`firestore.rules:1096-1129`).
* **Triggers List:**
  1. `invalidateListingDiscovery`: `onDocumentWritten('listings/{id}')` (`index.js:76`).
  2. `invalidateMemberDiscovery`: `onDocumentWritten('users/{uid}')` (`index.js:84`).
  3. `processAccountDeletionJob`: `onDocumentCreated('accountDeletionJobs/{uid}')` (`index.js:25`).
  4. `processAccountExport`: `onDocumentWritten('accountExports/{uid}')` (`index.js:98`).
  5. `deliverBroadcast`: `onDocumentWritten('broadcasts/{id}')` (`index.js:99`).
  6. `cleanupAccountExports`: `onSchedule('every 24 hours')` (`index.js:100`).

---

### 5. Firestore Security Rules Summary & Indexes

#### Security Rules Summary (`app/firestore.rules`)
* `users/{userId}`: Public profile readable if `roommateDiscoveryEnabled == true` and not blocked. Private data readable only by self or staff (`isOwner(userId) || isStaff()`). Writes restricted to owner (`isOwner(userId)`), immutable `status` unless staff (`firestore.rules:138-180`).
* `privateUserData/{userId}`: Strictly locked to `isOwner(userId) || isAdmin()`. No other user can read (`firestore.rules:250-258`).
* `listings/{listingId}`: Public read allowed if `status == 'active'`. Updates and deletions restricted to listing owner (`isOwner(resource.data.ownerId)`) or staff (`firestore.rules:440-480`).
* `applications/{applicationId}`: Readable only by applicant (`applicantId == request.auth.uid`) or listing owner (`ownerId == request.auth.uid`). Create requires active user, active listing, matching screening questions, and valid `applicationLocks` (`firestore.rules:1104-1129`).
* `applicationLocks/{listingId___applicantId}`: Writable only if tied to valid application transaction (`firestore.rules:1096-1102`).
* `connections/{connectionId}`: Readable only by sender, receiver, or staff. Status transitions strictly enforced (`firestore.rules:507-550`).
* `chatRooms/{roomId}/messages/{msgId}`: Readable only by room participants. Create requires sender ID matching `request.auth.uid` (`firestore.rules:700-740`).

#### Composite Indexes Defined (`app/firestore.indexes.json`)
There are **20 composite indexes** declared:
1. `users`: `roommateDiscoveryEnabled` ASC, `city` ASC, `__name__` ASC
2. `users`: `onboardingComplete` ASC, `role` ASC, `city` ASC
3. `users`: `onboardingComplete` ASC, `city` ASC
4. `users`: `onboardingComplete` ASC, `role` ASC
5. `chatRooms`: `participants` CONTAINS, `lastMessageAt` DESC
6. `listings`: `status` ASC, `city` ASC, `createdAt` DESC
7. `listings`: `status` ASC, `createdAt` DESC
8. `listings`: `ownerId` ASC, `createdAt` DESC
9. `connections`: `fromUserId` ASC, `createdAt` DESC
10. `connections`: `toUserId` ASC, `status` ASC, `createdAt` DESC
11. `notifications`: `userId` ASC, `createdAt` DESC
12. `matches`: `userId` ASC, `createdAt` DESC
13. `matches`: `matchedUserId` ASC, `createdAt` DESC
14. `reviews`: `targetUserId` ASC, `createdAt` DESC
15. `listings`: `city` ASC, `status` ASC, `createdAt` DESC
16. `users`: `status` ASC, `roommateDiscoveryEnabled` ASC, `__name__` ASC
17. `users`: `status` ASC, `roommateDiscoveryEnabled` ASC, `city` ASC, `__name__` ASC
18. `listings`: `ownerId` ASC, `status` ASC
19. `connections`: `fromUserId` ASC, `toUserId` ASC
20. `applications`: `ownerId` ASC, `applicantId` ASC

#### Missing Index Warning & Performance Workaround
* **The Missing Index:** Querying `applications` by `ownerId` + `status` + `createdAt DESC` (required for sorting host applicants by newest) lacks a composite index in `firestore.indexes.json`.
* **Codebase Workaround:** In `nestmateBackend.ts:1035`, the code runs `onSnapshot(query(collection(db, 'applications'), where('ownerId', '==', ownerId)))` without an `orderBy` or `status` filter, pulling all applications into client memory and sorting them in JavaScript to prevent a fatal Firestore `FAILED_PRECONDITION` index error.

---

## SECTION B: USER JOURNEYS AND ROLES

### 6. User Types & Roles Derivation

Role derivation is centralized in `app/functions/sharedUserIntent.js:150-360` and `app/src/lib/roleNavigation.ts`:

```mermaid
flowchart TD
    Start[User Profile / Auth] --> CheckAdmin{Is Admin Doc Present?}
    CheckAdmin -- Yes --> Admin[Admin / Moderator]
    CheckAdmin -- No --> CheckIntents[Inspect housingPreferences.activeIntents & role]
    
    CheckIntents --> HasListings{Has active listing with isLiveInRoom == true?}
    HasListings -- Yes --> LiveInHost[Live-In Host wanting Roommate]
    HasListings -- No --> IsCommercial{role == 'owner' & ownerType == 'landlord'?}
    
    IsCommercial -- Yes --> CommercialLandlord[PG Owner / Commercial Landlord]
    IsCommercial -- No --> CheckSeekerIntents{intents includes 'team_up'?}
    
    CheckSeekerIntents -- Yes --> TeamUpSeeker[Team-Up Seeker]
    CheckSeekerIntents -- No --> CheckFindRoom{intents includes 'find_room'?}
    
    CheckFindRoom -- Yes --> RoomSeeker[Room Seeker]
    CheckFindRoom -- No --> BothCheck{Has listing AND looking for room?}
    BothCheck -- Yes --> BothHostSeeker[Dual Role: Host + Seeker]
    BothCheck -- No --> DefaultSeeker[Standard Seeker]
```

* **Live-in Host:** `claimsHaveRoom && hasValidAvailableRoom && ownerType !== 'landlord'` (`sharedUserIntent.js:268-287`).
* **Room Seeker:** `intents.includes('find_room')` (`sharedUserIntent.js:226`).
* **Team-up Seeker:** `intents.includes('team_up')` (`sharedUserIntent.js:242`).
* **PG Owner / Commercial Landlord:** `role === 'owner' && (ownerType === 'landlord' || (!isLiveInHost && !claimsHaveRoom))` (`sharedUserIntent.js:290-310`).
* **Dual Role (Host + Seeker):** `isLookingForRoom && isPropertyHost` or `claimsFindRoom && claimsHaveRoom` with at least 1 listing (`sharedUserIntent.js:315-330`).
* **Admin / Moderator:** Verified email matching document in `admins/{email}` with `role in ['admin', 'moderator', 'superadmin']` (`AdminPage.tsx:165`, `firestore.rules:32-35`).

---

### 7. Onboarding Branches & Persistence

Managed via `app/src/components/AuthModal.tsx:98-134` and `app/src/lib/profileEditor.ts:155-218`:

1. **Step 1: Authentication (`AuthModal.tsx`):**
   * Methods: Email/Password signup/signin or Google Popup.
   * On Success: If brand new user, sets `users/{uid}` with `onboardingComplete: false, status: 'active', createdAt: serverTimestamp()`.
2. **Step 2: Intent Selection Modal:**
   * Options:
     * `find_room` $\rightarrow$ sets `housingPreferences.activeIntents = ['find_room']`, `role = 'seeker'`.
     * `team_up` $\rightarrow$ sets `housingPreferences.activeIntents = ['team_up']`, `role = 'seeker'`.
     * `have_room` $\rightarrow$ sets `housingPreferences.activeIntents = ['have_room']`, `role = 'owner'`.
     * `both` $\rightarrow$ sets `housingPreferences.activeIntents = ['find_room', 'have_room']`.
3. **Step 3: Core Preferences / Questionnaire (`/profile?section=prefs`):**
   * Inputs: City selection, 1–3 Localities, Budget range (`budgetMin`, `budgetMax`), Move-in date, Gender, Habits quiz (sleep, diet, smoke, pets, clean).
   * Firestore Write on Save:
     ```typescript
     await updateDoc(doc(db, 'users', uid), {
       city, localities, budget, moveInDate, gender,
       roommateGenderPreference, quizAnswers,
       onboardingComplete: true, // Triggered by valid name, city, localities
       roommateDiscoveryEnabled: true,
       updatedAt: serverTimestamp()
     });
     ```
4. **Back / Skip / Refresh Handling:**
   * If user skips or refreshes before submitting Step 3, `onboardingComplete` remains `false`.
   * When navigating to protected features (explore matchmaking, booking, messaging), the UI checks `profile?.onboardingComplete` and redirects back to complete onboarding.

---

### 8. Route Registry, Guards & Initial Queries

| Route / Path | Access Guard | Redirect on Failure | Queries Executed on Page Load | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **`/`** | Public | None | Static landing assets, cached featured listings (`LandingPage.tsx`). | `App.tsx:55` |
| **`/login`** | Public | Opens `AuthModal`, redirects to `returnTo` or `/explore` | None | `App.tsx:14-31` |
| **`/explore`** | Public browsing (preferences auth-gated) | Unauthenticated users can view cards; clicking chat/connect triggers `openAuthModal` | `readDiscovery({ action: 'places' \| 'people' })` callable via Cloud Functions (`discoveryGateway.js:212`). | `App.tsx:57`, `ExplorePage.tsx:26-38` |
| **`/saved`** | Auth Required | `openAuthModal` | `users/{uid}` bookmarks / saved array query (`nestmateBackend.ts`). | `App.tsx:58`, `ExplorePage.tsx:38` |
| **`/messages`** | Auth Required | `openAuthModal` | `query(collection(db, 'chatRooms'), where('participants', 'array-contains', uid), orderBy('lastMessageAt', 'desc'))` (`nestmateBackend.ts:740`). | `App.tsx:59` |
| **`/notifications`** | Auth Required | `openAuthModal` | `query(collection(db, 'notifications'), where('userId', '==', uid), orderBy('createdAt', 'desc'))` (`nestmateBackend.ts:1820`). | `App.tsx:60` |
| **`/connections`** | Auth Required | Redirects to `/messages?box=requests` | None (legacy redirect) | `App.tsx:61` |
| **`/listings`** | Auth Required (Owner or Host) | `openAuthModal` | `query(collection(db, 'listings'), where('ownerId', '==', uid))` + `query(collection(db, 'applications'), where('ownerId', '==', uid))` (`nestmateBackend.ts:861, 1035`). | `App.tsx:62` |
| **`/profile`** | Auth Required | `openAuthModal` | `doc('users/{uid}')`, `doc('privateUserData/{uid}')` (`privateUserData.ts:15`). | `App.tsx:63` |
| **`/admin`** | Staff / Admin Only | Redirects to Admin Sign-In login panel | `doc('admins/{email}')`, `collection('reports')`, `collection('ownerVerifications')`, `collection('broadcasts')` (`AdminPage.tsx:142-172`). | `App.tsx:64`, `AdminPage.tsx:149` |
| **`/help`** | Public | None | Static FAQ and support ticket modal (`HelpPage.tsx`). | `App.tsx:65` |

---

## SECTION C: MATCHING + DISCOVERY

### 9. Explore Pipeline & Data Loading Architecture

* **Gateway API:** Explore queries run via the `readDiscovery` Cloud Function callable (`discoveryGateway.js:64, 212`). If the gateway fails, the client falls back to direct bounded Firestore reads (`exploreEngine.js:2840-2910`).
* **Page Size:** 12 items default, capped at 24 per page (`Math.min(24, Math.max(1, data.limit || 12))`, `discoveryGateway.js:376`).
* **Pagination Method:** Document cursor-based via Firestore `query.startAfter(cursorDoc)` (`discoveryGateway.js:387`).
* **Server-Side Filters:**
  * For Listings: `where('status', '==', 'active')`, `where('city', '==', city)` (`discoveryGateway.js:378-381`).
  * For Roommates: `where('roommateDiscoveryEnabled', '==', true)`, `where('city', '==', city)` (`discoveryGateway.js:378-381`).
* **Client-Side Filters (Executed in Memory on Loaded Batch):**
  * Sub-locality string match and full-text keyword search (`#q` input).
  * Price / budget range slider (`partnerShare <= maxRent`).
  * Furnishing selection (`unfurnished`, `semi-furnished`, `fully-furnished`).
  * Lifestyle matching sorting (`'m'` for match %, `'recent'` for date, `'a'` for price ascending, `'d'` for price descending) (`exploreEngine.js:3720-3790`).

---

### 10. `computeMatch` Inputs, Parsing & Failure Modes

Algorithm verified in `app/src/lib/matchEngine.ts:158-641`:

```mermaid
graph TD
    A[Viewer Entity] & B[Candidate Entity] --> Engine[computeMatch Viewer, Candidate]
    Engine --> F1[1. Budget Overlap - 25%]
    Engine --> F2[2. City & Locality - 20%]
    Engine --> F3[3. Move-in Proximity - 15%]
    Engine --> F4[4. Two-Way Gender Check - 15%]
    Engine --> F5[5. Lifestyle Quiz - 25%]
    
    F4 -- Gender Veto Conflict --> Cap[Cap Score at 30%]
    F1 & F2 & F3 & F4 & F5 --> Eval{Known Factors >= 3?}
    Eval -- No --> NullScore[Score: null 'Not enough info']
    Eval -- Yes --> Calc[Weighted Score Aggregation]
    Cap --> Calc
    Calc --> Output[Final Match % 0 - 100]
```

* **Factor 1: Budget Overlap (25% Weight, `matchEngine.ts:178-301`):**
  * Seeker vs Listing: If candidate rent $\le$ seeker budget, score = 1.0; if within 15%, score = 0.6; else 0.0.
  * Person vs Person: Overlapping ranges return 1.0; gaps $\le 15\%$ return 0.6; else 0.0.
  * Parsing: Reads `budget`, `monthlyRent`, `partnerShare`, `totalRent`. Strips currency symbols (`₹`, `,`) using `parseNumber()`.
* **Factor 2: Location (20% Weight, `matchEngine.ts:304-378`):**
  * Same city + overlapping locality = 1.0. Same city with different localities = 0.6. Same city with no locality specified = 0.85. Different cities = 0.0.
* **Factor 3: Move-In Timeline (15% Weight, `matchEngine.ts:381-432`):**
  * Parsed via `parseMoveInDays(val, refDate)`.
  * Difference $\le 15$ days = 1.0; $\le 45$ days = 0.6; $> 45$ days = 0.0.
* **Factor 4: Gender Preference (Two-Way) (15% Weight, `matchEngine.ts:435-493`):**
  * Must satisfy **both** viewer's preference for candidate and candidate's preference for viewer.
  * **Hard Conflict Trigger:** If either party rejects the other, `hasHardConflict = true`, capping the entire match score at 30% maximum (`matchEngine.ts:618`).
* **Factor 5: Lifestyle Quiz (25% Weight, `matchEngine.ts:496-588`):**
  * Compares 5 categories: `smoke`, `diet`, `pets`, `sleep`, `clean`.
  * Average of available lifestyle categories determines score.
* **Thresholds & Edge Cases:**
  * If fewer than 3 factors are known, `score: null` is returned ("Not enough info", `matchEngine.ts:602`).
  * A 100% score requires at least 4 known matching factors; otherwise capped at 95% (`matchEngine.ts:623`).
  * *Failure Mode Risk:* `parseMoveInDays` regex handles "Immediately", "15 days", "1 month", "2 months", and ISO dates. Freeform inputs like "Next Monday" or "Mid October" fail date parsing, defaulting to `null` and dropping timeline factor.

---

### 11. Match % Display Locations & Transported Payloads

1. **Explore Room Cards:** Rendered as `.card .m-badge` badge (e.g. `92% Match`). Data passed: viewer profile + listing document (`exploreEngine.js:3580`).
2. **Explore Flatmate Cards:** Rendered as `.card.rm .match-pill`. Data passed: viewer profile + candidate profile (`exploreEngine.js:3640`).
3. **Room Detail Drawer:** Header badge with match percentage and quick chips (`Fits budget`, `Same locality`, `Non-smoker`) (`exploreEngine.js:4210`).
4. **Match Breakdown Popup Modal (`#nm-breakdown-ov`):** Triggered by clicking match badge. Opens full modal displaying progress bars and details for all 5 factors via `renderMatchBreakdownHtml` (`exploreEngine.js:4850`).
5. **Host Applicant Management:** Rendered in applicant card `apc()` showing applicant compatibility score against the specific room listing (`exploreEngine.js:6120`).
6. **Chat Room Header & Context Card:** Displays live compatibility badge and reason codes between chat participants (`nestmateBackend.ts:784-785`).

---

## SECTION D: TEST INFRASTRUCTURE (CURRENT STATE)

### 12. Firebase Emulator Configuration & Ports

* **Configuration Files:**
  * Default (`app/firebase.json:60-74`):
    * Auth: `9099`
    * Firestore: `8080`
    * Storage: `9199`
    * Functions: `5001`
  * Isolated Test Suite (`app/firebase.e2e.json:13-18`):
    * Auth: `19099`
    * Firestore: `18080`
    * Storage: `19199`
    * Functions: `15001`
  * **Hosting Emulator:** NOT configured in `emulators` in either file. Web app runs via Vite dev server (`localhost:5173`).
* **Automatic Client Connection Logic:**
  * Implemented in `app/src/lib/firebase.ts:43-57`:
    ```typescript
    if (import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
      connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', firestorePort);
      connectStorageEmulator(storage, '127.0.0.1', storagePort);
      connectFunctionsEmulator(functions, '127.0.0.1', functionsPort);
    }
    ```
  * Fail-closed: Only connects when explicit environment flag is `'true'`.

---

### 13. Playwright, Vitest & Seed Scripts Status

* **Playwright Setup:**
  * Version: `@playwright/test ^1.63.0` installed in root `package.json:30`.
  * Configs: `playwright.config.ts` (main integration) and `playwright.readiness.config.ts` (smoke/production-readiness).
  * Spec Files: **42 test specs** in `tests/` covering API, E2E features, and security rules.
* **Vitest Setup:**
  * Version: `vitest ^4.1.11` in `app/package.json:48`.
  * Spec Files: **55 unit test files** in `app/src/lib/*.test.ts` totaling **728 unit tests**.
* **Existing Seed Scripts:**
  * `tests/seed/emulator-universe.cjs`: Seeds standard test personas, listings, connections, and chat messages into emulators.
  * `tests/seed/seedUniverse.ts`: Deterministic universe builder.
  * **Production Protection Guard:** Guarded by `tests/helpers/environmentGuard.ts:24-47` and `failClosed()` in `emulator-universe.cjs:13-25`. Throws fatal error if `NODE_ENV === 'production'`, `NEST_ENV === 'production'`, or if project is `nestmate-prod` or `nestmate-production`. Target accounts `mukvr46@gmail.com` and `mukesh@nestmate.in` are protected by a strict Zero-Touch policy.

---

### 14. Multi-User Authentication in Tests

* **Without Real Google Auth:**
  1. **Firebase Auth Emulator REST API:**
     * Direct user creation: `POST http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key` with `{ email, password, returnSecureToken: true }`.
     * Direct sign-in: `POST http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`.
  2. **Firebase Admin SDK Custom Tokens:**
     * `admin.auth().createCustomToken(uid, { email, email_verified: true })` followed by client `signInWithCustomToken(auth, token)`.
  3. **Fast Batch Seeding Recipe:**
     * Write user document to Auth emulator via REST API or Admin SDK, then write `users/{uid}` and `privateUserData/{uid}` directly using Admin Firestore (`tests/seed/emulator-universe.cjs:50-80`).

---

### 15. Storage & Image Handling

* Handled by Firebase Storage emulator at port `9199` (or `19199` for E2E).
* Storage security rules enforced via `app/storage.rules:1-185`.
* **Fake Image Support:**
  * The discovery gateway and UI support inline data URLs: `data:image/jpeg;base64,...` (`discoveryGateway.js:26-27`).
  * Tests can supply SVG or 1x1 pixel base64 PNGs directly in listing `images` arrays without uploading files to Storage.

---

### 16. Timestamps, Relative Dates & Clock Control

* Relative dates are computed using `Date.now()` or Firestore timestamps.
* In `app/src/lib/matchEngine.ts:87`, `parseMoveInDays(val, refDate = Date.now())` explicitly accepts a `refDate` parameter.
* In tests, time is deterministically frozen:
  * Vitest: `vi.setSystemTime(new Date('2026-10-01T06:00:00.000Z'))`.
  * Playwright: `page.clock.setFixedTime(new Date('2026-10-01T06:00:00.000Z'))`.
  * Seed data uses fixed scenario clock: `2026-10-01T06:00:00.000Z` (`emulator-universe.cjs:10`).

---

## SECTION E: LIMITS AND RISKS

### 17. Codebase Performance Limits

1. **N+1 Entity Reads in Discovery Gateway:**
   * In `discoveryGateway.js:393-407`, resolving a page of 12 people triggers individual parallel `account(db, uid)` and `eligiblePerson(db, uid)` fetches. Under 1,000 concurrent requests, this will exhaust Firestore read quotas.
2. **Owner Applicants Unindexed Pull:**
   * In `nestmateBackend.ts:1035`, all applications for an owner are pulled into the client without pagination or Firestore-level ordering. A listing with 100+ applicants will cause frame drops during client-side sorting and card DOM re-rendering.
3. **Full-Text Keyword Search is Client-Side Regex:**
   * In `exploreEngine.js:3720`, search bar input (`#q`) filters the loaded 12–24 in-memory records using regex rather than a database index or search engine (e.g. Algolia/Typesense). Items beyond the current page cannot be searched.
4. **Snapshot Listener Overload:**
   * An active user holds 3 persistent Firestore WebSocket listeners: `chatRooms` (`where participants contains uid`), `notifications` (`where userId == uid`), and `connections` or `applications`. At 1,000 simultaneous users, 3,000 open connections are held.

---

### 18. Known Weak Spots & Technical Debt

1. **`exploreEngine.js` Monolith:**
   * Measures **7,228 lines of imperative DOM mutations** (`document.createElement`, `innerHTML`, `classList`). It handles rendering, routing, search, filtering, chat initiation, and applicant processing in a single file without component isolation.
2. **Hardcoded Exclusion Lists:**
   * `discoveryGateway.js:375`: Hardcoded list `SEEDED_UIDS = new Set(['user_ananya_chennai', 'user_karthik_chennai', 'user_rohit_bengaluru'])` is embedded in Cloud Functions. If seed data uses these IDs, they vanish from discovery.
3. **Zero Automated E2E Coverage on Digital Agreements:**
   * `agreements` and `agreementOTPs` collections have Firestore security rules (`firestore.rules:935-970`), but zero integration tests in `tests/api/` or `tests/e2e/`.
4. **Account Deletion Flag:**
   * In `app/functions/index.js:18`, `const ACCOUNT_DELETION_AVAILABLE = false;` disables user self-deletion in production functions.

---

### 19. Missing & Optional Data Edge Cases

* **Users Missing Localities:** `localities` array empty or missing $\rightarrow$ defaults to whole city match (`matchEngine.ts:360`).
* **Users Missing Budget:** `budget` is 0 or null $\rightarrow$ budget factor returns `unknown` (-1 score), chips omitted.
* **Users Missing Lifestyle Quiz:** `quizAnswers` empty $\rightarrow$ lifestyle factor marked `unknown`.
* **Listings Missing Screening Questions:** `screeningQuestions` empty or omitted $\rightarrow$ application submits without questionnaire modal.
* **Listings Missing Deposit / Maintenance:** Values default to 0; total rent calculations must guard against `NaN`.

---

### 20. Essential Features Requiring E2E Test Coverage

1. **Digital Co-Living Rental Agreements:** Drafting agreement, generating OTP, signing via OTP, and state transition to `executed`.
2. **Schedule a Tour / Room Visit:** In-person and virtual visit scheduling flow between seeker and host.
3. **User Moderation & Blocking:** Block user $\rightarrow$ ensures blocked user disappears from search, cannot send messages, and cannot apply.
4. **Abuse Reporting Flow:** Submitting report $\rightarrow$ admin reviews in `/admin` $\rightarrow$ marks resolved or bans user.
5. **Government ID KYC Verification:** Uploading document $\rightarrow$ status changes to `SUBMITTED` $\rightarrow$ admin approves $\rightarrow$ `isVerified: true` badge unlocks.
6. **Account Data Export & GDPR Purge:** Requesting data archive $\rightarrow$ background function builds zip $\rightarrow$ download link verified.

---

## SECTION F: RECOMMENDATIONS

### 21. Master Seeded Dataset Architecture (Deterministic)

To ensure repeatability, seed generation must use a Pseudo-Random Number Generator (PRNG) with a fixed seed (e.g. Mulberry32 with seed `0x4E455354`).

```mermaid
classDiagram
    class UserPersonaMatrix {
        +Seekers: 10 personas (budget 8k-45k)
        +LiveInHosts: 5 personas (1-3 listings)
        +CommercialLandlords: 3 personas (PG & Coliving)
        +Admins: 2 verified accounts
        +EdgeCases: Banned, Incomplete, QuotaExhausted
    }
    class ListingMatrix {
        +ActiveRooms: 20 (Bengaluru, Chennai, Mumbai)
        +PendingVerification: 5
        +Paused: 3
        +Filled: 4
        +Closed: 2
    }
    class RelationshipMatrix {
        +Applications: 15 across all 6 statuses
        +Connections: 10 (pending, accepted, blocked)
        +ChatRooms: 8 with unread message counts
        +Verifications: 5 (submitted, approved, rejected)
    }
    UserPersonaMatrix --> ListingMatrix : owns
    UserPersonaMatrix --> RelationshipMatrix : participates
    ListingMatrix --> RelationshipMatrix : references
```

#### Proposed Dataset Matrix:
* **Users (25 Accounts):**
  * 10 Room Seekers: Varied budgets (₹8,000 to ₹45,000), move-in dates (Immediate, 15 days, 45 days), habits (veg/non-veg, smoker/non-smoker, early bird/night owl).
  * 5 Live-in Hosts: Profiles with `isLiveInRoom == true`, active room listings.
  * 3 Commercial Owners: PG and full flat owners (`ownerType: 'landlord'`).
  * 2 Admins: `admin@nestmate-test.com`, `moderator@nestmate-test.com`.
  * 5 Edge Case Personas: Incomplete profile (`onboardingComplete: false`), suspended user, banned user, quota exhausted user, deleted account stub.
* **Listings (34 Listings):**
  * 20 Active Listings: Across Bengaluru (Koramangala, Indiranagar, HSR, Whitefield) and Chennai (Adyar, Velachery).
  * 5 Pending Verification Listings.
  * 3 Paused Listings.
  * 4 Filled / Occupied Listings.
  * 2 Closed Listings.
* **Applications (18 Applications covering all 6 states):**
  * 4 `pending`, 3 `shortlisted`, 3 `selected`, 4 `rejected`, 2 `withdrawn`, 2 `declined_by_applicant`.
* **Communication & Verification:**
  * 8 Chat rooms with active message histories and unread counts.
  * 5 KYC Owner Verifications (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `RESUBMISSION_REQUIRED`).
  * 4 Moderation Reports (`open`, `resolved`).

---

### 22. Multi-Layer Testing Hierarchy

```
┌────────────────────────────────────────────────────────┐
│  Layer 5: Visual Regression & Layout Consistency       │
│  (Desktop 1440px, Tablet 768px, Mobile 390px)          │
├────────────────────────────────────────────────────────┤
│  Layer 4: Playwright Multi-User E2E Workflows          │
│  (Seeker apply -> Host shortlist -> Chat -> Select)    │
├────────────────────────────────────────────────────────┤
│  Layer 3: Security Rules & Boundary Enforcement        │
│  (@firebase/rules-unit-testing: PII quarantine, locks) │
├────────────────────────────────────────────────────────┤
│  Layer 2: Cloud Functions & Gateway Integration        │
│  (readDiscovery, submitRoomApplication, syncCompat)    │
├────────────────────────────────────────────────────────┤
│  Layer 1: Pure Unit Tests (Vitest)                     │
│  (matchEngine, userIntent, profileEligibility, parsing)│
└────────────────────────────────────────────────────────┘
```

1. **Layer 1: Unit Tests (Vitest):** Core algorithms (`matchEngine.ts`, `cityNormalization.ts`, `sharedUserIntent.ts`). Instant feedback, zero network.
2. **Layer 2: Cloud Functions & Gateway Integration:** Test callable functions and triggers against emulators using Admin SDK.
3. **Layer 3: Firestore & Storage Security Rules:** Validate that seekers cannot read `privateUserData`, cannot mutate application status illegally, and that locked documents reject unauthorized writes.
4. **Layer 4: Playwright End-to-End User Journeys:** Run two browser contexts simultaneously (Seeker in Context A, Host in Context B) to test real-time chat, application submission, screening question modals, and notifications.
5. **Layer 5: Visual Regression:** Viewport checks for Mobile (390px), Tablet (768px), and Desktop (1440px) to prevent UI regressions.

---

### 23. Top 10 Production Launch Risks (Ranked)

| Rank | Risk Area | Root Cause & Evidence | Potential Production Impact |
| :---: | :--- | :--- | :--- |
| **1** | **`exploreEngine.js` Architecture** | 7,228 lines of raw, unbundled imperative DOM manipulation (`exploreEngine.js:1-7228`). | High fragility; minor DOM query selector discrepancies break navigation, search, and detail drawers silently. |
| **2** | **Missing Composite Index on Applications** | No composite index for `applications` on `ownerId` + `status` + `createdAt DESC` (`firestore.indexes.json`). | Developers adding standard order clauses will crash host applicant dashboards with `FAILED_PRECONDITION`. |
| **3** | **Unindexed Client Search** | Search input (`#q`) filters loaded in-memory records using regex rather than backend search (`exploreEngine.js:3720`). | Users searching for a specific locality get zero results if that locality is on page 2 or 3 of Firestore results. |
| **4** | **N+1 Entity Reads in Discovery Gateway** | Discovery gateway iterates and executes individual `account()` and `eligiblePerson()` calls for every item on a page (`discoveryGateway.js:393`). | Severe Firestore read spikes and potential quota exhaustion under traffic spikes. |
| **5** | **Account Deletion Disabled** | `ACCOUNT_DELETION_AVAILABLE = false` hardcoded in Cloud Functions (`index.js:18`). | Non-compliance with Google Play Store / App Store guidelines and GDPR "Right to Erasure" requirements. |
| **6** | **Hardcoded Seed UIDs in Cloud Function** | Cloud function contains `SEEDED_UIDS = new Set(['user_ananya_chennai', ...])` (`discoveryGateway.js:375`). | Hidden coupling between test naming conventions and production backend discovery filtering. |
| **7** | **In-Memory Applicant Rendering Lag** | `subscribeOwnerListings` pulls all owner applications into client memory without limits (`nestmateBackend.ts:1035`). | Hosts with popular listings (100+ applicants) experience browser lag and memory leaks. |
| **8** | **Freeform Date Parsing Failures** | `parseMoveInDays` handles regex patterns but drops colloquial strings like "Mid next month" (`matchEngine.ts:94-113`). | Match score drops from 95% to null ("Not enough info") due to an unparsed move-in date string. |
| **9** | **Real-Time Listener Multiplicity** | Each client maintains up to 4 concurrent Firestore WebSocket listeners (`chatRooms`, `applications`, `connections`, `notifications`). | High concurrent connection overhead on Firebase free/pay-as-you-go tiers. |
| **10** | **Untested Rental Agreement Feature** | `agreements` and `agreementOTPs` collections exist in rules but have no automated E2E tests (`firestore.rules:935`). | Critical legal document feature could fail in production without team noticing. |

---

### 24. Short Questions for Owner Input

1. **Account Deletion Policy:** The codebase explicitly sets `ACCOUNT_DELETION_AVAILABLE = false;` in `app/functions/index.js:18` citing a "Founder D17 decision". Should the master test suite test the soft-anonymization routine, or should account deletion remain permanently disabled for launch?
2. **Backend Search Integration:** Is the client-side regex search on the active page intentional for MVP, or should we plan integration with an indexed search provider (e.g. Algolia or Firestore Vector/Prefix search)?
3. **Agreements & OTP Scope:** Are digital rental agreements (`agreements` and `agreementOTPs`) slated for the immediate launch, or is this a post-MVP roadmap feature that should be skipped in readiness gates?
4. **Hardcoded Test UIDs:** Should the hardcoded `SEEDED_UIDS` in `app/functions/discoveryGateway.js:375` be replaced with a metadata flag (e.g. `isMock: true` or `environment !== 'production'`) before seeding the new master test dataset?

---

### 25. UNKNOWN / Needs Owner Input

* **Billing & Monetization System:** The app features pricing plans (`tests/e2e/features/pricing/pricingPlans.spec.ts`) and connection limits (`quota_full`), but Razorpay / Stripe webhook handlers and payment collection schemas (`orders`, `payments`, `subscriptions`) are currently absent from `firestore.rules` and `functions/index.js`. It is UNKNOWN if live payment collection is part of Phase 1 launch or deferred to Phase 2.
* **Notification Delivery Provider:** System notifications are saved to the `notifications` Firestore collection, but external email/SMS/WhatsApp integration code (SendGrid, Twilio, Gupshup, Firebase Cloud Messaging APNs/FCM) is not present in Cloud Functions. It is UNKNOWN whether email or SMS push notifications should be stubbed or actively integrated.
