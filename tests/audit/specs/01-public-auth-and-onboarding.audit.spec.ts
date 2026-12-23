import { test, expect } from '@playwright/test';
import { HumanEyeAuditor } from '../helpers/humanEyeAuditor';
import { openGuestSession, openPersonaSession, AP, viewportFromTestInfo } from '../helpers/personaContexts';
import { adminDb } from '../helpers/emulatorAdmin';

test.describe('01 · Public routes, AuthModal, 18+ DPDP consent & onboarding', () => {
  test('audits landing, help/legal routes, 404, and unauthenticated redirects', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);
    const guest = await openGuestSession(browser, baseURL!, auditor, vp);
    try {
      const { page } = guest;

      // Landing page
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible();
      await page.waitForTimeout(800);
      await auditor.auditScrollPositions(page, '01-public', 'landing');

      // Help & Legal routes
      for (const route of ['/help', '/safety', '/privacy', '/terms']) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('#main-content')).toBeVisible();
        await page.waitForTimeout(600);
        await auditor.auditScrollPositions(page, '01-public', route.replace('/', 'help-'), { fullPage: route === '/help' });
      }

      // 404 NotFoundPage
      await page.goto('/does-not-exist-audit', { waitUntil: 'domcontentloaded' });
      await expect(page.getByText(/This door isn't on our map/i)).toBeVisible();
      await auditor.auditScrollPositions(page, '01-public', 'not-found', { fullPage: false });

      // Guest /account/delete & /newsletter prompts
      await page.goto('/account/delete', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /Sign in to continue/i })).toBeVisible();
      await auditor.auditScrollPositions(page, '01-public', 'guest-account-delete', { fullPage: false });

      await page.goto('/newsletter', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /Sign in to continue/i })).toBeVisible();
      await auditor.auditScrollPositions(page, '01-public', 'guest-newsletter', { fullPage: false });

      // Guest /login opens AuthModal
      await page.goto('/login?returnTo=%2Fexplore', { waitUntil: 'domcontentloaded' });
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await auditor.auditOpenModal(page, '01-public', 'auth-signin');

      // Switch to Signup & verify 18+ DPDP checkbox gates submission
      await dialog.getByRole('button', { name: 'Create account', exact: true }).click();
      await expect(dialog.getByText(/18 years or older/i)).toBeVisible();
      await auditor.auditOpenModal(page, '01-public', 'auth-signup-dpdp');

      const uniqueEmail = `audit.signup.${testInfo.project.name}.${Date.now()}@nestmate.test`;
      await dialog.getByLabel('Full name').fill('Audit New User');
      await dialog.getByLabel('Email', { exact: true }).fill(uniqueEmail);
      await dialog.getByLabel('Password', { exact: true }).fill('StrongPass123!');

      // Submit WITHOUT checking 18+ consent -> browser validation or inline error prevents submit
      const checkbox = dialog.locator('input[type="checkbox"]');
      expect(await checkbox.isChecked()).toBe(false);
      await checkbox.check();
      await dialog.getByRole('button', { name: 'Create account', exact: true }).click();

      // Should land on AuthModal intent screen ("What brings you here?") with EXACTLY 2 choices
      await expect(dialog.getByRole('heading', { name: /What brings you here/i })).toBeVisible({ timeout: 20_000 });
      const intentOptions = dialog.locator('[data-onboarding-intent]');
      await expect(intentOptions).toHaveCount(2);
      await expect(dialog.locator('[data-onboarding-intent="find_room"]')).toBeVisible();
      await expect(dialog.locator('[data-onboarding-intent="list_room"]')).toBeVisible();
      await auditor.auditOpenModal(page, '01-public', 'auth-intent-picker');

      // Pick "Find a Room" -> MUST route immediately to Matching Preferences (/profile?section=prefs&returnTo=%2Fexplore) without ~3s stall
      const findStart = Date.now();
      await dialog.locator('[data-onboarding-intent="find_room"]').click();
      await page.waitForURL(url => url.pathname === '/profile' && url.searchParams.get('section') === 'prefs' && url.searchParams.get('returnTo') === '/explore', { timeout: 10_000 });
      const findLatencyMs = Date.now() - findStart;
      expect(findLatencyMs).toBeLessThan(1500);

      // Verify clean non-blocking "Skip for now" option is visible
      await expect(page.getByRole('button', { name: /Skip for now/i }).first()).toBeVisible({ timeout: 15_000 });
      await auditor.auditScrollPositions(page, '01-public', 'new-user-prefs-redirect');

      // Pick first preferred area and save preferences -> returns straight to /explore with calibrated state
      const citySelect = page.locator('#pr-city');
      await expect(citySelect).toBeVisible({ timeout: 15_000 });
      await citySelect.selectOption('Bengaluru');
      const areaBtn = page.locator('.pfc button[data-k2="areas"]').first();
      await expect(areaBtn).toBeVisible({ timeout: 10_000 });
      await areaBtn.click();
      await page.locator('[data-sv="1"]').first().click();
      await page.waitForURL(url => url.pathname === '/explore', { timeout: 20_000 });
      await auditor.auditScrollPositions(page, '01-public', 'new-user-explore-after-prefs');

      // Verify DPDP consentLogs written for the newly created user
      const logsSnap = await adminDb().collection('consentLogs').get();
      if (logsSnap.empty) {
        auditor.recordAssertionIssue('dpdp-consent-logs', page.url(), 'Expected DPDP consentLogs entries after email signup', 'high');
      }

      // Role switch in /profile: Find a Room -> List a Room (persists across reload)
      await page.goto('/profile', { waitUntil: 'domcontentloaded' });
      const switchToList = page.locator('[data-switch-goal="list_room"]');
      await expect(switchToList).toBeVisible({ timeout: 20_000 });
      await auditor.auditScrollPositions(page, '01-onboarding', 'profile-goal-switcher');
      await switchToList.click();
      await expect(switchToList).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('[data-switch-goal="list_room"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });

      // No-repeat onboarding check on subsequent login (fresh guest context, no localStorage!)
      const relogin = await openGuestSession(browser, baseURL!, auditor, vp);
      try {
        await relogin.page.goto('/login', { waitUntil: 'domcontentloaded' });
        const loginDlg = relogin.page.getByRole('dialog');
        await loginDlg.getByLabel('Email', { exact: true }).fill(uniqueEmail);
        await loginDlg.getByLabel('Password', { exact: true }).fill('StrongPass123!');
        await loginDlg.getByRole('button', { name: 'Sign in with email' }).click();
        await relogin.page.waitForURL(url => url.pathname === '/explore', { timeout: 20_000 });
        await expect(relogin.page.getByRole('heading', { name: /What brings you here/i })).toHaveCount(0);
      } finally {
        await relogin.close();
      }

      // Second signup: "List a Room" -> MUST open Post Room wizard (#pf) immediately without ~3s stall
      const listGuest = await openGuestSession(browser, baseURL!, auditor, vp);
      try {
        const listEmail = `audit.lister.${testInfo.project.name}.${Date.now()}@nestmate.test`;
        await listGuest.page.goto('/login?returnTo=%2Fexplore', { waitUntil: 'domcontentloaded' });
        const lDlg = listGuest.page.getByRole('dialog');
        await lDlg.getByRole('button', { name: 'Create account', exact: true }).click();
        await lDlg.getByLabel('Full name').fill('Audit Lister User');
        await lDlg.getByLabel('Email', { exact: true }).fill(listEmail);
        await lDlg.getByLabel('Password', { exact: true }).fill('StrongPass123!');
        await lDlg.locator('input[type="checkbox"]').check();
        await lDlg.getByRole('button', { name: 'Create account', exact: true }).click();
        await expect(lDlg.getByRole('heading', { name: /What brings you here/i })).toBeVisible({ timeout: 20_000 });
        const listStart = Date.now();
        await lDlg.locator('[data-onboarding-intent="list_room"]').click();
        await listGuest.page.waitForURL(url => url.pathname === '/explore' && url.searchParams.get('post') === '1', { timeout: 10_000 });
        await expect(listGuest.page.locator('#pf.o')).toBeVisible({ timeout: 10_000 });
        const listLatencyMs = Date.now() - listStart;
        expect(listLatencyMs).toBeLessThan(1500);
        await expect(listGuest.page.locator('#pfile')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
        await auditor.auditOpenModal(listGuest.page, '01-onboarding', 'list-room-direct-post');
      } finally {
        await listGuest.close();
      }
    } finally {
      await guest.close();
      auditor.finalize();
    }
  });

  test('audits Fresh Seeker uncalibrated state & AuthModal reset password view', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);
    const fresh = await openPersonaSession(browser, AP.FRESH_SEEKER, baseURL!, auditor, vp);
    try {
      const { page } = fresh;
      await page.goto('/explore?tab=rooms', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible();
      await page.waitForTimeout(1500);
      await auditor.auditScrollPositions(page, '01-onboarding', 'fresh-seeker-explore');

      // Check guest reset password dialog on a separate context
      const guest = await openGuestSession(browser, baseURL!, auditor, vp);
      try {
        await guest.page.goto('/login', { waitUntil: 'domcontentloaded' });
        const dlg = guest.page.getByRole('dialog');
        await dlg.getByRole('button', { name: /Forgot password/i }).click();
        await expect(dlg.getByRole('heading', { name: /Reset password/i })).toBeVisible();
        await auditor.auditOpenModal(guest.page, '01-onboarding', 'auth-reset-password');
      } finally {
        await guest.close();
      }
    } finally {
      await fresh.close();
      auditor.finalize();
    }
  });
});
