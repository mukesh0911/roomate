import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Phase 3 Production UX Suite', () => {
  const enginePath = path.resolve(__dirname, 'exploreEngine.js');
  const cssPath = path.resolve(__dirname, '../nestmate-explore.css');
  const pagePath = path.resolve(__dirname, '../pages/ExplorePage.tsx');

  const engine = fs.readFileSync(enginePath, 'utf8');
  const css = fs.readFileSync(cssPath, 'utf8');
  const page = fs.readFileSync(pagePath, 'utf8');

  it('1. verifies toast supports HTML and Undo actions with 5-second duration', () => {
    expect(engine).toContain('function toast(m, onAction, actionText, durationMs)');
    expect(engine).toContain('const ms = durationMs || (t.querySelector("[data-ap-undo], .nm-toast-undo") ? 5000 : 2600);');
    expect(engine).toContain('t.innerHTML = sanitizeRenderedHtml(m);');
    expect(css).toContain('.nm-toast-undo');
  });

  it('2. verifies one-time dismissible match % explanation banner with local storage key', () => {
    expect(engine).toContain('nm_match_hint_dismissed');
    expect(engine).toContain('id="nm-match-hint"');
    expect(engine).toContain('data-dismiss-match-hint="1"');
    expect(engine).toContain("localStorage.setItem('nm_match_hint_dismissed', '1')");
    expect(css).toContain('.nm-match-hint-banner');
    expect(css).toContain('.nm-match-hint-content');
  });

  it('3. verifies offline and online connectivity listeners and floating indicator', () => {
    expect(engine).toContain('function handleOffline()');
    expect(engine).toContain('function handleOnline()');
    expect(engine).toContain('nm-offline-pill');
    expect(engine).toContain('addWinListener("offline", handleOffline)');
    expect(engine).toContain('addWinListener("online", handleOnline)');
    expect(css).toContain('.nm-offline-pill');
  });

  it('4. verifies destructive actions require confirm dialogs while harmless actions do not', () => {
    // Decline applicant (destructive):
    expect(engine).toContain('data-apdc-ask');
    expect(engine).toContain('renderDeclineConfirmModal()');
    expect(engine).toContain('S.apDeclineIdx');

    // Delete listing (destructive):
    expect(engine).toContain('cfm("Delete this listing?", "This removes the saved listing record.", "Delete listing", 1');

    // Mark as filled (destructive when closing active listing):
    expect(engine).toContain('cfm("Mark listing as filled?", "This listing will be marked as Filled and closed to new applicants.", "Mark as filled", 0');

    // Logout (destructive):
    expect(engine).toContain('cfm("Sign out?", "You can sign back in any time.", "Sign out", 0');

    // Harmless actions: Pause/Resume has NO confirm dialog
    const pauseBlockMatch = engine.match(/else if \(d\.la == "pz"\) \{([\s\S]*?)\}/);
    expect(pauseBlockMatch).toBeTruthy();
    expect(pauseBlockMatch![1]).not.toContain('cfm(');

    // Harmless actions: Shortlist and Select have NO confirm dialog
    const apstBlockMatch = engine.match(/else if \(d\.apst !== undefined\) \{([\s\S]*?)\}/);
    expect(apstBlockMatch).toBeTruthy();
    expect(apstBlockMatch![1]).not.toContain('cfm(');

    const selectBlockMatch = engine.match(/else if \(d\.appSelect !== undefined\) \{([\s\S]*?)\}/);
    expect(selectBlockMatch).toBeTruthy();
    expect(selectBlockMatch![1]).not.toContain('cfm(');
  });

  it('5. verifies optimistic applicant decision with 5-second Undo capability', () => {
    expect(engine).toContain('function applyApplicantDecision(idx, nextStage)');
    expect(engine).toContain('data-ap-undo');
    expect(engine).toContain('const undoEl = e.target.closest("[data-ap-undo]");');
    expect(engine).toContain('applyApplicantDecision(idx, prev);');
  });

  it('6. verifies applicants desktop 2-column layout and mobile bottom sheets in apl()', () => {
    expect(engine).toContain('<aside class="ap-right-col">');
    expect(engine).toContain('renderApplicantDetailCard(k, l, S.apActiveIdx)');
    expect(engine).toContain('renderFilterBottomSheet(f, l)');
    expect(engine).toContain('renderMobileProfileSheet(k, l, S.apActiveIdx)');
    expect(engine).toContain('renderDeclineConfirmModal()');
  });

  it('7. verifies notification dot clears immediately on open and is controlled by unread count', () => {
    expect(page).toContain('<span className="dot" style={{ display: \'none\' }}></span>');
    expect(engine).toContain('document.querySelectorAll(".dot").forEach(function (e) { e.style.display = "none"; });');
    expect(engine).toContain('document.querySelectorAll(".dot").forEach(function (e) { e.style.display = n ? "block" : "none"; });');
  });

  it('8. verifies icon-only buttons include both aria-label and title for accessibility tooltips', () => {
    // View toggles
    expect(page).toContain('data-v="grid" aria-label="Grid view" title="Grid view"');
    expect(page).toContain('data-v="list" aria-label="List view" title="List view"');

    // Notification bell
    expect(page).toContain('data-pop="b" aria-label="Notifications" title="Notifications"');

    // Search button
    expect(page).toContain('id="sqc" data-sqc="1" style={{ display: \'none\', width: \'32px\', height: \'32px\' }} aria-label="Clear search" title="Clear search"');

    // Modal close buttons
    expect(page).toContain('data-close-breakdown="1" aria-label="Close dialog" title="Close dialog"');
    expect(page).toContain('data-close-tour-scheduler="1" aria-label="Close dialog" title="Close dialog"');
    expect(page).toContain('data-close-agreement="1" aria-label="Close dialog" title="Close dialog"');

    // Save buttons
    expect(engine).toContain('aria-label="Save" title="Save"');
  });

  it('9. verifies Post a Room disabled button explains why when required fields are missing', () => {
    expect(engine).toContain('disabled title="Please complete:');
    expect(engine).toContain('aria-label="Publish listing disabled until remaining fields are filled"');
  });

  it('10. verifies immediate decline backend write without deferred loss, and instant undo revert', () => {
    // Immediate write on decision
    expect(engine).toContain('const backendNext = nextStage === "Declined" ? "rejected" : nextStage === "Selected" ? "selected" : nextStage === "Shortlisted" ? "shortlisted" : "new";');
    expect(engine).toContain('updateApplicationStatusBackend(appId, backendNext)');
    // No deferred timeout write
    const applyBlock = engine.match(/function applyApplicantDecision\(idx, nextStage\) \{([\s\S]*?)\}/);
    expect(applyBlock).toBeTruthy();
    expect(applyBlock![1]).not.toContain('setTimeout(');
    // Instant undo write
    expect(engine).toContain('const undoEl = e.target.closest("[data-ap-undo]");');
    expect(engine).toContain('applyApplicantDecision(idx, prev);');
  });

  it('11. verifies touch devices support long-press tooltips for icon-only buttons', () => {
    expect(engine).toContain('function showTouchTooltip(target, label)');
    expect(engine).toContain('function removeTouchTooltip()');
    expect(engine).toContain('addDocListener("touchstart"');
    expect(engine).toContain('nm-touch-tooltip');
    expect(css).toContain('.nm-touch-tooltip');
  });

  it('12. verifies My Listings redesign contains slim header, compact 3-metric stats, dynamic layouts, and overflow menu', () => {
    expect(engine).toContain('class="lw ml-shell"');
    expect(engine).toContain('class="ml-stats-strip"');
    expect(engine).toContain('class="ml-summary-strip"');
    expect(engine).toContain('Active listings');
    expect(engine).toContain('New applicants');
    expect(engine).toContain('Shortlisted');
    expect(engine).toContain('ml-compact-card');
    expect(engine).toContain('class="ml-cards-grid"');
    expect(engine).toContain('renderListingOverflow(k, x)');
    expect(engine).toContain('class="ml-menu-dropdown"');
  });

  it('13. verifies Edit preferences toolbar button is available for all authenticated users on Roommates tab or when calibrated', () => {
    expect(engine).toContain('const isRoommatesTab = N === "explore" && S.cat === 2;');
    expect(engine).toContain('const showEditBtn = Boolean(authUser) && (isRoommatesTab || (N === "explore" && isCalibrated));');
  });
});
