import { test, expect } from '@playwright/test';
import { HumanEyeAuditor } from '../helpers/humanEyeAuditor';
import { openPersonaSession, AP, AUDIT_PASSWORD, viewportFromTestInfo } from '../helpers/personaContexts';
import { adminDb, callFunction, signInRestToken } from '../helpers/emulatorAdmin';

test.describe('05 · Admin (9 tabs), Moderator, Superadmin, Support Tickets, Newsletter & Security Boundaries', () => {
  test('audits Admin all 9 tabs, Moderator restricted sidebar, Superadmin manageStaffV2, and Support flow', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);
    const tag = `${testInfo.project.name.replace(/[^a-z0-9]/g, '')}_${Date.now()}`;

    // 1. Admin Portal — audit all 9 sidebar tabs
    const admin = await openPersonaSession(browser, AP.ADMIN, baseURL!, auditor, vp);
    try {
      const { page } = admin;
      await page.goto('/admin', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#ttl')).toBeVisible({ timeout: 25_000 });
      await page.waitForSelector('p[role="status"]:has-text("Loading administration data")', { state: 'detached', timeout: 20_000 }).catch(() => {});

      const tabs = ['dash', 'reports', 'support', 'verif', 'users', 'listings', 'market', 'notif', 'settings'];
      for (const tab of tabs) {
        // On mobile, open sidebar menu drawer first if hamburger visible
        const menuBtn = page.locator('button.mb[data-m="1"]');
        if (await menuBtn.isVisible().catch(() => false)) {
          await menuBtn.click();
          await page.waitForTimeout(150);
          if (tab === 'dash') {
            await auditor.auditOpenModal(page, '05-admin', 'admin-mobile-sidebar');
          }
        }
        const navBtn = page.locator(`aside button.nv[data-n="${tab}"]`);
        if (await navBtn.isVisible().catch(() => false)) {
          await navBtn.click();
          await page.waitForTimeout(300);
          await auditor.auditScrollPositions(page, '05-admin', `admin-tab-${tab}`, { fullPage: tab === 'dash' || tab === 'listings' });
        }
      }
    } finally {
      await admin.close();
    }

    // 2. Moderator restricted sidebar verification
    const mod = await openPersonaSession(browser, AP.MODERATOR, baseURL!, auditor, vp);
    try {
      const { page } = mod;
      await page.goto('/admin', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#ttl')).toBeVisible({ timeout: 25_000 });
      await page.waitForTimeout(800);
      await auditor.auditScrollPositions(page, '05-admin', 'moderator-portal', { fullPage: false });
      await expect(page.locator('aside button.nv[data-n="verif"]')).toHaveCount(0);
      await expect(page.locator('aside button.nv[data-n="users"]')).toHaveCount(0);
      await expect(page.locator('aside button.nv[data-n="settings"]')).toHaveCount(0);
    } finally {
      await mod.close();
    }

    // 3. Superadmin manageStaffV2 + non-superadmin denial
    const superToken = await signInRestToken(AP.SUPERADMIN.email, AUDIT_PASSWORD);
    const adminToken = await signInRestToken(AP.ADMIN.email, AUDIT_PASSWORD);
    const staffEmail = `temp.mod.${tag}@nestmate.test`;

    const deniedStaff = await callFunction('manageStaffV2', {
      email: staffEmail, role: 'moderator', active: true, expectedRevision: 0, note: 'Admin should fail',
    }, adminToken);
    expect(deniedStaff.status).toBe(403);

    const addStaff = await callFunction('manageStaffV2', {
      email: staffEmail, role: 'moderator', active: true, expectedRevision: 0, note: 'Audit grant',
    }, superToken);
    expect(addStaff.status).toBe(200);
    await adminDb().doc(`admins/${staffEmail}`).delete().catch(() => {});

    // 4. Support ticket submit (Seeker) -> Moderator update (open -> in_review -> resolved)
    const seekerToken = await signInRestToken(AP.SEEKER_A.email, AUDIT_PASSWORD);
    const modToken = await signInRestToken(AP.MODERATOR.email, AUDIT_PASSWORD);
    const ticketId = `audit_ticket_${tag}`;
    const submitTicket = await callFunction('submitSupportTicketV2', {
      requestId: ticketId,
      topic: 'safety',
      message: `Audit support ticket created at ${tag}`,
    }, seekerToken);
    expect(submitTicket.status).toBe(200);

    const storedTicketId = submitTicket.body?.result?.ticketId || ticketId;
    const tInReview = await callFunction('updateSupportTicket', {
      ticketId: storedTicketId,
      expectedStatus: 'open',
      expectedRevision: 0,
      status: 'in_review',
      note: 'Investigating issue',
    }, modToken);
    expect(tInReview.status).toBe(200);
    const tResolved = await callFunction('updateSupportTicket', {
      ticketId: storedTicketId,
      expectedStatus: 'in_review',
      expectedRevision: 1,
      status: 'resolved',
      note: 'Issue resolved during audit',
    }, modToken);
    expect(tResolved.status).toBe(200);

    // 5. Newsletter page UI & verified subscribe/unsubscribe toggle (Brevo deferred)
    const seeker = await openPersonaSession(browser, AP.SEEKER_A, baseURL!, auditor, vp);
    try {
      const { page } = seeker;
      await page.goto('/newsletter', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: /NestMate newsletter/i })).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(800);
      await auditor.auditScrollPositions(page, '05-admin', 'newsletter-page', { fullPage: false });
      const toggleBtn = page.locator('form button[type="submit"]');
      await expect(toggleBtn).toBeVisible();
      await toggleBtn.click();
      await expect(page.getByRole('status').filter({ hasText: /subscribed/i })).toBeVisible({ timeout: 15_000 });
    } finally {
      await seeker.close();
    }

    // 6. Suspended & Banned user restriction banner + Unrelated user denied /admin
    const suspended = await openPersonaSession(browser, AP.SUSPENDED_USER, baseURL!, auditor, vp);
    try {
      await suspended.page.goto('/profile', { waitUntil: 'domcontentloaded' });
      await expect(suspended.page.locator('.rb')).toBeVisible({ timeout: 20_000 });
      await auditor.auditScrollPositions(suspended.page, '05-security', 'suspended-restriction-banner', { fullPage: false });
    } finally {
      await suspended.close();
    }

    const unrelated = await openPersonaSession(browser, AP.UNRELATED_USER, baseURL!, auditor, vp);
    try {
      await auditor.withAllowedFailures(
        {
          http: (url, status) => status === 403 && url.includes('firestore'),
          console: text => /permission|insufficient/i.test(text),
        },
        async () => {
          await unrelated.page.goto('/admin', { waitUntil: 'domcontentloaded' });
          await unrelated.page.waitForTimeout(1500);
          await auditor.auditScrollPositions(unrelated.page, '05-security', 'unrelated-denied-admin', { fullPage: false });
          await expect(unrelated.page.locator('#ttl')).toHaveCount(0);
        },
      );
    } finally {
      await unrelated.close();
    }

    auditor.finalize();
  });
});
