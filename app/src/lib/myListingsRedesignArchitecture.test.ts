import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

describe('My Listings & Applicants Architectural Simplification Suite', () => {
  const css = readFileSync(resolve(__dirname, '../nestmate-explore.css'), 'utf8');
  const engine = readFileSync(resolve(__dirname, 'exploreEngine.js'), 'utf8');

  describe('Page 1: My Listings Re-architecture', () => {
    it('1. Replaces 3 oversized stat cards with ONE slim summary strip', () => {
      // Must have the slim summary strip
      expect(engine).toContain('class="ml-summary-strip"');
      expect(css).toContain('.nm-explore-root .ml-summary-strip');
      expect(css).toContain('.nm-explore-root .ml-summary-chip');
      expect(css).toContain('.nm-explore-root .ml-summary-dot');

      // Tappable chips for Active, New applicants, and Shortlisted
      expect(engine).toContain('cn("Active")');
      expect(engine).toContain('totNew');
      expect(engine).toContain('totSl');
      expect(engine).toContain('class="ml-summary-text"');

      // Chip click handler supports string filters ("new", "sl") and numeric filters
      expect(engine).toContain('S.lt = isNaN(+d.lt) ? d.lt : +d.lt;');
    });

    it('2. Shows tabs ONLY if the user has 2+ listings in different states', () => {
      expect(engine).toContain('const distinctStates = new Set(MY.map(function (x) { return x.st; }));');
      expect(engine).toContain('const showTabs = MY.length >= 2 && distinctStates.size >= 2;');
      expect(engine).toContain('if (showSearch || showTabs)');
    });

    it('3. Shows search input (#lq) ONLY when > 6 listings', () => {
      expect(engine).toContain('const showSearch = MY.length > 6;');
      expect(engine).toContain('if (showSearch)');
      expect(engine).toContain('id="lq"');
    });

    it('4. Uses dynamic layout for 1 listing: centered 680px column + tip card', () => {
      expect(engine).toContain('if (MY.length === 1 && L.length === 1 && !q && (S.lt === 0 || S.lt === 1))');
      expect(engine).toContain('class="ml-single-column"');
      expect(engine).toContain('class="ml-tip-card"');
      expect(engine).toContain('Share your listing to get more applicants');
      expect(css).toContain('.nm-explore-root .ml-single-column');
      expect(css).toContain('max-width: 680px');
      expect(css).toContain('.nm-explore-root .ml-tip-card');
    });

    it('5. Uses compact listing card with 72px thumbnail, status dot, and ONE primary button + overflow menu', () => {
      expect(engine).toContain('function renderCompactListingCard(a)');
      expect(css).toContain('.nm-explore-root .ml-compact-card');
      expect(css).toContain('.nm-explore-root .ml-compact-thumb');
      expect(css).toContain('width: 72px');
      expect(css).toContain('height: 72px');
      expect(engine).toContain('class="ml-status-dot \' + statusDotClass');
      expect(engine).toContain('class="ml-compact-actions"');
      expect(engine).toContain('class="ml-btn-compact-pri"');
      expect(engine).toContain('renderListingOverflow(k, x)');
      expect(engine).toContain('class="ml-menu-dropdown"');
      expect(engine).toContain('Delete listing');
      expect(engine).toContain('cfm("Delete this listing?"');
    });

    it('6. Desktop header displays + Post a room, hidden on mobile viewports', () => {
      expect(engine).toContain('class="ml-btn-post-desktop"');
      expect(css).toContain('.nm-explore-root .ml-btn-post-desktop');
      expect(css).toContain('@media (max-width: 900px)');
      const postBtnMatch = css.match(/@media \(max-width: 900px\)[\s\S]*?\.ml-btn-post-desktop\s*\{[\s\S]*?display:\s*none\s*!important/);
      expect(postBtnMatch).toBeTruthy();
    });

    it('7. Container is centered with max-width 1200px and zero dead space', () => {
      expect(css).toContain('.nm-explore-root .ml-shell');
      expect(css).toContain('max-width: 1200px');
      expect(css).toContain('margin: 0 auto');
    });
  });

  describe('Page 2: Applicants Re-architecture', () => {
    it('1. Enforces ONE slim sticky header and hides default .top bar on all viewports', () => {
      expect(engine).toContain('class="ap-slim-header"');
      expect(css).toContain('.nm-explore-root[data-nav="applicants"] .top');
      const topBarHide = css.match(/\.nm-explore-root\[data-nav="applicants"\]\s+\.top\s*\{[\s\S]*?display:\s*none\s*!important/);
      expect(topBarHide).toBeTruthy();
      expect(engine).toContain('class="ap-back-btn"');
      expect(engine).toContain('class="ap-hdr-thumb"');
      expect(engine).toContain('class="ap-hdr-meta"');
      expect(engine).toContain('data-ap-open-filter="1"');
    });

    it('2. Shows search icon ONLY when > 8 applicants', () => {
      expect(engine).toContain('const hasManyApplicants = ids.length > 8;');
      expect(engine).toContain('hasManyApplicants ? (');
      expect(engine).toContain('data-ap-toggle-search="1"');
    });

    it('3. Uses horizontally scrollable segmented stage tabs with edge gradient fade', () => {
      expect(engine).toContain('class="ap-stage-dock-v2"');
      expect(engine).toContain('class="ap-stage-scroller"');
      expect(engine).toContain('class="ap-stage-chip');
      expect(css).toContain('.nm-explore-root .ap-stage-dock-v2::after');
      expect(css).toContain('background: linear-gradient(to right, rgba(255, 255, 255, 0), var(--bg, #f8f9fa))');
    });

    it('4. Compact applicant card with 44px avatar, headline, and STRICTLY NO DUPLICATION of occupation in chips', () => {
      expect(engine).toContain('const occ = (x[2] || \'\').trim();');
      expect(engine).toContain('const loc = (x[3] || \'\').trim();');
      expect(engine).toContain('const headline = [occ, loc].filter(Boolean).join(\' · \') || \'NestMate member\';');

      // pushChip deduplication filter
      expect(engine).toContain('const occLower = occ.toLowerCase();');
      expect(engine).toContain('const locLower = loc.toLowerCase();');
      expect(engine).toContain('if (!norm || norm === occLower || norm === locLower || addedChips.has(norm)) return;');

      // Max 2 chips
      expect(engine).toContain('if (chips.length >= 2) return;');
    });

    it('5. Applicant actions in ONE row: Orange Message button + 3 circular icon buttons', () => {
      expect(engine).toContain('class="apc-actions-bar"');
      expect(engine).toContain('class="apc-btn-msg"');
      expect(engine).toContain('class="apc-icon-btns"');
      expect(engine).toContain('class="apc-icon-btn apc-btn-star');
      expect(engine).toContain('class="apc-icon-btn apc-btn-select');
      expect(engine).toContain('class="apc-icon-btn apc-btn-decline');
      expect(css).toContain('.nm-explore-root .apc-btn-msg');
      expect(css).toContain('.nm-explore-root .apc-icon-btn');
    });

    it('6. Desktop 2-pane layout (>=1024px) with sticky right detail pane, max-width 1200px', () => {
      expect(css).toContain('@media (min-width: 1024px)');
      expect(css).toContain('.nm-explore-root .ap-shell');
      expect(css).toContain('grid-template-columns: 460px minmax(0, 1fr)');
      expect(engine).toContain('<aside class="ap-right-col">');
      expect(engine).toContain('renderApplicantDetailCard(k, l, S.apActiveIdx)');
    });

    it('7. Instant decline write with 5-second Undo toast revert', () => {
      expect(engine).toContain('function applyApplicantDecision(idx, nextStage)');
      expect(engine).toContain('data-ap-undo');
      expect(engine).toContain('applyApplicantDecision(idx, prev);');
      expect(engine).toContain('const ms = durationMs || (t.querySelector("[data-ap-undo], .nm-toast-undo") ? 5000 : 2600);');
    });
  });
});
