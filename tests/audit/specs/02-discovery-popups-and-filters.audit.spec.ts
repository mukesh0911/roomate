import { test, expect } from '@playwright/test';
import { HumanEyeAuditor } from '../helpers/humanEyeAuditor';
import { openGuestSession, openPersonaSession, AP, viewportFromTestInfo } from '../helpers/personaContexts';

test.describe('02 · All Listings compatibility prompts, popups, filters, Roommates & Waitlist', () => {
  test('audits guest & uncalibrated compatibility banners, dismiss persistence, High-Match redirect & Filters drawer', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);

    // 1. Guest on All Listings
    const guest = await openGuestSession(browser, baseURL!, auditor, vp);
    try {
      const { page } = guest;
      await page.goto('/explore', { waitUntil: 'domcontentloaded' });
      const guestBanner = page.locator('.nm-complete-prefs-banner');
      await expect(guestBanner).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1000);
      await auditor.auditScrollPositions(page, '02-discovery', 'guest-all-listings');

      // Dismiss guest banner -> persists in sessionStorage
      await page.locator('[data-dismiss-guest-prefs="1"]').click();
      await expect(guestBanner).toHaveCount(0);
      expect(await page.evaluate(() => sessionStorage.getItem('nm_guest_prefs_hide'))).toBe('1');

      // Match hint guide banner -> dismiss persists in localStorage
      const hint = page.locator('#nm-match-hint');
      if (await hint.isVisible().catch(() => false)) {
        await page.locator('[data-dismiss-match-hint="1"]').click();
        await expect(hint).toHaveCount(0);
        expect(await page.evaluate(() => localStorage.getItem('nm_match_hint_dismissed'))).toBe('1');
      }

      // Filters drawer + High-Match pill opens AuthModal for guest
      await page.locator('#fb').click();
      await expect(page.locator('#ov.o')).toBeVisible();
      await auditor.auditOpenModal(page, '02-discovery', 'filters-drawer-guest');
      await page.locator('#hm').click();
      await expect(page.getByRole('dialog', { name: /Unlock 70%\+ Best Matches/i })).toBeVisible();
      await auditor.auditOpenModal(page, '02-discovery', 'himatch-auth-modal');
    } finally {
      await guest.close();
    }

    // 2. Fresh uncalibrated seeker on All Listings
    const fresh = await openPersonaSession(browser, AP.FRESH_SEEKER, baseURL!, auditor, vp);
    try {
      const { page } = fresh;
      await page.goto('/explore', { waitUntil: 'domcontentloaded' });
      const banner = page.locator('.nm-complete-prefs-banner');
      await expect(banner).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1000);
      await auditor.auditScrollPositions(page, '02-discovery', 'fresh-all-listings');

      // Open Filters -> High-Match redirects uncalibrated seeker to /profile?section=prefs&returnTo=%2Fexplore%3FhiMatch%3D1
      await page.locator('#fb').click();
      await expect(page.locator('#ov.o')).toBeVisible();
      await page.locator('#hm').click();
      await page.waitForURL(url => url.pathname === '/profile' && url.searchParams.get('section') === 'prefs', { timeout: 15_000 });
      await page.waitForTimeout(800);
      await auditor.auditScrollPositions(page, '02-discovery', 'fresh-prefs-redirect');

      // Back to All Listings -> dismiss snoozes 24h in localStorage
      await page.goto('/explore', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.nm-complete-prefs-banner')).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-snooze-prefs="24"]').click();
      await expect(page.locator('.nm-complete-prefs-banner')).toHaveCount(0);
      const snoozeVal = await page.evaluate(uid => localStorage.getItem('nm_prefs_snooze_' + uid), AP.FRESH_SEEKER.uid);
      if (!snoozeVal) {
        auditor.recordAssertionIssue('prefs-snooze', page.url(), 'Expected nm_prefs_snooze_<uid> to be stored after dismissing compatibility banner', 'high');
      }
      // Clear snooze so subsequent specs/viewports start clean
      await page.evaluate(uid => localStorage.removeItem('nm_prefs_snooze_' + uid), AP.FRESH_SEEKER.uid);
    } finally {
      await fresh.close();
      auditor.finalize();
    }
  });

  test('audits calibrated seeker breakdown modal, sparse reminder popup, Roommates sheet & Waitlist empty state', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);

    // Sparse seeker: habit refinement banner + floating .pr-popup reminder
    const sparse = await openPersonaSession(browser, AP.SEEKER_SPARSE, baseURL!, auditor, vp);
    try {
      const { page } = sparse;
      await page.goto('/explore', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);
      await auditor.auditScrollPositions(page, '02-discovery', 'sparse-explore-reminders');

      const prPopup = page.locator('.pr-popup');
      if (await prPopup.isVisible().catch(() => false)) {
        await page.locator('[data-dismiss-rem="1"]').first().click();
        await expect(prPopup).toHaveCount(0);
        await page.evaluate(uid => localStorage.removeItem('nm_pr_rem_hide_' + uid), AP.SEEKER_SPARSE.uid);
      }
    } finally {
      await sparse.close();
    }

    // Calibrated Seeker A: Breakdown modal, Roommates tab + Team-Up sheet, Chennai empty waitlist
    const seeker = await openPersonaSession(browser, AP.SEEKER_A, baseURL!, auditor, vp);
    try {
      const { page } = seeker;
      await page.goto('/explore?tab=rooms', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);
      await auditor.auditScrollPositions(page, '02-discovery', 'seeker-a-rooms');

      // Open compatibility breakdown modal ("Why this %?") if visible on card
      const whyBtn = page.locator('[data-why-match]').first();
      if (await whyBtn.isVisible().catch(() => false)) {
        await whyBtn.click();
        await expect(page.locator('#nm-breakdown-ov.o')).toBeVisible();
        await auditor.auditOpenModal(page, '02-discovery', 'match-breakdown');
        await page.locator('[data-close-breakdown="1"]').first().click();
        await expect(page.locator('#nm-breakdown-ov.o')).toHaveCount(0);
      }

      // Roommates tab + Team-Up profile sheet
      await page.goto('/explore?tab=roommates', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);
      await auditor.auditScrollPositions(page, '02-discovery', 'seeker-a-roommates');
      const teamUpBtn = page.locator('#btn-teamup-sheet');
      if (await teamUpBtn.isVisible().catch(() => false)) {
        await teamUpBtn.click();
        await expect(page.locator('#nm-teamup-ov.o')).toBeVisible();
        await auditor.auditOpenModal(page, '02-discovery', 'teamup-profile-sheet');
        await page.locator('#nm-teamup-x').click();
      }

      // Empty state waitlist (search nonexistent locality)
      await page.goto('/explore?tab=rooms', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#q')).toBeVisible({ timeout: 20_000 });
      await page.locator('#q').fill('ZzzNoSuchLocality999');
      await page.waitForTimeout(1000);
      await auditor.auditScrollPositions(page, '02-discovery', 'empty-state-waitlist', { fullPage: false });

      // PG & Coliving tab
      await page.goto('/explore?tab=pg', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);
      await auditor.auditScrollPositions(page, '02-discovery', 'seeker-a-pg');
    } finally {
      await seeker.close();
      auditor.finalize();
    }
  });
});
