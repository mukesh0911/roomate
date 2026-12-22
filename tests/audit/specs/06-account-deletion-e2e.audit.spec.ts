import { test, expect } from '@playwright/test';
import { HumanEyeAuditor } from '../helpers/humanEyeAuditor';
import { openGuestSession, AP, AUDIT_PASSWORD, viewportFromTestInfo } from '../helpers/personaContexts';
import { adminAuth, adminBucket, adminDb, callFunction, signInRestToken, waitForCondition } from '../helpers/emulatorAdmin';
import { seedDeletionFixture } from '../global-setup';

test.describe('06 · Account deletion end-to-end (Auth, Firestore, Storage, Retained Chat & Discovery)', () => {
  test('completes UI deletion flow and verifies full multi-layer cleanup + disappearance from discovery', async ({ browser, baseURL }, testInfo) => {
    const auditor = new HumanEyeAuditor(testInfo);
    const vp = viewportFromTestInfo(testInfo);
    const suffix = `${testInfo.project.name.replace(/[^a-z0-9]/g, '')}_${Date.now()}`;
    const uid = `audit_del_${suffix}`;
    const email = `del.${suffix}@nestmate.test`;
    const listingId = `audit_del_listing_${suffix}`;
    const chatId = `audit_del_chat_${suffix}`;
    const connId = `audit_del_conn_${suffix}`;

    // Seed isolated disposable user owning a listing, Storage files, KYC doc, export, and shared chat with OWNER_A
    await seedDeletionFixture(uid, email, 'Disposable Audit Member', listingId, chatId, connId);

    const db = adminDb();
    const bucket = adminBucket();
    const auth = adminAuth();

    // Sanity check pre-deletion existence across layers
    expect((await db.doc(`listings/${listingId}`).get()).exists).toBe(true);
    expect((await bucket.file(`profiles/${uid}/avatar.png`).exists())[0]).toBe(true);
    expect((await bucket.file(`listings/${listingId}/photo.png`).exists())[0]).toBe(true);
    expect((await bucket.file(`verificationDocs/${uid}/id.png`).exists())[0]).toBe(true);
    expect((await bucket.file(`accountExports/${uid}/fixture/export_fixture.ndjson.gz`).exists())[0]).toBe(true);

    // Sign in fresh (ensuring auth_time is < 15 min) via UI and navigate to /account/delete
    const guest = await openGuestSession(browser, baseURL!, auditor, vp);
    try {
      const { page } = guest;
      await page.goto('/login?returnTo=%2Faccount%2Fdelete', { waitUntil: 'domcontentloaded' });
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Email', { exact: true }).fill(email);
      await dialog.getByLabel('Password', { exact: true }).fill(AUDIT_PASSWORD);
      await dialog.getByRole('button', { name: 'Sign in with email', exact: true }).click();
      await page.waitForURL(url => url.pathname === '/account/delete', { timeout: 25_000 });

      await expect(page.getByRole('heading', { name: /Delete your account/i })).toBeVisible();
      await auditor.auditScrollPositions(page, '06-deletion', 'account-delete-page', { fullPage: false });

      // Invalid confirmation MUST keep button disabled
      const input = page.getByPlaceholder('DELETE');
      const submitBtn = page.getByRole('button', { name: /Permanently delete account/i });
      await input.fill('delete');
      await expect(submitBtn).toBeDisabled();

      // Exact DELETE confirmation submits & logs out
      await input.fill('DELETE');
      await expect(submitBtn).toBeEnabled();
      await submitBtn.click();
      await expect(page.getByRole('status').filter({ hasText: /deletion request was submitted/i })).toBeVisible({ timeout: 20_000 });
      await auditor.capture(page, '06-deletion', 'deletion-submitted');
    } finally {
      await guest.close();
    }

    // Wait for processAccountDeletionJob worker to finish all 6 phases
    let finalJob: Record<string, unknown> | undefined;
    await waitForCondition(async () => {
      finalJob = (await db.doc(`accountDeletionJobs/${uid}`).get()).data();
      return finalJob?.status === 'complete';
    }, 90_000, 1000, `accountDeletionJobs/${uid} completion`);
    expect(finalJob?.phase).toBe('complete');

    // 1. Auth deletion check
    await expect(auth.getUser(uid)).rejects.toMatchObject({ code: 'auth/user-not-found' });

    // 2. Firestore owned/private cleanup check
    const mustBeGone = [
      `privateUserData/${uid}`,
      `userContacts/${uid}`,
      `publicProfiles/${uid}`,
      `discoveryPeopleV2/${uid}`,
      `listings/${listingId}`,
      `publicListings/${listingId}`,
      `discoveryPlacesV2/${listingId}`,
      `listingRevisions/${listingId}`,
      `connections/${connId}`,
      `acceptedPairs/${uid}_${AP.OWNER_A.uid}`,
      `acceptedPairs/${AP.OWNER_A.uid}_${uid}`,
      `notifications/del_notif_${uid}`,
      `verifications/${uid}`,
      `ownerVerifications/${uid}`,
      `accountExports/${uid}`,
      `reports/del_report_${uid}`,
      `reviews/del_review_${uid}`,
      `supportTickets/del_ticket_${uid}`,
    ];
    for (const p of mustBeGone) {
      const snap = await db.doc(p).get();
      if (snap.exists) {
        auditor.recordAssertionIssue('deletion-firestore-cleanup', p, `Expected ${p} to be deleted after account deletion`, 'critical');
      }
    }

    // Tombstone barrier remains on users/{uid}
    const tombstone = (await db.doc(`users/${uid}`).get()).data();
    expect(tombstone?.status).toBe('deleted');
    expect(tombstone?.name).toBe('Deleted member');

    // 3. Shared chat retained & anonymized (D17)
    const chatData = (await db.doc(`chatRooms/${chatId}`).get()).data();
    expect(chatData).toBeTruthy();
    expect(chatData?.unlocked).toBe(false);
    expect(chatData?.deletedParticipants).toContain(uid);
    const msgData = (await db.doc(`chatRooms/${chatId}/messages/del_msg_1`).get()).data();
    expect(msgData?.senderName).toBe('Deleted member');
    expect(msgData?.deletedSender).toBe(true);
    expect(msgData?.senderEmail).toBeUndefined();

    // 4. Storage cleanup check
    const storagePaths = [
      `profiles/${uid}/avatar.png`,
      `verificationDocs/${uid}/id.png`,
      `listings/${listingId}/photo.png`,
      `accountExports/${uid}/fixture/export_fixture.ndjson.gz`,
    ];
    for (const sp of storagePaths) {
      const [exists] = await bucket.file(sp).exists();
      if (exists) {
        auditor.recordAssertionIssue('deletion-storage-cleanup', sp, `Expected Storage object ${sp} to be purged`, 'critical');
      }
    }

    // 5. Discovery disappearance check via readDiscoveryV2
    const seekerToken = await signInRestToken(AP.SEEKER_A.email, AUDIT_PASSWORD);
    const placesRes = await callFunction('readDiscoveryV2', { action: 'place', id: listingId }, seekerToken);
    expect(placesRes.status).toBe(404);
    const personRes = await callFunction('readDiscoveryV2', { action: 'person', id: uid }, seekerToken);
    expect(personRes.status).toBe(404);

    auditor.finalize();
  });
});
