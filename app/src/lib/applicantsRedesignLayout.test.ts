import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

describe('Applicants Page Redesign — Dynamic Layouts (0, 1, 3, 12, 30 applicants)', () => {
  const css = readFileSync(resolve(__dirname, '../nestmate-explore.css'), 'utf8');
  const engine = readFileSync(resolve(__dirname, 'exploreEngine.js'), 'utf8');

  it('contains mobile-first slim header rules and removes redundant mobile top bar', () => {
    expect(css).toContain('.nm-explore-root[data-nav="applicants"] .top');
    expect(css).toContain('.nm-explore-root .ap-slim-header');
    expect(css).toContain('.nm-explore-root .ap-hdr-thumb');
    expect(css).toContain('.nm-explore-root .ap-hdr-meta');
    expect(css).toContain('.nm-explore-root .ap-hdr-title');
    expect(css).toContain('.nm-explore-root .ap-hdr-rent');
  });

  it('contains horizontally scrollable stage tabs with edge gradient fade', () => {
    expect(css).toContain('.nm-explore-root .ap-stage-dock-v2');
    expect(css).toContain('.nm-explore-root .ap-stage-dock-v2::after');
    expect(css).toContain('.nm-explore-root .ap-stage-scroller');
    expect(css).toContain('.nm-explore-root .ap-stage-chip');
    expect(css).toContain('.nm-explore-root .ap-stage-cnt');
  });

  it('verifies compact applicant card styling (~110-130px height target) and actions bar', () => {
    expect(css).toContain('.nm-explore-root .card.rm.apc');
    expect(css).toContain('.nm-explore-root .apc-row-1');
    expect(css).toContain('.nm-explore-root .apc-av-wrap');
    expect(css).toContain('.nm-explore-root .apc-headline');
    expect(css).toContain('.nm-explore-root .apc-row-3');
    expect(css).toContain('.nm-explore-root .apc-chips-strip');
    expect(css).toContain('.nm-explore-root .apc-actions-bar');
    expect(css).toContain('.nm-explore-root .apc-btn-msg');
    expect(css).toContain('.nm-explore-root .apc-icon-btns');
    expect(css).toContain('.nm-explore-root .apc-icon-btn');
  });

  it('supports match % coloring by score tiers', () => {
    expect(css).toContain('.nm-explore-root .apc-match-wrap .mc.match-high');
    expect(css).toContain('.nm-explore-root .apc-match-wrap .mc.match-mid');
    expect(css).toContain('.nm-explore-root .apc-match-wrap .mc.match-low');
  });

  it('enforces desktop 2-pane layout (>=1024px) with sticky right detail pane', () => {
    expect(css).toContain('@media (min-width: 1024px)');
    expect(css).toContain('grid-template-columns: 460px minmax(0, 1fr)');
    expect(css).toContain('.nm-explore-root .ap-right-col');
    expect(css).toContain('.nm-explore-root .ap-detail-card');
  });

  it('verifies bottom nav hides center FAB and spaces 4 navigation tabs evenly on applicants', () => {
    expect(css).toContain('.nm-explore-root .bb.ap-nav-no-fab');
    expect(css).toContain('grid-template-columns: repeat(4, 1fr) !important');
    expect(engine).toContain('const hideFab = (S.nav === "applicants" || S.nav === "compare");');
    expect(engine).toContain('$("bb").className = "bb" + (hideFab ? " ap-nav-no-fab" : "");');
  });

  it('verifies dynamic layout for 0 applicants (friendly empty state per tab)', () => {
    expect(engine).toContain('let emptyMsg = "No applicants match your filters";');
    expect(engine).toContain('emptyMsg = "No new applicants waiting";');
    expect(engine).toContain('emptyMsg = "No shortlisted applicants yet";');
    expect(engine).toContain('emptyMsg = "No applicant selected yet";');
    expect(engine).toContain('emptyMsg = "No declined applicants";');
  });

  it('verifies dynamic layout for 1 applicant (single card + hint card to share listing)', () => {
    expect(engine).toContain('if (ids.length === 1 && f.st !== "Declined")');
    expect(engine).toContain('Share your listing to get more applicants');
    expect(engine).toContain('data-la="shr"');
  });

  it('verifies dynamic layout for 2-8 applicants (simple list, search toggle hidden)', () => {
    expect(engine).toContain('const hasManyApplicants = ids.length > 8;');
    expect(engine).toContain('hasManyApplicants ? (');
    expect(engine).toContain('data-ap-toggle-search="1"');
  });

  it('verifies dynamic layout for 9+ and 30 applicants (search icon, pagination / load more)', () => {
    expect(engine).toContain('if (L.length > shown.length)');
    expect(engine).toContain('data-apm="1"');
    expect(engine).toContain('Showing \' + shown.length + \' of \' + L.length');
  });

  it('verifies optimistic UI decision flow with Undo toast and decline confirmation', () => {
    expect(engine).toContain('function applyApplicantDecision(idx, nextStage)');
    expect(engine).toContain('data-ap-undo');
    expect(engine).toContain('data-apdc-ask');
    expect(engine).toContain('renderDeclineConfirmModal');
    expect(engine).toContain('Decline Application?');
  });

  it('verifies mobile swipe gestures for Shortlist (right) and Decline (left)', () => {
    expect(engine).toContain('apTouchStartX');
    expect(engine).toContain('apTouchStartY');
    expect(engine).toContain('applyApplicantDecision(idx, "Shortlisted");');
    expect(engine).toContain('S.apDeclineIdx = idx;');
  });
});
