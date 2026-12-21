const { freshnessDaysFor, DAY_MS } = require('./listingEligibility');
const { PENDING_RELEASE_MS } = require('./connectionService');

function instant(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return Number.isFinite(value?.seconds) ? value.seconds * 1000 : 0;
}

/**
 * Scheduled maintenance jobs — all cursor-paginated (startAfter + limit)
 * to respect Firestore quotas and serverless timeouts.
 */
function createMaintenanceService({ getDb, fieldValue, documentId, now = Date.now, logger = console }) {
  async function cleanupOperationLimits({ pageSize = 200, maxPages = 25 } = {}) {
    const db = getDb();
    const cutoff = new Date(now());
    let deleted = 0;
    let cursor = null;
    for (let page = 0; page < maxPages; page++) {
      let q = db.collection('operationLimits')
        .where('expiresAt', '<=', cutoff)
        .orderBy('expiresAt')
        .limit(pageSize);
      if (cursor) q = q.startAfter(cursor);
      const snap = await q.get();
      if (!snap.docs.length) break;
      const batch = db.batch();
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
        deleted++;
      }
      await batch.commit();
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs.at(-1);
    }
    logger.info?.('cleanup_operation_limits_complete', { deleted });
    return { deleted };
  }

  async function processListingFreshness({ pageSize = 100, maxPages = 25 } = {}) {
    const db = getDb();
    const nowMs = now();
    let reminded = 0;
    let paused = 0;
    let cursor = null;

    for (let page = 0; page < maxPages; page++) {
      let q = db.collection('listings')
        .where('status', '==', 'active')
        .orderBy(documentId)
        .limit(pageSize);
      if (cursor) q = q.startAfter(cursor);
      const snap = await q.get();
      if (!snap.docs.length) break;
      const batch = db.batch();
      let writes = 0;
      for (const docSnap of snap.docs) {
        const listing = docSnap.data() || {};
        if (listing.isDeleted || !listing.ownerId) continue;
        const anchor = instant(listing.lastConfirmedAt) || instant(listing.updatedAt) || instant(listing.createdAt);
        if (!anchor) continue;
        const ageDays = (nowMs - anchor) / DAY_MS;
        const { staleDays, expireDays } = freshnessDaysFor(listing);

        if (ageDays >= expireDays) {
          batch.update(docSnap.ref, {
            status: 'paused',
            pausedReason: 'stale_unconfirmed',
            autoPausedAt: fieldValue.serverTimestamp(),
            updatedAt: fieldValue.serverTimestamp(),
          });
          batch.set(db.doc(`notifications/freshness_pause_${docSnap.id}_${Math.floor(anchor / DAY_MS)}`), {
            userId: listing.ownerId,
            type: 'freshness_reminder',
            listingId: docSnap.id,
            title: 'Listing paused — confirm availability',
            description: `Your listing "${String(listing.title || 'Room listing').slice(0, 80)}" was paused after ${expireDays} days without confirmation. Tap to confirm it is still available.`,
            actionUrl: '/listings',
            read: false,
            createdAt: fieldValue.serverTimestamp(),
          });
          paused++;
          writes += 2;
        } else if (ageDays >= staleDays) {
          const notifId = `freshness_remind_${docSnap.id}_${Math.floor(anchor / DAY_MS)}`;
          batch.set(db.doc(`notifications/${notifId}`), {
            userId: listing.ownerId,
            type: 'freshness_reminder',
            listingId: docSnap.id,
            title: 'Confirm your listing is still available',
            description: `Your listing "${String(listing.title || 'Room listing').slice(0, 80)}" will pause soon unless confirmed. One tap keeps it active.`,
            actionUrl: '/listings',
            read: false,
            createdAt: fieldValue.serverTimestamp(),
          });
          reminded++;
          writes += 1;
        }
      }
      if (writes > 0) await batch.commit();
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs.at(-1);
    }

    // Auto-release unanswered pending connection requests older than 48 hours.
    let expiredRequests = 0;
    let reqCursor = null;
    const reqCutoff = new Date(nowMs - PENDING_RELEASE_MS);
    for (let page = 0; page < maxPages; page++) {
      let q = db.collection('connections')
        .where('status', '==', 'pending')
        .where('createdAt', '<=', reqCutoff)
        .orderBy('createdAt')
        .limit(pageSize);
      if (reqCursor) q = q.startAfter(reqCursor);
      const snap = await q.get();
      if (!snap.docs.length) break;
      const batch = db.batch();
      for (const docSnap of snap.docs) {
        batch.update(docSnap.ref, {
          status: 'expired',
          expiredReason: 'no_response_48h',
          updatedAt: fieldValue.serverTimestamp(),
        });
        expiredRequests++;
      }
      await batch.commit();
      if (snap.docs.length < pageSize) break;
      reqCursor = snap.docs.at(-1);
    }

    logger.info?.('process_listing_freshness_complete', { reminded, paused, expiredRequests });
    return { reminded, paused, expiredRequests };
  }

  return { cleanupOperationLimits, processListingFreshness };
}

module.exports = { createMaintenanceService };
