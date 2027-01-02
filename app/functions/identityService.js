const crypto = require('node:crypto');

const ALLOWED_METHODS = new Set(['masked_aadhaar', 'driving_license', 'voter_id', 'passport']);
const REJECTED_RAW_AADHAAR = new Set(['aadhaar', 'full_aadhaar', 'unmasked_aadhaar', 'aadhaar_full']);

function createIdentityService({ getDb, getBucket, fieldValue, HttpsError }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };

  async function review(request) {
    const uid = request.auth?.uid, t = request.auth?.token || {}, d = request.data || {};
    if (!uid || !t.email || t.email_verified !== true) fail('permission-denied', 'Verified identity reviewer required.');
    const docPath = typeof d.documentPath === 'string' ? d.documentPath : '';
    const isFileBacked = docPath.startsWith(`verificationDocs/${d.userId}/`);
    if (typeof d.userId !== 'string' || !/^[^/\s]{1,128}$/.test(d.userId)) fail('invalid-argument', 'Open the current private submission.');
    if (uid === d.userId) fail('permission-denied', 'A different reviewer must decide this submission.');
    if ((!isFileBacked && (d.approve || docPath !== '')) || (isFileBacked && !/^verificationDocs\/[^/]+\/[^/]+$/.test(docPath))) fail('invalid-argument', 'Open the current private submission.');
    if (typeof d.approve !== 'boolean' || typeof d.note !== 'string' || d.note.length > 2000 || (!d.approve && !d.note.trim())) {
      fail('invalid-argument', 'Record a valid review decision and note.');
    }
    const db = getDb(), reviewId = crypto.randomUUID();
    await db.runTransaction(async tx => {
      const source = db.doc(`verifications/${d.userId}`), owner = db.doc(`users/${d.userId}`);
      const [staff, snap, person, previousJob] = await Promise.all([
        tx.get(db.doc(`admins/${t.email.toLowerCase()}`)),
        tx.get(source),
        tx.get(owner),
        tx.get(db.doc(`identityReviewJobs/${d.userId}`)),
      ]);
      const g = staff.data(), v = snap.data();
      if (!g || g.active === false || g.enabled === false || !['admin', 'superadmin'].includes(g.role || 'admin')) {
        fail('permission-denied', 'Identity review capability required.');
      }
      if (!v || v.status !== 'PENDING' || (v.documentPath || '') !== docPath || !person.exists) {
        fail('failed-precondition', 'This submission changed. Reopen it before reviewing.');
      }
      const prior = previousJob.data();
      if (prior?.documentPath && !prior.documentDeleted) {
        fail('failed-precondition', 'The previous document is still being removed. Please retry shortly.');
      }
      const method = String(v.documentType || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (d.approve && REJECTED_RAW_AADHAAR.has(method)) {
        fail('failed-precondition', 'Raw unmasked Aadhaar is not permitted. Reject and ask for Masked Aadhaar or another accepted ID.');
      }
      if (d.approve && method && !ALLOWED_METHODS.has(method)) {
        fail('failed-precondition', 'Use a supported identity document for approval.');
      }
      const normalizedMethod = ALLOWED_METHODS.has(method) ? method : (method || 'manual_review');
      const status = d.approve ? 'APPROVED' : 'REJECTED';
      const reviewRecord = {
        status,
        verified: d.approve,
        method: normalizedMethod,
        reviewedBy: t.email,
        reviewedAt: fieldValue.serverTimestamp(),
        reviewNote: d.note.trim(),
        reviewId,
        updatedAt: fieldValue.serverTimestamp(),
      };
      // Keep only verification metadata on the record; queue file deletion in the durable job.
      tx.update(source, reviewRecord);
      tx.set(db.doc(`ownerVerifications/${d.userId}`), {
        ...reviewRecord,
        userId: d.userId,
      }, { merge: true });
      tx.update(owner, {
        isVerified: d.approve,
        verificationLevel: d.approve ? 2 : 0,
        verificationMethod: d.approve ? normalizedMethod : null,
        updatedAt: fieldValue.serverTimestamp(),
      });
      tx.set(db.doc(`identityReviewAudit/${reviewId}`), {
        status,
        verified: d.approve,
        method: normalizedMethod,
        reviewedBy: t.email,
        reviewedAt: fieldValue.serverTimestamp(),
        reviewNote: d.note.trim(),
        reviewId,
        userId: d.userId,
        actorId: uid,
        documentDeletionPending: Boolean(docPath),
      });
      tx.set(db.doc(`identityReviewJobs/${d.userId}`), {
        reviewId,
        approved: d.approve,
        documentPath: docPath || null,
        documentDeleted: !docPath,
        status: 'queued',
        cursor: null,
      });
      tx.set(db.doc(`notifications/identity_${reviewId}`), {
        userId: d.userId,
        actorId: uid,
        type: 'verification',
        title: d.approve ? 'Identity review approved' : 'Identity review rejected',
        description: d.note.trim(),
        read: false,
        createdAt: fieldValue.serverTimestamp(),
      });
    });
    return { reviewId };
  }

  async function process(uid) {
    const db = getDb(), ref = db.doc(`identityReviewJobs/${uid}`);
    // First, purge uploaded ID image from Firebase Storage immediately after approval or rejection.
    // Retries remain idempotent because ignoreNotFound is enabled and job tracks documentDeleted.
    let jobSnap = await ref.get();
    let jData = jobSnap.data();
    if (jData && jData.status !== 'complete' && jData.documentPath && !jData.documentDeleted) {
      const path = jData.documentPath;
      if (typeof path !== 'string' || !path.startsWith(`verificationDocs/${uid}/`) || path.split('/').length !== 3) {
        fail('failed-precondition', 'Check the private verification document path.');
      }
      const bucket = getBucket?.();
      if (typeof bucket?.file !== 'function') fail('unavailable', 'Document storage unavailable.');
      await bucket.file(path).delete({ ignoreNotFound: true });
      // The applicant can resubmit while deletion is in flight. A late job
      // may only clear its own file and must never recreate a deleted record.
      await db.runTransaction(async tx => {
        const docs = [db.doc(`verifications/${uid}`), db.doc(`ownerVerifications/${uid}`)];
        const [current, ...records] = await Promise.all([tx.get(ref), ...docs.map(doc => tx.get(doc))]);
        if (current.data()?.reviewId !== jData.reviewId || current.data()?.documentPath !== path) return;
        tx.update(ref, { documentDeleted: true, documentPath: null });
        const delTs = fieldValue.serverTimestamp();
        records.forEach((record, index) => {
          const value = record.data();
          if (value?.reviewId !== jData.reviewId || value.documentPath !== path) return;
          tx.update(docs[index], {documentPath: '', documentDeleted: true, documentDeletedAt: delTs, updatedAt: delTs});
        });
      });
    }

    // Then advance one bounded transaction propagating ownerVerified across listings.
    return db.runTransaction(async tx => {
      const [job, identity] = await Promise.all([tx.get(ref), tx.get(db.doc(`verifications/${uid}`))]);
      const j = job.data();
      if (!j || j.status === 'complete' || j.reviewId !== jData?.reviewId || (j.documentPath && !j.documentDeleted)) return;
      if (identity.data()?.reviewId !== j.reviewId) {
        tx.update(ref, { status: 'complete' });
        return;
      }
      let q = db.collection('listings').where('ownerId', '==', uid).orderBy('__name__').limit(100);
      if (j.cursor) q = q.startAfter(j.cursor);
      const rows = await tx.get(q);
      for (const row of rows.docs) {
        const p = row.data();
        tx.update(row.ref, {
          ownerVerified: j.approved,
          isOwnerVerified: j.approved,
          lastConfirmedAt: p.lastConfirmedAt || p.updatedAt || p.createdAt || fieldValue.serverTimestamp(),
          updatedAt: fieldValue.serverTimestamp(),
        });
      }
      tx.update(ref, {
        cursor: rows.docs.at(-1)?.id || j.cursor,
        status: rows.size < 100 ? 'complete' : 'queued',
      });
    });
  }

  return { review, process };
}

module.exports = { createIdentityService, ALLOWED_METHODS, REJECTED_RAW_AADHAAR };
