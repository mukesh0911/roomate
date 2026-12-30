const { instant, freshnessDaysFor, DAY_MS } = require('./listingEligibility');
const { PENDING_RELEASE_MS } = require('./connectionService');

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
      // Recheck the query on contention with a renewal or a recipient decision.
      const snap = await db.runTransaction(async tx => {
        const page = await tx.get(q);
        for (const row of page.docs) {
          tx.delete(row.ref);
        }
        return page;
      });
      deleted += snap.docs.length;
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
    // Continue beyond the first 2,500 homes on the next scheduled run.
    const checkpoint = db.doc('maintenanceCursors/listingFreshness');
    const saved = (await checkpoint.get()).data()?.after;
    let cursor = typeof saved === 'string' && !saved.includes('/') ? saved : null;
    for (let page = 0; page < maxPages; page++) {
      let q = db.collection('listings').where('status', '==', 'active').orderBy(documentId).limit(pageSize);
      if (cursor) q = q.startAfter(cursor);
      const result = await db.runTransaction(async tx => {
        const snap = await tx.get(q);
        const actions = [];
        for (const row of snap.docs) {
          const listing = row.data();
          if (listing.isDeleted || !listing.ownerId) continue;
          const anchor = instant(listing.lastConfirmedAt) || instant(listing.updatedAt) || instant(listing.createdAt);
          if (!anchor) continue;
          const { staleDays, expireDays } = freshnessDaysFor(listing);
          const age = (nowMs - anchor) / DAY_MS;
          if (age < staleDays) continue;
          const pause = age >= expireDays;
          const key = 'freshness_' + (pause ? 'pause_' : 'remind_') + row.id + '_' + Math.floor(anchor / DAY_MS);
          actions.push({ row, listing, pause, expireDays, ref: db.doc('notifications/' + key) });
        }
        const previous = actions.length ? await tx.getAll(...actions.map(action => action.ref)) : [];
        let reminders = 0, pauses = 0;
        for (const [index, action] of actions.entries()) {
          const { row, listing, pause, expireDays, ref } = action;
          if (pause) {
            tx.update(row.ref, {
              status: 'paused', pausedReason: 'stale_unconfirmed',
              autoPausedAt: fieldValue.serverTimestamp(), updatedAt: fieldValue.serverTimestamp(),
            });
            pauses++;
          }
          if (previous[index].exists) continue;
          const title = String(listing.title || 'Room listing').slice(0, 80);
          tx.create(ref, {
            userId: listing.ownerId, type: 'freshness_reminder', listingId: row.id,
            title: pause ? 'Listing paused — confirm availability' : 'Confirm your listing is still available',
            description: pause
              ? `Your listing "${title}" was paused after ${expireDays} days without confirmation. Review it in My Listings.`
              : `Your listing "${title}" will pause soon unless confirmed. One tap keeps it active.`,
            actionUrl: '/listings', read: false, createdAt: fieldValue.serverTimestamp(),
          });
          if (!pause) reminders++;
        }
        const after = snap.docs.length === pageSize ? snap.docs.at(-1).id : null;
        if (!after || page === maxPages - 1) tx.set(checkpoint, { after });
        return { after, reminders, pauses };
      });
      reminded += result.reminders;
      paused += result.pauses;
      cursor = result.after;
      if (!cursor) break;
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
      // Recheck the query on contention with a renewal or a recipient decision.
      const snap = await db.runTransaction(async tx => {
        const page = await tx.get(q);
        for (const row of page.docs) {
          tx.update(row.ref, {
            status: 'expired', expiredReason: 'no_response_48h', updatedAt: fieldValue.serverTimestamp(),
          });
        }
        return page;
      });
      expiredRequests += snap.docs.length;
      if (snap.docs.length < pageSize) break;
      reqCursor = snap.docs.at(-1);
    }

    logger.info?.('process_listing_freshness_complete', { reminded, paused, expiredRequests });
    return { reminded, paused, expiredRequests };
  }

  return { cleanupOperationLimits, processListingFreshness };
}

module.exports = { createMaintenanceService };
