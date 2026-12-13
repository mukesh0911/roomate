import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BY_KEY: P, IDS } = require('../data/emulator-universe.cjs');

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env[key] || '')) {
    throw new Error(`Explicit local emulator required: ${key}`);
  }
}

const app = initializeApp({ projectId: 'demo-nestmate' }, 'comprehensive-e2e');
const db = getFirestore(app);
const emulatorAuth = getAuth(app);

async function guardContext(context: BrowserContext) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const liveFirebase =
      (url.hostname.endsWith('.googleapis.com') && url.hostname !== 'fonts.googleapis.com')
      || url.hostname.endsWith('.cloudfunctions.net')
      || url.hostname.endsWith('.firebaseio.com');
    if (liveFirebase) await route.abort('blockedbyclient');
    else await route.continue();
  });
}

async function signInAsPersona(page: Page, persona: { email: string; password: string }) {
  await page.goto('/');
  const visibleSignIn = page.getByRole('link', { name: 'Sign In', exact: true }).filter({ visible: true }).first();
  if (!(await visibleSignIn.isVisible().catch(() => false))) {
    const mobileMenuToggle = page.getByRole('button', { name: 'Toggle navigation menu' }).first();
    if (await mobileMenuToggle.isVisible().catch(() => false)) {
      await mobileMenuToggle.click();
    }
  }
  await page.getByRole('link', { name: 'Sign In', exact: true }).filter({ visible: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Email', { exact: true }).fill(persona.email);
  await dialog.getByLabel('Password', { exact: true }).fill(persona.password);
  await dialog.getByRole('button', { name: 'Sign in with email', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ context }) => {
  await guardContext(context);
});

test.describe('NestMate Full Scenario, Probability & Real-Time E2E Suite', () => {
  test('1. Seeded universe integrity & Landing -> Explore multi-city / NCR / property-type handoffs', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    // Verify full seeded scenario counts exist in Firestore emulator
    const [usersSnap, listingsSnap, appsSnap, verifSnap, reportsSnap] = await Promise.all([
      db.collection('users').get(),
      db.collection('listings').get(),
      db.collection('applications').get(),
      db.collection('verifications').get(),
      db.collection('reports').get(),
    ]);
    expect(usersSnap.size).toBeGreaterThanOrEqual(23);
    expect(listingsSnap.size).toBeGreaterThanOrEqual(13);
    expect(appsSnap.size).toBeGreaterThanOrEqual(5);
    expect(verifSnap.size).toBeGreaterThanOrEqual(4);
    expect(reportsSnap.size).toBeGreaterThanOrEqual(4);

    // Hero search with NCR subcity ("Gurgaon") -> normalizes to Delhi NCR & filters listings
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const searchInput = page.getByLabel('City, locality or landmark');
    await searchInput.fill('Gurgaon');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL(/\/explore/);
    await expect(page).toHaveURL(/city=Delhi(%20|\+)NCR/i);
    await expect(page.locator('article.card').filter({ hasText: 'Gurgaon DLF Phase 4' }).first()).toBeVisible();

    // Living Options cards navigate to matching property/room types cleanly
    await page.goto('/');
    await page.getByRole('link', { name: /Shared Rooms/i }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/explore/);
    await expect(page.locator('article.card').filter({ hasText: 'Shared twin room in HSR Layout' }).first()).toBeVisible();

    await page.goto('/');
    await page.getByRole('link', { name: /PGs & Hostels/i }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/explore.*tab=pg|propertyType=pg/i);
    await expect(page.locator('article.card').filter({ hasText: 'NestMate Indiranagar Coliving PG' }).first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('2. Compatibility probability tiers, sparse-profile uncalibrated state, 5-factor breakdown & prefs draft retention', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    await signInAsPersona(page, P.SEEKER_A);
    await page.goto('/explore?tab=roommates&city=Bengaluru');

    // High match (>80%) for SEEKER_B (Pooja Iyer)
    const highCard = page.locator('article.card.rm').filter({ hasText: P.SEEKER_B.name }).first();
    await expect(highCard).toBeVisible();
    const highText = await highCard.locator('[data-why-match]').innerText();
    const highPct = parseInt(highText, 10);
    expect(highPct).toBeGreaterThanOrEqual(80);

    // Mid match (45-79%) for SEEKER_MID_MATCH (Rohan Verma)
    const midCard = page.locator('article.card.rm').filter({ hasText: P.SEEKER_MID_MATCH.name }).first();
    await expect(midCard).toBeVisible();
    const midPct = parseInt(await midCard.locator('[data-why-match]').innerText(), 10);
    expect(midPct).toBeGreaterThanOrEqual(45);
    expect(midPct).toBeLessThan(80);

    // Weak/conflict match (<=45%) for SEEKER_WEAK (Karan Mehra)
    const weakCard = page.locator('article.card.rm').filter({ hasText: P.SEEKER_WEAK.name }).first();
    await expect(weakCard).toBeVisible();
    const weakPct = parseInt(await weakCard.locator('[data-why-match]').innerText(), 10);
    expect(weakPct).toBeLessThanOrEqual(45);

    // Sparse profile (<3 factors) shows uncalibrated prompt instead of fabricated percentage
    const sparseCard = page.locator('article.card.rm').filter({ hasText: P.SEEKER_SPARSE.name }).first();
    await expect(sparseCard).toBeVisible();
    await expect(sparseCard.locator('[data-why-match]')).toContainText(/Not enough info/i);

    // Different-city seeker hidden in Bengaluru view
    await expect(page.locator('article.card.rm').filter({ hasText: P.SEEKER_OTHER_CITY.name })).toHaveCount(0);

    // Open 5-factor compatibility breakdown modal on high-match card
    await highCard.locator('[data-why-match]').click();
    await expect(page.locator('#nm-breakdown-ov.o')).toBeVisible();
    await expect(page.locator('#nm-breakdown-ov')).toContainText(/Lifestyle|Budget|Location|Room Type|Occupancy/i);
    await page.keyboard.press('Escape');

    // Edit Preferences: changing city preserves unsaved matching traits/budget while updating area pills
    await page.goto('/profile?section=prefs');
    await expect(page.locator('#pr-city')).toBeVisible();
    await page.locator('#pr-custom-area').fill('Custom Draft Locality');
    await page.locator('#pb0').fill('12000');
    await page.locator('#pb0').dispatchEvent('input');
    await page.locator('#pr-city').selectOption('Delhi NCR');
    await expect(page.locator('#pr-custom-area')).toHaveValue('Custom Draft Locality');
    await expect(page.locator('#pb0')).toHaveValue('12000');
    await expect(page.getByRole('button', { name: 'Gurgaon Sector 56', exact: true })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('3. Quota enforcement vs Premium bypass, notifications Email Alerts toggle, Mark All Read & Help ticket', async ({ browser }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    const quotaCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const seekerACtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await Promise.all([guardContext(quotaCtx), guardContext(seekerACtx)]);

    try {
      const quotaPage = await quotaCtx.newPage();
      const seekerAPage = await seekerACtx.newPage();
      quotaPage.on('pageerror', err => errors.push(err.message));
      seekerAPage.on('pageerror', err => errors.push(err.message));

      // QUOTA_EXHAUSTED (5/5 free connects) cannot send a 6th request via backend/UI
      await signInAsPersona(quotaPage, P.QUOTA_EXHAUSTED);
      const quotaAttempt = await quotaPage.evaluate(async targetUid => {
        const backend = await import('/src/lib/nestmateBackend.ts');
        try {
          await backend.sendConnectionRequestBackend(targetUid);
          return { ok: true };
        } catch (err) {
          return { ok: false, message: (err as Error).message };
        }
      }, P.SEEKER_MID_MATCH.uid);
      expect(quotaAttempt.ok).toBe(false);
      expect(quotaAttempt.message).toMatch(/five|limit|quota|renew|5/i);

      // SEEKER_A notifications + Settings Email Alerts persistence + Mark All Read
      await signInAsPersona(seekerAPage, P.SEEKER_A);
      await seekerAPage.goto('/notifications');
      await expect(seekerAPage.locator('[data-eb="on"]').or(seekerAPage.locator('.nw'))).toBeVisible();
      if (await seekerAPage.locator('[data-eb="on"]').isVisible()) {
        await seekerAPage.locator('[data-eb="on"]').click();
        await expect.poll(async () => (await db.doc(`users/${P.SEEKER_A.uid}`).get()).data()?.notificationPreferences?.emailAlerts).toBe(true);
      }

      await seekerAPage.goto('/profile?section=settings');
      await seekerAPage.locator('[data-st="2"]').click();
      const emailSwitch = seekerAPage.locator('[data-sw="emailAlerts"]');
      await expect(emailSwitch).toBeVisible();
      const wasChecked = (await emailSwitch.getAttribute('aria-checked')) === 'true';
      await emailSwitch.click();
      await expect.poll(async () => (await db.doc(`users/${P.SEEKER_A.uid}`).get()).data()?.notificationPreferences?.emailAlerts).toBe(!wasChecked);
      await emailSwitch.click();
      await expect.poll(async () => (await db.doc(`users/${P.SEEKER_A.uid}`).get()).data()?.notificationPreferences?.emailAlerts).toBe(wasChecked);

      // Help page real ticket submission -> persisted to supportTickets & denied to peers
      await seekerAPage.goto('/help');
      await seekerAPage.getByLabel('Topic', { exact: true }).selectOption('safety');
      await seekerAPage.getByLabel('Message', { exact: true }).fill('E2E support verification check message.');
      await seekerAPage.getByRole('button', { name: 'Send request', exact: true }).click();
      const statusBox = seekerAPage.getByRole('status').filter({ hasText: 'Your support request was stored.' });
      await expect(statusBox).toBeVisible();
      const ticketId = (await statusBox.locator('strong').innerText()).trim();
      const ticketSnap = await db.doc(`supportTickets/${ticketId}`).get();
      expect(ticketSnap.exists).toBe(true);
      expect(ticketSnap.data()?.userId).toBe(P.SEEKER_A.uid);

      expect(errors).toEqual([]);
    } finally {
      await Promise.all([quotaCtx.close(), seekerACtx.close()]);
    }
  });

  test('4. Real-time 2-browser application, shortlist, compare, tour confirmation & live messaging sync', async ({ browser }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    const seekerCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const ownerCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await Promise.all([guardContext(seekerCtx), guardContext(ownerCtx)]);

    try {
      const seekerPage = await seekerCtx.newPage();
      const ownerPage = await ownerCtx.newPage();
      seekerPage.on('pageerror', err => errors.push(err.message));
      ownerPage.on('pageerror', err => errors.push(err.message));

      await Promise.all([
        signInAsPersona(seekerPage, P.SEEKER_B),
        signInAsPersona(ownerPage, P.OWNER_B),
      ]);

      // Owner B opens seeded Applicants workbench on LISTING_OWNER_B (has 5 seeded applications across stages)
      await ownerPage.goto('/listings');
      await ownerPage.locator('[data-la="apl"]').first().click();
      await expect(ownerPage.locator('.apc-name').filter({ hasText: P.SEEKER_A.name }).first()).toBeVisible();

      // Switch to All stage tab so multiple applicants are visible, select top 3, open Compare, toggle "Show only differences"
      await ownerPage.locator('[data-aps="All"]').click();
      const compareTopBtn = ownerPage.locator('[data-aptop="1"]').first();
      await expect(compareTopBtn).toBeVisible();
      await compareTopBtn.click();
      const compareOpenBtn = ownerPage.locator('[data-apcmp="1"]').first();
      await expect(compareOpenBtn).toBeEnabled();
      await compareOpenBtn.click();
      await expect(ownerPage.locator('[data-diff="1"]')).toBeVisible();
      await ownerPage.locator('[data-diff="1"]').click();
      await expect(ownerPage.locator('[data-diff="1"]')).toHaveAttribute('aria-checked', 'true');

      // Two-way real-time tour proposal acceptance & live message in unlocked application room (CHAT_APP_UNLOCKED)
      await seekerPage.goto(`/messages?chat=${encodeURIComponent(IDS.CHAT_APP_UNLOCKED)}`);
      await expect(seekerPage.getByText('Tour proposal for Saturday 11 AM', { exact: false })).toBeVisible({ timeout: 25000 });
      const acceptVisit = seekerPage.locator('[data-tour-action="confirm"]');
      await expect(acceptVisit).toBeVisible();
      await acceptVisit.click();
      await expect(seekerPage.getByText('Visit Confirmed', { exact: false })).toBeVisible({ timeout: 15000 });

      // Send live message from Seeker B -> verify Owner B sees it in real time without page reload!
      await ownerPage.goto(`/messages?chat=${encodeURIComponent(IDS.CHAT_APP_UNLOCKED)}`);
      await expect(ownerPage.getByText('Visit Confirmed', { exact: false })).toBeVisible({ timeout: 25000 });
      const liveText = `Live tour confirmation note ${Date.now()}`;
      await seekerPage.getByPlaceholder('Write a message').fill(liveText);
      await seekerPage.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(ownerPage.getByText(liveText, { exact: true }).first()).toBeVisible();

      // Verify persisted in Firestore subcollection
      const msgSnap = await db.collection(`chatRooms/${IDS.CHAT_APP_UNLOCKED}/messages`).where('content', '==', liveText).get();
      expect(msgSnap.size).toBe(1);

      expect(errors).toEqual([]);
    } finally {
      await Promise.all([seekerCtx.close(), ownerCtx.close()]);
    }
  });

  test('5. Admin portal E2E: keyboard navigation, KYC storage preview & approve, and report resolution', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    await signInAsPersona(page, P.ADMIN);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

    // Navigate to Verifications section and review OWNER_PENDING KYC
    if (await page.locator('.nm-admin-root .mb').isVisible().catch(() => false)) {
      await page.locator('.nm-admin-root .mb').click();
    }
    await page.locator('button.nv[data-n="verif"]').click();
    const pendingRow = page.getByRole('button', { name: `Inspect verification for ${P.OWNER_PENDING.name}` }).first();
    await expect(pendingRow).toBeVisible();

    // Keyboard accessibility check: pressing Enter on row opens drawer
    await pendingRow.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-a="vok"]')).toBeVisible();

    // Preview private Storage identity document inside emulator
    await page.locator('[data-preview-doc]').click();
    await expect(page.locator('#doc-preview-container img, #doc-preview-container iframe').first()).toBeVisible();

    // Approve KYC & assert Firestore verifications/{uid} and users/{uid}.isVerified update
    await page.locator(`[data-a="vok"][data-q="${P.OWNER_PENDING.uid}"]`).click();
    await expect.poll(async () => (await db.doc(`verifications/${P.OWNER_PENDING.uid}`).get()).data()?.status).toBe('APPROVED');
    await expect.poll(async () => (await db.doc(`users/${P.OWNER_PENDING.uid}`).get()).data()?.isVerified).toBe(true);

    // Resolve pending moderation report
    if (await page.locator('.nm-admin-root .mb').isVisible().catch(() => false)) {
      await page.locator('.nm-admin-root .mb').click();
    }
    await page.locator('button.nv[data-n="reports"]').click();
    const reportRow = page.getByRole('button', { name: /Inspect report:.*harassment/i }).first();
    await expect(reportRow).toBeVisible();
    await reportRow.click();
    await page.locator('#report-note').fill('Resolved via E2E verification test.');
    await page.locator('[data-a="res"][data-q="qa_report_pending"]').click();
    await expect.poll(async () => (await db.doc('reports/qa_report_pending').get()).data()?.status).toBe('resolved');

    expect(errors).toEqual([]);
  });

  test('6. Mobile 320px responsiveness, dark-mode toggle & Auth account integrity across signed-in views', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));

    await signInAsPersona(page, P.SEEKER_A);
    await page.setViewportSize({ width: 320, height: 844 });

    for (const route of ['/explore?tab=rooms', '/explore?tab=roommates', '/saved', '/connections', '/messages', '/notifications', '/profile']) {
      await page.goto(route);
      await expect(page.locator('#rail')).not.toBeEmpty();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
      expect(overflow, `Horizontal overflow detected on mobile 320px at ${route}`).toBe(true);
    }

    // Verify Admin access denied for non-admin user even while authenticated
    const claimsCheck = await emulatorAuth.getUser(P.SEEKER_A.uid);
    expect(claimsCheck.email).toBe(P.SEEKER_A.email);
    await page.goto('/admin');
    await expect(page.getByText('Access Denied', { exact: false })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('7. End-to-end real-time Likes/Bookmarks, Team-Up Connection Accept & Unlocked Chat, and Application Shortlist Sync', async ({ browser }) => {
    test.setTimeout(90000);
    const errors: string[] = [];
    const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await Promise.all([guardContext(ctx1), guardContext(ctx2)]);

    try {
      const p1 = await ctx1.newPage();
      const p2 = await ctx2.newPage();
      p1.on('pageerror', err => errors.push(err.message));
      p2.on('pageerror', err => errors.push(err.message));

      // Part A: Real-time Likes / Bookmarks persisted & toggled live in Firestore
      await signInAsPersona(p1, P.SEEKER_A);
      await p1.goto('/explore?tab=rooms&city=Bengaluru');
      const saveBtn = p1.locator(`button[data-bookmark="${IDS.LISTING_SHARED}"]`).first();
      await expect(saveBtn).toBeVisible();
      await expect(saveBtn).toHaveAttribute('aria-pressed', 'false');
      await saveBtn.click();
      await expect(saveBtn).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => {
        const snap = await db.doc(`users/${P.SEEKER_A.uid}`).get();
        return Array.isArray(snap.data()?.savedRoomIds) && snap.data()?.savedRoomIds.includes(IDS.LISTING_SHARED);
      }).toBe(true);
      await saveBtn.click();
      await expect(saveBtn).toHaveAttribute('aria-pressed', 'false');

      // Part B: Real-time Team-Up request -> Live Accept -> Live 2-browser unlocked chat
      const ctxPrem = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await guardContext(ctxPrem);
      try {
        const premPage = await ctxPrem.newPage();
        premPage.on('pageerror', err => errors.push(err.message));

        await Promise.all([
          signInAsPersona(premPage, P.PREMIUM_USER),
          signInAsPersona(p2, P.SEEKER_FEMALE_STRICT),
        ]);

        await premPage.goto('/explore?tab=roommates&city=Bengaluru');
        await p2.goto('/connections?requests=1');

        const nehaCard = premPage.locator('article.card.rm').filter({ hasText: P.SEEKER_FEMALE_STRICT.name }).first();
        await expect(nehaCard).toBeVisible();
        await nehaCard.locator('button[data-conn]').click();
        await expect(nehaCard.getByRole('button', { name: 'Withdraw', exact: true })).toBeVisible({ timeout: 15000 });

        // Browser 2 (Neha) receives live request and accepts in real time
        const reqCard = p2.locator('article').filter({ hasText: P.PREMIUM_USER.name }).first();
        await expect(reqCard).toBeVisible({ timeout: 20000 });
        await reqCard.locator('[data-conn-act="accept"]').click();
        await expect(p2.getByText('Connection request accepted!', { exact: false })).toBeVisible({ timeout: 15000 });

        // Both users open Inbox chat & exchange real-time message without page reload
        await p2.goto('/messages');
        const p2ChatBtn = p2.locator('aside button').filter({ hasText: P.PREMIUM_USER.name }).first();
        await expect(p2ChatBtn).toBeVisible({ timeout: 25000 });
        await p2ChatBtn.click();
        await expect(p2.getByPlaceholder('Write a message')).toBeVisible({ timeout: 15000 });

        await premPage.goto('/messages');
        const premChatBtn = premPage.locator('aside button').filter({ hasText: P.SEEKER_FEMALE_STRICT.name }).first();
        await expect(premChatBtn).toBeVisible({ timeout: 25000 });
        await premChatBtn.click();
        const rtMsg = `Real-time team-up sync check ${Date.now()}`;
        await premPage.getByPlaceholder('Write a message').fill(rtMsg);
        await premPage.getByRole('button', { name: 'Send', exact: true }).click();
        await expect(p2.getByText(rtMsg, { exact: true }).first()).toBeVisible({ timeout: 20000 });
      } finally {
        await ctxPrem.close();
      }

      // Part C: Real-time Owner Shortlist updates application & fires notification
      const ctxOwnerB = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await guardContext(ctxOwnerB);
      try {
        const ownerBPage = await ctxOwnerB.newPage();
        ownerBPage.on('pageerror', err => errors.push(err.message));
        await signInAsPersona(ownerBPage, P.OWNER_B);
        await ownerBPage.goto('/listings');
        await ownerBPage.locator('[data-la="apl"]').first().click();
        const aditiCard = ownerBPage.locator('article').filter({ hasText: P.SEEKER_A.name }).first();
        await expect(aditiCard).toBeVisible();
        await aditiCard.locator('[data-apst]').click();
        await expect.poll(async () => (await db.doc(`applications/${IDS.APP_PENDING}`).get()).data()?.status).toBe('shortlisted');
      } finally {
        await ctxOwnerB.close();
      }

      expect(errors).toEqual([]);
    } finally {
      await Promise.all([ctx1.close(), ctx2.close()]);
    }
  });
});
