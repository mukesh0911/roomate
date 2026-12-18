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

  it('7. verifies notification dot is hidden initially and controlled strictly by unread count', () => {
    expect(page).toContain('<span className="dot" style={{ display: \'none\' }}></span>');
    expect(engine).toContain('document.querySelectorAll(".dot").forEach(function (e) { e.style.display = n ? "block" : "none"; });');
    expect(engine).not.toContain('document.querySelectorAll(".dot").forEach(function (e) { e.style.display = "none"; });');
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
    expect(engine).toContain('const label = saved ? "Remove from Saved" : isProfile ? "Save profile" : "Save listing"');
    expect(engine).toContain('aria-label="\' + label');
    expect(engine).toContain('title="\' + label');
  });

  it('9. verifies Post a Room disabled button explains why when required fields are missing', () => {
    expect(engine).toContain('disabled title="Please complete:');
    expect(engine).toContain('aria-label="Publish listing disabled until remaining fields are filled"');
  });

  it('10. verifies immediate decline backend write without deferred loss, and instant undo revert', () => {
    // Immediate write on decision (never reverts reviewed applicants back to "new")
    expect(engine).toContain('const backendNext = nextStage === "Declined" ? "rejected" : nextStage === "Selected" ? "selected" : "shortlisted";');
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

  it('14. verifies loadRoommatesPage guards people discovery behind authenticated onboardingComplete', () => {
    expect(engine).toContain('if (!authUser || !currentProfile || currentProfile.onboardingComplete !== true)');
  });

  it('15. verifies My Listings requires contentApprovedVersion before offering self-publish for V2 pending listings', () => {
    expect(engine).toContain('x.f.publicationVersion !== 2 || Boolean(x.f.contentApprovedVersion)');
  });

  it('16. verifies canonical scoring and guided preference banners/pills in exploreEngine', () => {
    expect(engine).not.toContain('computeMatch(');
    expect(engine).toContain('Get match %');
    expect(engine).toContain('data-snooze-prefs="24"');
    expect(engine).toContain('data-dismiss-guest-prefs="1"');
    expect(engine).toContain('id="pr-bio"');
  });

  it('17. verifies differentiated intent flows, Team-Up setup, Inbox withdraw, and Roommate tab reload flags', () => {
    expect(engine).toContain('data-go-teamup="1"');
    expect(engine).toContain('Quick Team-Up Setup (~30 sec)');
    expect(engine).toContain('Step 1 of 2');
    expect(engine).toContain('withdrawConnectionRequestBackend(connId)');
    expect(engine).toContain('if (city !== roommatesCity) isInitial = true;');
    expect(engine).toContain('if (d.la === "profile")');
  });

  it('18. verifies duplicate content headings are removed when top bar #mtt already displays the page title', () => {
    expect(engine).toContain('$("h1").style.display = "none";');
    expect(engine).not.toContain('<h1 class="ml-title" style="margin:0">My listings</h1>');
    expect(engine).not.toContain('<h1>Notifications</h1>');
    expect(engine).not.toContain('<h1>Compare</h1>');
  });

  it('19. verifies Roommates role sub-filters, honest data-conn CTA, and Step 4 live-in residence chooser', () => {
    expect(engine).toContain('data-rm-role="\' + item[0] + \'"');
    expect(engine).toContain("['team_up', 'Looking to Team Up']");
    expect(engine).toContain("['hosts', 'Hosts with a Room']");
    expect(engine).toContain('data-conn="\' + i + \'"');
    expect(engine).toContain('data-set-livein="1"');
    expect(engine).toContain('Yes, I live here (Resident Host)');
  });

  it('20. verifies My Listings exposes direct Edit button, opens overflow dropdown downward, and shows Residence in Review', () => {
    expect(engine).toContain('class="ml-btn-compact-edit" data-la="edit"');
    expect(engine).toContain('["Residence", esc(p.isLiveInRoom === true ? "Resident Host (you live here)" : "Non-resident Landlord / Owner"), 3]');
    expect(css).toContain('.nm-explore-root .ml-btn-compact-edit');
    expect(css).toContain('top: calc(100% + 8px);');
  });

  it('21. preserves original horizontal sliding mobile tabs and profile card while refining promo/card spacing', () => {
    expect(engine).toContain('class="nm-roommate-promo-bar is-live"');
    expect(engine).toContain('class="nm-roommate-promo-acts"');
    expect(engine).toContain('class="lm-wrap nm-lm-status"');
    expect(css).toContain('.nm-explore-root .subt');
    expect(css).toContain('overflow-x: auto');
    expect(css).not.toContain('.nm-explore-root .subt.nm-rm-role-tabs');
    expect(css).not.toContain('.nm-explore-root .card.rm:not(.apc)');
  });

  it('22. compacts Your Team-Up profile is live bar cleanly on <=640px mobile viewports', () => {
    expect(css).toContain('.nm-explore-root .nm-roommate-promo-bar.is-live .nm-roommate-promo-text span');
    expect(css).toContain('.nm-explore-root .nm-roommate-promo-acts');
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
  });

  it('23. configures mobile Roommates toolbar with role dropdown, Filters Sort by, and Team-Up sheet', () => {
    expect(page).toContain('id="sec-sort"');
    expect(page).toContain('id="btn-rm-role-dd"');
    expect(page).toContain('id="btn-teamup-sheet"');
    expect(page).toContain('id="nm-teamup-ov"');
    expect(engine).toContain('expRoot.setAttribute("data-cat", String(S.cat))');
    expect(css).toContain('.nm-explore-root[data-nav="explore"][data-cat="2"] .nm-rm-role-dd-wrap');
    expect(css).toContain('.nm-explore-root[data-nav="explore"][data-cat="2"] .nm-teamup-icon-btn');
  });

  it('24. treats any saved non-empty bio as complete and persists profile reminder dismissal', () => {
    expect(engine).toContain('if (!(ME.bio || "").trim()) missing.push("short bio");');
    expect(engine).toContain('ck("Write a short bio", Boolean((m.bio || "").trim()), "edit")');
    expect(engine).toContain('localStorage.setItem("nm_pr_rem_hide_" + authUser.uid, "1")');
    expect(engine).toContain('id="ed-bio" maxlength="280"');
    expect(engine).toContain('else if (id == "pr-bio")');
    expect(engine).toContain('if (typeof profileObj.bio === "string") ME.bio = profileObj.bio;');
  });

  it('25. fixes Saved index double-counting, renders all Connections with fallback, supports chat document attachments, and optimizes button responsiveness & discovery queries', () => {
    const backend = fs.readFileSync(path.resolve(__dirname, 'nestmateBackend.ts'), 'utf8');
    const storageRules = fs.readFileSync(path.resolve(__dirname, '../../storage.rules'), 'utf8');
    const gatewayClient = fs.readFileSync(path.resolve(__dirname, 'discoveryGateway.ts'), 'utf8');
    expect(engine).toContain('const ids = new Set(bookmarkIds(isProfile).filter(Boolean));');
    expect(engine).toContain('function uniqueConnPeerList(rawList, modeIdx)');
    expect(engine).toContain('function synthesizeConnectionTuple(uid, conn)');
    expect(engine).toContain('return JSON.stringify([placeCategory(), S.city || "", placeFilters()]);');
    expect(engine).toContain('uploadChatAttachmentBackend(c.id, file)');
    expect(engine).toContain('accept="image/*,.pdf,.doc,.docx,.txt"');
    expect(backend).toContain('export async function uploadChatAttachmentBackend');
    expect(backend).toContain('const roomMessagesCache = new Map');
    expect(storageRules).toContain('function isChatAttachmentUpload()');
    expect(storageRules).toContain("pair.get('applicationId', '')");
    expect(backend).not.toContain("gatewayPage('places', null, 1)");
    expect(gatewayClient).toContain("visibilityState !== 'hidden'");
  });

  it('26. unifies V2 and personalLifestyle trait syncing into ME/PR, syncs SV deletions, debounces search, and removes unverified 3x/hardcoded city claims', () => {
    expect(engine).toContain('function unwrapPrefVal(raw)');
    expect(engine).toContain('function resolveProfileLifestyleTraits(profileObj)');
    expect(engine).toContain('ME.diet = resolvedProfileTraits.diet || "";');
    expect(engine).toContain('ME.email = ME.em ? 1 : 0;');
    expect(engine).toContain('ME.phone = ME.phn ? 1 : 0;');
    expect(engine).toContain('function getSavedRoomCount() { return savedIds(false).size; }');
    expect(engine).toContain('function getSavedProfileCount() { return savedIds(true).size; }');
    expect(engine).toContain('let qRenderTimer = null;');
    expect(engine).not.toContain('by 3x');
    expect(engine).not.toContain('3x more');
  });
});
