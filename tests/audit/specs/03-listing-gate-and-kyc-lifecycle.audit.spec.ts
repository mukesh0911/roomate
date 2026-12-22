import { test, expect } from '@playwright/test';
import { HumanEyeAuditor } from '../helpers/humanEyeAuditor';
import { openPersonaSession, AP, AUDIT_IDS, AUDIT_PASSWORD, viewportFromTestInfo } from '../helpers/personaContexts';
import { adminBucket, adminDb, callFunction, signInRestToken, Timestamp, waitForCondition } from '../helpers/emulatorAdmin';
import { createHash } from 'node:crypto';

test.describe('03 · Listing approval gate, broker/spam guard, KYC review & PG bed inventory', () => {
  test('enforces draft -> spam block -> pending -> identity-first gate -> KYC purge -> reviewListingV2 approve -> live + PG allocation', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);
    const tag = `${testInfo.project.name.replace(/[^a-z0-9]/g, '')}_${Date.now()}`;
    const listingId = `audit_gate_${tag}`;

    // 1. UI audit of Owner Pending listing dashboard + Post wizard (#pf) + Verification tab
    const ownerPending = await openPersonaSession(browser, AP.OWNER_PENDING, baseURL!, auditor, vp);
    try {
      const { page } = ownerPending;
      await page.goto('/listings', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);
      await auditor.auditScrollPositions(page, '03-gates', 'owner-pending-listings');

      // Open Post Room wizard and audit modal layout
      const postBtn = page.locator('[data-post-choice="1"]').first();
      if (await postBtn.isVisible().catch(() => false)) {
        await postBtn.click();
      } else {
        await page.goto('/explore?post=1', { waitUntil: 'domcontentloaded' });
      }
      await expect(page.locator('#pf.o')).toBeVisible({ timeout: 15_000 });
      await auditor.auditOpenModal(page, '03-gates', 'post-room-wizard-step1');
      await page.locator('[data-p="exit"]').click();
      const confirmDiscard = page.locator('#cfo.o [data-cf="ok"]');
      if (await confirmDiscard.isVisible().catch(() => false)) {
        await confirmDiscard.click();
      }

      // Verification tab UI audit
      await page.goto('/profile?section=verify', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#main-content')).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1200);
      await auditor.auditScrollPositions(page, '03-gates', 'owner-pending-verify');
    } finally {
      await ownerPending.close();
    }

    // 2. Backend gate verification (isolated listing created as OWNER_PENDING)
    const ownerToken = await signInRestToken(AP.OWNER_PENDING.email, AUDIT_PASSWORD);
    const adminToken = await signInRestToken(AP.ADMIN.email, AUDIT_PASSWORD);

    const createRes = await callFunction('manageListingV2', {
      action: 'create',
      listingId,
      authority: true,
      fields: {
        title: `Audit Room ${tag}`,
        description: 'Clean bright room with zero brokerage.',
        city: 'Bengaluru',
        locality: 'Koramangala',
        roomType: 'Private room',
        flatType: '2 BHK',
        furnishing: 'Semi Furnished',
        monthlyRent: 13500,
        deposit: 27000,
        availableFrom: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
        preferredGender: 'Any',
        priceUnit: 'room',
        isLiveInRoom: false,
        images: ['https://placehold.co/1200x800/png?text=Gate+Test'],
        amenities: ['WiFi'],
        houseRules: ['No smoking'],
      },
    }, ownerToken);
    expect(createRes.status).toBe(200);
    const draftVersion = createRes.body?.result?.version;

    // Broker/spam guard MUST reject brokerage phrase on submit
    const spamRes = await callFunction('manageListingV2', {
      action: 'submit',
      listingId,
      expectedVersion: draftVersion,
      authority: true,
      fields: { description: 'Half month brokerage charge applicable for this room.' },
    }, ownerToken);
    expect(spamRes.status).toBeGreaterThanOrEqual(400);

    // Valid submit -> pending_verification
    const submitRes = await callFunction('manageListingV2', {
      action: 'submit',
      listingId,
      expectedVersion: draftVersion,
      authority: true,
      fields: { description: 'Clean bright room near metro with zero brokerage.' },
    }, ownerToken);
    expect(submitRes.status).toBe(200);
    const pendingVersion = submitRes.body?.result?.version;

    // Listing approval BEFORE identity approval MUST fail
    const prematureApprove = await callFunction('reviewListingV2', {
      listingId,
      version: pendingVersion,
      approve: true,
      note: 'Premature approve attempt',
    }, adminToken);
    expect(prematureApprove.status).toBe(400);

    // 3. Admin approves identity via Admin UI only on desktop run (to avoid mutating shared OWNER_PENDING before mobile UI check)
    // For full idempotency across projects, test identity review & Storage purge on a project-scoped unverified user
    const kycUid = `audit_kyc_${tag}`;
    const kycEmail = `kyc.${tag}@nestmate.test`;
    const db = adminDb();
    const bucket = adminBucket();
    const pngStub = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5f8AAAAASUVORK5CYII=', 'base64');
    await db.doc(`users/${kycUid}`).set({
      name: 'KYC Audit User',
      role: 'owner',
      status: 'active',
      city: 'Bengaluru',
      localities: ['Koramangala'],
      isVerified: false,
      verificationLevel: 0,
      onboardingComplete: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    const docPath = `verificationDocs/${kycUid}/masked-aadhaar.png`;
    await bucket.file(docPath).save(pngStub, { contentType: 'image/png' });
    await db.doc(`verifications/${kycUid}`).set({
      userId: kycUid,
      userName: 'KYC Audit User',
      status: 'PENDING',
      documentType: 'masked_aadhaar',
      documentPath: docPath,
      consentGiven: true,
      submittedAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });

    // Raw unmasked aadhaar rejection check
    const rawUid = `audit_raw_${tag}`;
    await db.doc(`users/${rawUid}`).set({ name: 'Raw Aadhaar', role: 'owner', status: 'active', isVerified: false, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await db.doc(`verifications/${rawUid}`).set({ userId: rawUid, status: 'PENDING', documentType: 'aadhaar', documentPath: `verificationDocs/${rawUid}/raw.png`, consentGiven: true });
    const rawApprove = await callFunction('reviewPublisherIdentityV2', { userId: rawUid, documentPath: `verificationDocs/${rawUid}/raw.png`, approve: true, note: 'Should block raw' }, adminToken);
    expect(rawApprove.status).toBe(400);

    // Approve masked Aadhaar -> verify trigger deletes Storage file
    const kycApprove = await callFunction('reviewPublisherIdentityV2', { userId: kycUid, documentPath: docPath, approve: true, note: 'Clear masked ID' }, adminToken);
    expect(kycApprove.status).toBe(200);
    await waitForCondition(async () => {
      const [exists] = await bucket.file(docPath).exists();
      return !exists;
    }, 60_000, 1000, 'KYC document auto-deletion from Storage');

    // Now test Admin UI reviewListingV2 rejection + approval on OWNER_A's verified pending listing
    const verifiedListingId = `audit_rev_${tag}`;
    const vOwnerToken = await signInRestToken(AP.OWNER_A.email, AUDIT_PASSWORD);
    const vCreate = await callFunction('manageListingV2', {
      action: 'create',
      listingId: verifiedListingId,
      authority: true,
      fields: {
        title: `Verified Host Pending ${tag}`,
        description: 'Spacious room ready for content review.',
        city: 'Bengaluru',
        locality: 'Indiranagar',
        roomType: 'Private room',
        flatType: '2 BHK',
        furnishing: 'Fully Furnished',
        monthlyRent: 16000,
        deposit: 32000,
        availableFrom: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
        preferredGender: 'Any',
        priceUnit: 'room',
        isLiveInRoom: false,
        images: ['https://placehold.co/1200x800/png?text=Review+Test'],
        amenities: ['WiFi'],
        houseRules: ['Quiet hours after 11pm'],
      },
    }, vOwnerToken);
    const vSub = await callFunction('manageListingV2', {
      action: 'submit',
      listingId: verifiedListingId,
      expectedVersion: vCreate.body?.result?.version,
      authority: true,
      fields: {},
    }, vOwnerToken);
    const vRev = vSub.body?.result?.version || createHash('sha256').update(verifiedListingId).digest('hex');

    // Reject requires note
    const rejNoNote = await callFunction('reviewListingV2', { listingId: verifiedListingId, version: vRev, approve: false, note: '' }, adminToken);
    expect(rejNoNote.status).toBe(400);

    // Approve -> listing goes live in discoveryV2
    const appRes = await callFunction('reviewListingV2', { listingId: verifiedListingId, version: vRev, approve: true, note: 'Looks good' }, adminToken);
    expect(appRes.status).toBe(200);
    await waitForCondition(async () => {
      const snap = await db.doc(`discoveryPlacesV2/${verifiedListingId}`).get();
      return snap.exists && snap.data()?.public === true;
    }, 30_000, 750, 'approved listing projection into discoveryPlacesV2');

    // PG bed allocation / release check
    const pgToken = await signInRestToken(AP.OWNER_PG.email, AUDIT_PASSWORD);
    const alloc = await callFunction('manageListingV2', { action: 'allocateBed', listingId: AUDIT_IDS.LISTING_PG, applicationId: AUDIT_IDS.APP_PG_SELECTED }, pgToken);
    expect(alloc.status).toBe(200);
    const rel = await callFunction('manageListingV2', { action: 'releaseBed', listingId: AUDIT_IDS.LISTING_PG, applicationId: AUDIT_IDS.APP_PG_SELECTED }, pgToken);
    expect(rel.status).toBe(200);

    // Clean up temporary audit listing/users
    await db.doc(`listings/${listingId}`).delete().catch(() => {});
    await db.doc(`listings/${verifiedListingId}`).delete().catch(() => {});
    await db.doc(`discoveryPlacesV2/${verifiedListingId}`).delete().catch(() => {});
    void kycEmail;

    auditor.finalize();
  });
});
