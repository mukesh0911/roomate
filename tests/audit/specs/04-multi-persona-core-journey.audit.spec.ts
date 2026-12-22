import { test, expect } from '@playwright/test';
import { HumanEyeAuditor } from '../helpers/humanEyeAuditor';
import { openPersonaSession, AP, AUDIT_IDS, AUDIT_PASSWORD, viewportFromTestInfo } from '../helpers/personaContexts';
import { adminDb, callFunction, signInRestToken, Timestamp } from '../helpers/emulatorAdmin';

test.describe('04 · Multi-persona core journey (Save -> Connect -> Accept -> Chat -> Apply -> Select -> Filled) & Allowance', () => {
  test('audits simultaneous Seeker + Owner journeys, room detail, chat, tour scheduler, application & quota limits', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);
    const tag = `${testInfo.project.name.replace(/[^a-z0-9]/g, '')}_${Date.now()}`;

    // Verify Quota-Exhausted user allowance (15/mo, 3/day)
    const quotaToken = await signInRestToken(AP.QUOTA_EXHAUSTED.email, AUDIT_PASSWORD);
    const allowanceRes = await callFunction('getRequestAllowance', {}, quotaToken);
    expect(allowanceRes.status).toBe(200);
    expect(allowanceRes.body?.result?.limit).toBe(15);
    expect(allowanceRes.body?.result?.dailyLimit).toBe(3);
    expect(allowanceRes.body?.result?.remaining).toBe(0);
    const blockedReq = await callFunction('sendConnectionRequestV2', {
      toUserId: AP.OWNER_A.uid,
      listingId: AUDIT_IDS.LISTING_ACTIVE,
      note: 'Trying past quota limit.',
    }, quotaToken);
    expect(blockedReq.status).toBe(429);

    // Prepare isolated listing owned by OWNER_A so desktop & mobile runs don't collide
    const journeyListingId = `audit_journey_${tag}`;
    const db = adminDb();
    const now = Timestamp.now();
    await db.doc(`listings/${journeyListingId}`).set({
      ownerId: AP.OWNER_A.uid,
      ownerName: AP.OWNER_A.name,
      title: `Journey Audit Room ${tag}`,
      description: 'Sunlit corner room for multi-persona journey audit.',
      city: 'Bengaluru',
      locality: 'Koramangala',
      roomType: 'Private room',
      flatType: '2 BHK',
      furnishing: 'Fully Furnished',
      monthlyRent: 14500,
      partnerShare: 14500,
      totalRent: 14500,
      deposit: 29000,
      availableFrom: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      preferredGender: 'Any',
      genderPreference: 'Any',
      priceUnit: 'room',
      isLiveInRoom: false,
      amenities: ['WiFi', 'AC'],
      houseRules: ['No smoking indoors'],
      screeningQuestions: ['When can you move in?'],
      images: ['https://placehold.co/1200x800/png?text=Journey+Room'],
      householdLifestyle: { answers: { diet: 'veg', smoking: 'never', sleep: 'early', cleanliness: 'high' } },
      publicationVersion: 2,
      contentApprovedVersion: `ver_${tag}`,
      ownerVerified: true,
      isOwnerVerified: true,
      status: 'active',
      lastConfirmedAt: now,
      createdAt: now,
      updatedAt: now,
      views: 3,
    });

    const seeker = await openPersonaSession(browser, AP.SEEKER_A, baseURL!, auditor, vp);
    const owner = await openPersonaSession(browser, AP.OWNER_A, baseURL!, auditor, vp);
    try {
      // 1. Seeker opens Room Detail, saves, views /saved, opens /messages & /notifications
      await seeker.page.goto(`/explore?room=${encodeURIComponent(AUDIT_IDS.LISTING_ACTIVE)}`, { waitUntil: 'domcontentloaded' });
      await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await seeker.page.waitForTimeout(1500);
      await auditor.auditScrollPositions(seeker.page, '04-journey', 'seeker-room-detail');

      // Audit Filled listing UI state on Seeker side (closed to new applicants)
      await seeker.page.goto(`/explore?room=${encodeURIComponent(AUDIT_IDS.LISTING_FILLED)}`, { waitUntil: 'domcontentloaded' });
      await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await seeker.page.waitForTimeout(1200);
      await auditor.auditScrollPositions(seeker.page, '04-journey', 'seeker-filled-room-state', { fullPage: false });

      // Heart / Save button check on Explore
      await seeker.page.goto('/explore?tab=rooms', { waitUntil: 'domcontentloaded' });
      await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await seeker.page.waitForTimeout(1200);
      const saveBtn = seeker.page.locator('.card .sv').first();
      if (await saveBtn.isVisible().catch(() => false)) {
        await saveBtn.click();
        await seeker.page.waitForTimeout(400);
      }
      await seeker.page.goto('/saved', { waitUntil: 'domcontentloaded' });
      await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await seeker.page.waitForTimeout(1200);
      await auditor.auditScrollPositions(seeker.page, '04-journey', 'seeker-saved');

      // 2. Backend Connect -> Accept + Apply -> Shortlist -> Select -> Mark Filled
      const seekerToken = await signInRestToken(AP.SEEKER_A.email, AUDIT_PASSWORD);
      const ownerToken = await signInRestToken(AP.OWNER_A.email, AUDIT_PASSWORD);

      const appRes = await callFunction('submitRoomApplication', {
        listingId: journeyListingId,
        moveIn: 'Next week',
        note: 'Clean, quiet engineer interested in this room.',
        answers: { 'When can you move in?': 'Within 7 days' },
      }, seekerToken);
      expect(appRes.status).toBe(200);
      const { applicationId, roomId } = appRes.body?.result || {};
      expect(applicationId).toBeTruthy();
      expect(roomId).toBeTruthy();

      // Owner views /messages?box=requests and audits
      await owner.page.goto(`/messages?box=requests&chat=${encodeURIComponent(roomId)}`, { waitUntil: 'domcontentloaded' });
      await expect(owner.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await owner.page.waitForTimeout(1500);
      await auditor.auditScrollPositions(owner.page, '04-journey', 'owner-requests-inbox');

      // Shortlist -> Select (unlocks chat!)
      const shortlistRes = await callFunction('decideRoomApplication', { applicationId, nextStatus: 'shortlisted' }, ownerToken);
      expect(shortlistRes.status).toBe(200);
      const selectRes = await callFunction('decideRoomApplication', { applicationId, nextStatus: 'selected' }, ownerToken);
      expect(selectRes.status).toBe(200);
      expect(selectRes.body?.result?.unlocked).toBe(true);

      // Seeker opens unlocked chat + Tour scheduler modal audit
      await seeker.page.goto(`/messages?box=chats&chat=${encodeURIComponent(roomId)}`, { waitUntil: 'domcontentloaded' });
      await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await seeker.page.waitForTimeout(1500);
      await auditor.auditScrollPositions(seeker.page, '04-journey', 'seeker-unlocked-chat');

      const tourTrigger = seeker.page.locator('[data-open-tour-scheduler],[data-tour-btn],button:has-text("Visit"),button:has-text("Tour")').first();
      if (await tourTrigger.isVisible().catch(() => false)) {
        await tourTrigger.click();
        if (await seeker.page.locator('#nm-tour-scheduler-ov.o').isVisible().catch(() => false)) {
          await auditor.auditOpenModal(seeker.page, '04-journey', 'tour-scheduler');
          await seeker.page.locator('[data-close-tour-scheduler="1"]').first().click();
        }
      }

      // Send a chat message from Seeker & verify Owner sees chat
      const chatInput = seeker.page.locator('#cin');
      if (await chatInput.isVisible().catch(() => false)) {
        await chatInput.fill('Hi Ramesh, when can I visit the room?');
        await seeker.page.locator('#csd').click();
        await seeker.page.waitForTimeout(400);
      }
      await owner.page.goto(`/messages?box=chats&chat=${encodeURIComponent(roomId)}`, { waitUntil: 'domcontentloaded' });
      await expect(owner.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await owner.page.waitForTimeout(1500);
      await auditor.auditScrollPositions(owner.page, '04-journey', 'owner-unlocked-chat');

      // Owner marks isolated listing as Filled via manageListingV2
      const fillRes = await callFunction('manageListingV2', { action: 'status', listingId: journeyListingId, status: 'filled' }, ownerToken);
      expect(fillRes.status).toBe(200);
      // Applying to a Filled listing MUST fail
      const seekerBToken = await signInRestToken(AP.SEEKER_B.email, AUDIT_PASSWORD);
      const applyFilled = await callFunction('submitRoomApplication', {
        listingId: journeyListingId,
        note: 'Late applicant',
        answers: { 'When can you move in?': 'Now' },
      }, seekerBToken);
      expect(applyFilled.status).toBeGreaterThanOrEqual(400);

      // Owner listings dashboard & Notifications
      await owner.page.goto('/listings', { waitUntil: 'domcontentloaded' });
      await expect(owner.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await owner.page.waitForTimeout(1500);
      await auditor.auditScrollPositions(owner.page, '04-journey', 'owner-listings-dashboard');

      await seeker.page.goto('/notifications', { waitUntil: 'domcontentloaded' });
      await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await seeker.page.waitForTimeout(1200);
      await auditor.auditScrollPositions(seeker.page, '04-journey', 'seeker-notifications');

      // Profile sub-sections audit (profile, edit, settings tabs)
      for (const sec of ['profile', 'edit', 'prefs', 'settings']) {
        await seeker.page.goto(`/profile?section=${sec}`, { waitUntil: 'domcontentloaded' });
        await expect(seeker.page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
        await seeker.page.waitForTimeout(1000);
        await auditor.auditScrollPositions(seeker.page, '04-journey', `seeker-profile-${sec}`);
      }
    } finally {
      await db.doc(`listings/${journeyListingId}`).delete().catch(() => {});
      await seeker.close();
      await owner.close();
      auditor.finalize();
    }
  });
});
