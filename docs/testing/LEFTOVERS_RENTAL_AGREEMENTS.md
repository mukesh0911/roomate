# NestMate Decommissioned Feature Inventory: Rental Agreements & OTP

> **Scope Authority:** Final Scope Decision ("Rental agreements and OTP are REMOVED from the product. Do not test them. Verify no dead UI, route, rule or function still references them. List leftovers; do not delete unless approved.").

---

## 1. Executive Summary
Rental agreements and OTP generation/signing features have been decommissioned from the end-user product scope. While the primary UI buttons are suppressed via CSS (`display: none !important`), several dormant DOM elements, styles, event listeners, backend deletion routines, and Firestore security rules remain in the codebase.

Per your instructions, **no files have been deleted or mutated**. This document inventories every location where references exist so they can be purged in a future cleanup commit upon your approval.

---

## 2. Leftovers Inventory by Subsystem

### A. Frontend Styles (`app/src/nestmate-explore.css`)
* **Line 493:** `.nm-explore-root .otp { text-align: center; letter-spacing: .5em; font-size: 22px; }` — Dormant OTP input styling.
* **Line 618:** `.nm-explore-root .icon-tool-btn[data-open-agreement] { display: none !important; }` — Emergency CSS override hiding the agreement generator button.
* **Lines 2066–2100:** Full CSS classes for the modal and badges:
  * `.nm-explore-root .agreement-btn`
  * `.nm-explore-root .nm-agreement-modal-card`
  * `.nm-explore-root .nm-agreement-badge`
  * `.nm-explore-root .nm-agreement-tabs`

### B. React Components (`app/src/pages/ExplorePage.tsx`)
* **Lines 321–382:** Entire dormant modal container `#nm-agreement-modal-ov`:
  ```tsx
  {/* Zero-Brokerage Digital Co-Living Agreement Generator */}
  <div className="ov" id="nm-agreement-modal-ov" role="dialog" aria-modal="true" aria-label="Digital Co-Living Agreement Generator">
    <div className="nm-breakdown-card nm-agreement-modal-card">
      <div className="nm-agreement-badge">
      <h3 style={{ margin: '4px 0 2px', fontSize: '19px', fontWeight: 700 }}>Co-Living &amp; Flatmate Agreement</h3>
      ...
  ```
  *Contains terms tabs, download button, and close handler `data-close-agreement="1"`.*

### C. Imperative UI Engine (`app/src/lib/exploreEngine.js`)
* **Lines 2830–2865:** Function `renderAgreementDocument()`:
  * Generates raw HTML for `<h2>RESIDENTIAL CO-LIVING &amp; SHARED ACCOMMODATION AGREEMENT</h2>`.
  * Injects legal boilerplate referencing Model Tenancy principles and Indian Contract Act, 1872.
* **Line 2872:** Modal registration list includes `"nm-agreement-modal-ov"`.
* **Lines 3018, 3022, 3054, 3056:** Click event listeners listening for `[data-open-agreement]` and `[data-close-agreement]`.
* **Line 5227:** Renders `<button class="icon-tool-btn agreement-btn" data-open-agreement="1" title="Generate Flatmate Agreement">`.
* **Line 8619:** Safe tip text: `"Visit before you pay and read the agreement."`
* **Line 8872:** Context menu action: `menuRows.push('<button class="opt2" data-open-agreement="1">📄 Generate Flatmate Agreement</button>')`.

### D. Cloud Functions & Backend Jobs (`app/functions/accountDeletion.js`)
* **Lines 17–18:** GDPR deletion pipeline cleans up orphaned agreement documents:
  ```javascript
  ['agreementOTPs', 'userId'], ['agreementOTPs', 'landlordId'], ['agreementOTPs', 'tenantId'],
  ['agreements', 'landlordId'], ['agreements', 'tenantId'],
  ```

### E. Firestore Security Rules (`app/firestore.rules`)
* **Line 795:** Notification type validator allows `'agreement'` enum:
  ```javascript
  && request.resource.data.type in ['match', 'message', 'connect', 'application', 'room', 'agreement', 'verification', 'system']
  ```
* **Lines 933–938:** Security rule block for `/agreementOTPs/{agreementId}`:
  ```javascript
  match /agreementOTPs/{agreementId} {
    allow read, write: if false; // Locked pending backend signing service
  }
  ```
* **Lines 939–970:** Security rule block for `/agreements/{agreementId}`:
  * Enforces read access for `landlordId` and `tenantId`.
  * Restricts state transitions from `draft` to `pending_otp`, `executed`, and `cancelled`.

### F. Static Options & Tests
* **`app/src/lib/screeningQuestions.ts:109`:** Default screening question prompt:
  * `"When are you ready to sign the agreement and occupy the room?"`
* **`app/src/lib/displayTruth.test.ts:154-155`:** Existing assertion guaranteeing the app does not market agreements:
  * `expect(html.toLowerCase()).not.toContain('digital agreements');`

---

## 3. Recommended Action Plan
When approved:
1. Strip the HTML modal from `ExplorePage.tsx` and the `renderAgreementDocument` function from `exploreEngine.js`.
2. Delete dormant CSS selectors in `nestmate-explore.css`.
3. In `firestore.rules`, remove `agreements` and `agreementOTPs` matches and omit `'agreement'` from notification type checks.
