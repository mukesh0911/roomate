# NestMate Master Test System: Scenario Matrix (SCENARIO_MATRIX)

> **Specification Authority:** Principle 4 ("Every State × Every Actor") and Phase A Directive.  
> This matrix maps all operational dimensions, pairwise interaction sets, boundary-value tests, and end-to-end critical journeys.

---

## 1. Matrix Dimensions & Value Space

```
┌───────────────────────┬────────────────────────────────────────────────────────────────────────┐
│ Dimension             │ Parameter Space / Discrete Values                                      │
├───────────────────────┼────────────────────────────────────────────────────────────────────────┤
│ 1. User Role (8)      │ Seeker (find_room), Team-Up Seeker, Live-In Host, Commercial Landlord/ │
│                       │ PG Owner, Dual Role (Host+Seeker), New User (Not Onboarded), Blocked,  │
│                       │ Suspended / Banned                                                     │
│ 2. Viewport (4)       │ 360px (Galaxy S8), 390px (iPhone 14/15/16), 768px (iPad), 1440px (Mac) │
│ 3. Network (3)        │ Fast (Broadband/LAN), Slow 3G (400ms, 500kbps), Offline Mid-Action     │
│ 4. Data Completeness  │ Full, Missing Budget, Missing Localities, Missing Quiz, No Photo,     │
│    (7)                │ Long Text Boundary (60c name / 2000c answer), Tamil / Hindi / Emoji    │
│ 5. Volume Tier (4)    │ Micro (10), Standard Scenario (34), Market (450), Burst / Stress (3k) │
│ 6. Listing Status (6) │ Active, Paused, Filled, Closed, Pending Verification, isDeleted        │
│ 7. Application Status │ Pending, Shortlisted, Selected, Rejected, Withdrawn, Declined Offer    │
│    (6)                │                                                                        │
│ 8. Scenario Clock (5) │ Fixed: 2026-10-01T06:00:00Z. Boundary days: Day 0, 15, 16, 45, 46    │
└───────────────────────┴────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Test Case Distribution & Case Counts

| Functional Area | Pairwise Cases | Boundary Value Cases | Critical Journeys | Total Cases |
| :--- | :---: | :---: | :---: | :---: |
| **A. Acquisition & Onboarding** | 24 | 8 | 2 | **34** |
| **B. Discovery, Search & Filters** | 36 | 16 | 2 | **54** |
| **C. Matching & Factor Breakdown** | 22 | 22 | 1 | **45** |
| **D. Hosting & My Listings** | 20 | 14 | 2 | **36** |
| **E. Applications & Decisions** | 26 | 14 | 2 | **42** |
| **F. Real-Time Chat & Social** | 14 | 6 | 1 | **21** |
| **TOTALS** | **142** | **80** | **10** | **232 Cases** |

---

## 3. Boundary Value Specifications

### 3.1. Match Engine Budget Gap Boundaries
* **B-01 (15% Max Rent Overlap):** Listing Rent = ₹20,000. Seeker Budget = ₹17,000 (exactly 85% of rent, 15% gap).  
  *Expected:* Factor 1 Score = `0.6` (partial match), Chip: none.
* **B-02 (Beyond 15% Rent Gap):** Listing Rent = ₹20,000. Seeker Budget = ₹16,999 (15.005% gap).  
  *Expected:* Factor 1 Score = `0.0` (mismatch), Detail: "Budget below rent".

### 3.2. Match Engine Move-in Timeline Boundaries
* **T-01 (Immediate / Same Day):** Candidate Move-in = `2026-10-01`, Viewer = `2026-10-01` (Diff = 0 days).  
  *Expected:* Factor 3 Score = `1.0`, Detail: "Move-in timelines align immediately".
* **T-02 (15 Days Boundary):** Candidate Move-in = `2026-10-16`, Viewer = `2026-10-01` (Diff = 15 days).  
  *Expected:* Factor 3 Score = `1.0`, Detail: "Move-in within 15 days of each other".
* **T-03 (16 Days Boundary):** Candidate Move-in = `2026-10-17`, Viewer = `2026-10-01` (Diff = 16 days).  
  *Expected:* Factor 3 Score = `0.6`, Detail: "Move-in dates ~2 weeks apart".
* **T-04 (45 Days Boundary):** Candidate Move-in = `2026-11-15`, Viewer = `2026-10-01` (Diff = 45 days).  
  *Expected:* Factor 3 Score = `0.6`, Detail: "Move-in dates ~6 weeks apart".
* **T-05 (46 Days Boundary):** Candidate Move-in = `2026-11-16`, Viewer = `2026-10-01` (Diff = 46 days).  
  *Expected:* Factor 3 Score = `0.0`, Detail: "Move-in dates > 6 weeks apart".

### 3.3. Gender Veto & Score Cap Boundaries
* **G-01 (Hard Conflict Penalty):** Female host requires female roommate. Male seeker with 100% budget, location, timeline, and lifestyle alignment views listing.  
  *Expected:* Hard conflict triggered (`hasHardConflict = true`). Overall score capped at strictly `30%` maximum (`matchEngine.ts:618`).
* **G-02 (Mutual Gender Open):** Viewer gender preference = `'Any'`. Candidate gender preference = `'Any'`.  
  *Expected:* Factor 4 Score = `1.0`, Detail: "Gender preferences align".

### 3.4. Factor Sufficiency Boundaries
* **S-01 (< 3 Known Factors):** Candidate has no budget, no localities, no quiz answers.  
  *Expected:* `score: null`, level: `'unknown'`, Message: "Not enough info" (`matchEngine.ts:602`).
* **S-02 (3 Known Factors Matching):** Budget match (1.0), Location match (1.0), Gender match (1.0). Timeline and Lifestyle unknown.  
  *Expected:* Weighted score = 100%, but capped at `95%` because `< 4` factors are known (`matchEngine.ts:623`).
* **S-03 ($\ge 4$ Known Factors Matching):** All 5 factors match with 1.0.  
  *Expected:* Weighted score = `100%`.

---

## 4. Hand-Listed Critical E2E Journeys

* **CRIT-01: End-to-End Room Acquisition**  
  *Flow:* Anonymous user visits landing page $\rightarrow$ signs up via Google Auth emulator $\rightarrow$ selects "Need a room" $\rightarrow$ fills Koramangala, ₹15,000 budget, veg, non-smoker $\rightarrow$ views Koramangala 2BHK room $\rightarrow$ completes screening questions $\rightarrow$ submits application $\rightarrow$ host receives real-time notification $\rightarrow$ host reviews applicant in "New" tab $\rightarrow$ host clicks "Shortlist" $\rightarrow$ host clicks "Select" $\rightarrow$ applicant receives acceptance notification $\rightarrow$ applicant and host exchange chat messages in real time.
* **CRIT-02: Multi-Context Host Posting & Discovery Invalidation**  
  *Flow:* Host in Context A posts a 3BHK room in Indiranagar $\rightarrow$ uploads 3 base64 photos $\rightarrow$ publishes room $\rightarrow$ Seeker in Context B is currently browsing Explore Indiranagar $\rightarrow$ discovery signal fires $\rightarrow$ listing appears dynamically in Context B's view without full page reload.
* **CRIT-03: Concurrency Race (Last Bed Collision)**  
  *Flow:* A listing has 1 available bed. Seeker 1 and Seeker 2 submit applications at the exact same second $\rightarrow$ first transaction locks `applicationLocks/{listingId}___{uid1}` $\rightarrow$ host selects Seeker 1 and marks listing filled $\rightarrow$ Seeker 2 receives notification that room is no longer available; cannot apply.
* **CRIT-04: Host Mid-Action Deletion Resilience**  
  *Flow:* Seeker opens room detail drawer and begins typing a 500-word screening answer $\rightarrow$ Host concurrently pauses or deletes the listing $\rightarrow$ Seeker clicks "Submit Application" $\rightarrow$ application rejects gracefully with "Listing no longer active"; no orphaned application document is created.
* **CRIT-05: Decision Undo Within Toast Window**  
  *Flow:* Host accidentally clicks "Decline" on an applicant $\rightarrow$ "Applicant declined" toast appears with "Undo" button $\rightarrow$ host clicks "Undo" within 3.5 seconds $\rightarrow$ application status atomically restores to previous stage in Firestore.
* **CRIT-06: User Block Purge Across Feeds**  
  *Flow:* Seeker A and Seeker B have an active chat $\rightarrow$ Seeker A clicks "Block user" $\rightarrow$ chat immediately locks $\rightarrow$ Seeker B refreshes Explore Roommates feed $\rightarrow$ Seeker A is completely absent from all query results.
* **CRIT-07: Offline Mid-Action Recovery**  
  *Flow:* Seeker clicks "Apply" while network is disabled $\rightarrow$ UI shows clear offline status banner $\rightarrow$ network restores $\rightarrow$ submission completes without data corruption.
* **CRIT-08: Deep Pagination Search Consistency**  
  *Flow:* Search for locality "Whitefield" where Whitefield listings reside beyond page 1 of general results $\rightarrow$ search query loads and displays Whitefield items accurately.
* **CRIT-09: Quota Limit Exhaustion**  
  *Flow:* Seeker hits connection limit $\rightarrow$ attempt to start new connection triggers upgrade plan modal; blocks Firestore write.
* **CRIT-10: KYC Government ID Upload**  
  *Flow:* Host uploads identity document $\rightarrow$ status changes to "Submitted" $\rightarrow$ UI honestly displays review pending banner.
