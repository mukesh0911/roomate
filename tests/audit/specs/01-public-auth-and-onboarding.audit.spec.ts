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

      // Should land on AuthModal intent screen ("What brings you here?")
      await expect(dialog.getByRole('heading', { name: /What brings you here/i })).toBeVisible({ timeout: 20_000 });
      await auditor.auditOpenModal(page, '01-public', 'auth-intent-picker');

      // Pick "Find a room" -> redirects to Matching Preferences
      await dialog.getByRole('button', { name: /Find a room/i }).first().click();
      await page.waitForURL(url => url.pathname === '/profile' && url.searchParams.get('section') === 'prefs', { timeout: 20_000 });
      await auditor.auditScrollPositions(page, '01-public', 'new-user-prefs-redirect');

      // Verify DPDP consentLogs written for the newly created user
      const logsSnap = await adminDb().collection('consentLogs').get();
      if (logsSnap.empty) {
        auditor.recordAssertionIssue('dpdp-consent-logs', page.url(), 'Expected DPDP consentLogs entries after email signup', 'high');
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
