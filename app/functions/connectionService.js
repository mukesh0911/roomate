const {changeGrant} = require('./listingGrants');
const { publishedFor, residentListings } = require('./listingEligibility');
const { assertOperation } = require('./releasePolicy');
const active = u => !!u && (u.status || 'active') === 'active';
const { resolveUserHousingIntent } = require('./sharedUserIntent');
const ms = v => v?.toMillis?.() || (v?.seconds ? v.seconds * 1000 : 0);

const MONTHLY_REQUEST_LIMIT = 15;
const DAILY_REQUEST_LIMIT = 3;
const PENDING_RELEASE_MS = 48 * 60 * 60 * 1000;

function monthWindow(now) {
  const d = new Date(now);
  return {
    period: d.toISOString().slice(0, 7),
    dayKey: d.toISOString().slice(0, 10),
    renewsAt: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1),
    dailyRenewsAt: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1),
  };
}

/**
 * Reconcile pending request entries against the 48-hour auto-release rule.
 * Unanswered pending requests older than 48h release their monthly slot;
 * accepted requests, explicit declines, and fresh pending requests remain counted.
 */
function reconcileLedger(ledgerData, window, nowMs) {
  const rawUsed = ledgerData?.used || 0;
  const rawPending = Array.isArray(ledgerData?.pendingEntries) ? ledgerData.pendingEntries : [];
  const activePending = [];
  const releasedRecipients = new Set();
  for (const entry of rawPending) {
    if (!entry || !entry.connectionId) continue;
    const createdAtMs = Number(entry.createdAtMs || 0);
    if (createdAtMs > 0 && nowMs - createdAtMs >= PENDING_RELEASE_MS) {
      if (entry.recipientId) releasedRecipients.add(entry.recipientId);
    } else {
      activePending.push(entry);
    }
  }
  // Slots are per recipient across listing and person requests.
  for (const entry of activePending) releasedRecipients.delete(entry.recipientId);
  const effectiveUsed = Math.max(0, rawUsed - releasedRecipients.size);
  const dailyList = Array.isArray(ledgerData?.dailyRecipients?.[window.dayKey])
    ? ledgerData.dailyRecipients[window.dayKey]
    : [];
  const activeDailySet = new Set(dailyList.filter(id => !releasedRecipients.has(id)));
  return {
    rawUsed,
    effectiveUsed,
    activePending,
    releasedRecipients,
    activeDailySet,
    rawRecipients: Array.isArray(ledgerData?.recipients) ? ledgerData.recipients : [],
  };
}

function createConnectionService({ getDb, fieldValue, HttpsError, now = Date.now }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const validId = v => typeof v === 'string' && /^[^/\s]{1,128}$/.test(v) && v !== '.' && v !== '..';
  const quotaRef = (db, uid, period) => db.doc(`requestAllowances/${uid}/months/${period}`);

  async function getRequestAllowance(request) {
    const uid = request.auth?.uid;
    if (!uid) fail('unauthenticated', 'Sign in to view your allowance.');
    const db = getDb(), nowMs = now(), window = monthWindow(nowMs);
    const [me, ledger] = await Promise.all([db.doc(`users/${uid}`).get(), quotaRef(db, uid, window.period).get()]);
    if (!me.exists) fail('failed-precondition', 'Your account is still being prepared. Try again.');
    const reconciled = reconcileLedger(ledger.exists ? ledger.data() : {}, window, nowMs);
    return {
      ...window,
      limit: MONTHLY_REQUEST_LIMIT,
      dailyLimit: DAILY_REQUEST_LIMIT,
      used: reconciled.effectiveUsed,
      usedToday: reconciled.activeDailySet.size,
      remaining: Math.max(0, MONTHLY_REQUEST_LIMIT - reconciled.effectiveUsed),
      dailyRemaining: Math.max(0, DAILY_REQUEST_LIMIT - reconciled.activeDailySet.size),
      releasedCount: reconciled.releasedRecipients.size,
      pendingReleaseHours: 48,
      existingEntitlement: false,
      schemaVersion: 3,
    };
  }

  function checkOffer(place, host, recipient, ownerId, at) {
    if (!place || place.ownerId !== ownerId || place.isLiveInRoom !== true ||
        host.ownerType === 'landlord' || !publishedFor(place, host, at) ||
        recipient.acceptRoomOffers !== true || recipient.roommateDiscoveryEnabled !== true ||
        recipient.roommateDiscoveryConsentVersion !== 1 || !recipient.onboardingComplete ||
        !recipient.housingPreferences?.activeIntents?.some(goal => ['find_room','team_up'].includes(goal))) {
      fail('failed-precondition', 'This room offer is no longer available.');
    }
  }
  async function sendConnectionRequest(request) {
    const uid = request.auth?.uid, data = request.data || {}, target = data.toUserId;
    if (!uid) fail('unauthenticated', 'Sign in to connect.');
    if (!validId(target) || target === uid) fail('invalid-argument', 'Choose another member.');
    if (data.listingId && !validId(data.listingId)) fail('invalid-argument', 'Invalid listing.');
    const purpose = data.purpose ?? (data.listingId ? 'listing_question' : 'introduction');
    if (!(data.listingId ? ['listing_question', 'room_offer'] : ['introduction','look_together']).includes(purpose))
      fail('invalid-argument', 'Choose a valid request type.');
    const note = typeof data.note === 'string' ? data.note.trim() : '';
    if (note.length < 2 || note.length > 2000) fail('invalid-argument', 'Add an introduction between 2 and 2,000 characters.');
    const db = getDb(), connection = db.collection('connections').doc();
    const ownLock = db.doc(`connectionPairs/${uid}___${target}`), reverseLock = db.doc(`connectionPairs/${target}___${uid}`);
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'requests', HttpsError);
      const nowMs = now();
      const window = monthWindow(nowMs), allowance = quotaRef(db, uid, window.period);
      // Pair locks protect against new requests in either direction. Discover IDs
      // outside the transaction to avoid locking unrelated collection scans, then
      // read each decision and quota input transactionally, including on retries.
      const [aSnap, bSnap, ledger, listing] = await Promise.all([
        tx.get(db.doc(`users/${uid}`)), tx.get(db.doc(`users/${target}`)),
        tx.get(allowance), data.listingId ? tx.get(db.doc(`listings/${data.listingId}`)) : null,
        tx.get(ownLock), tx.get(reverseLock),
      ]);
      const a = aSnap.data(), b = bSnap.data();
      if (!active(a) || !active(b) || (a.blockedUserIds || []).includes(target) || (b.blockedUserIds || []).includes(uid)) fail('permission-denied', 'Communication is unavailable.');
      const ledgerData = ledger.exists ? ledger.data() : {};
      const reconciled = reconcileLedger(ledgerData, window, nowMs);
      const stillCountedRecipients = reconciled.rawRecipients.filter(id => !reconciled.releasedRecipients.has(id));
      // Only quota reconciliation needs contacts across other listings.
      const needQuotaHistory = reconciled.effectiveUsed > 0 && !stillCountedRecipients.includes(target);
      const historyFor = async (from, to) => {
        const allListings = from === uid && needQuotaHistory;
        let query = db.collection('connections').where('fromUserId', '==', from).where('toUserId', '==', to);
        if (!allListings && data.listingId) query = query.where('listingId', '==', data.listingId);
        // Legacy person requests may omit listingId entirely.
        const refs = (await query.select('listingId').get()).docs
          .filter(doc => allListings || (doc.get('listingId') || '') === (data.listingId || ''))
          .map(doc => doc.ref);
        const docs = refs.length ? await tx.getAll(...refs) : [];
        return { docs: docs.filter(doc => doc.exists && doc.data().fromUserId === from && doc.data().toUserId === to) };
      };
      const [forward, reverse] = await Promise.all([historyFor(uid, target), historyFor(target, uid)]);
      const fresh = d => {
        const sender = d.fromUserId === uid ? a : b, recipient = d.toUserId === target ? b : a;
        const created = ms(d.createdAt);
        return created >= ms(sender.communicationRevokedAt?.[d.toUserId]) && created >= ms(recipient.communicationRevokedAt?.[d.fromUserId])
          && (d.listingId || (created >= ms(sender.personCommunicationRevokedAt?.[d.toUserId]) && created >= ms(recipient.personCommunicationRevokedAt?.[d.fromUserId])));
      };
      const history = [...forward.docs, ...reverse.docs].sort((a, b) => ms(b.data().createdAt) - ms(a.data().createdAt));
      const current = history.find(s => (s.data().listingId || '') === (data.listingId || '') && ['accepted', 'pending'].includes(s.data().status) && fresh(s.data()));
      if (current?.data().status === 'accepted') return { connectionId: current.id, status: current.data().status, reused: true, schemaVersion: 2 };
      const senderCity = a.city?.trim() || (Array.isArray(a.housingPreferences?.preferredCities) ? a.housingPreferences.preferredCities.find(c => typeof c === 'string' && c.trim()) : '');
      const senderLocs = (Array.isArray(a.localities) && a.localities.filter(l => typeof l === 'string' && l.trim())) || [];
      const senderPrefLocs = (Array.isArray(a.housingPreferences?.preferredLocalities) && a.housingPreferences.preferredLocalities.filter(l => typeof l === 'string' && l.trim())) || [];
      const senderHasLocality = senderLocs.length > 0 || senderPrefLocs.length > 0 || (typeof a.locality === 'string' && a.locality.trim().length > 0);
      if (!a.name?.trim() || !senderCity || !senderHasLocality) fail('failed-precondition', 'Add your name, city and locality before sending an introduction.');
      if (history.some(s => s.data().fromUserId === uid && s.data().status === 'rejected' && (s.data().listingId || '') === (data.listingId || ''))) fail('failed-precondition', 'This member declined your request. They can start a new request if they wish.');
      if (purpose === 'room_offer') {
        checkOffer(listing?.data(), a, b, uid, nowMs);
      } else if (data.listingId) {
        const p = listing?.data();
        if (!publishedFor(p, b, nowMs) || p.ownerId !== target) fail('failed-precondition', 'This listing is no longer available.');
      } else {
        // Resolve the same home as discovery within this transaction, including
        // an explicit selection beyond the first page of the owner's listings.
        const inventory = await residentListings(db, target, b, tx);
        const validInventory = inventory.filter(p => publishedFor(p, b, nowMs));
        const resolvedRecipient = resolveUserHousingIntent({ ...b, uid: target }, validInventory, { allowFindRoomSeekers: false });
        if (purpose === 'look_together' && !resolvedRecipient.isTeamUpSeeker)
          fail('failed-precondition', 'This member is no longer looking together.');
        const recCity = b.city?.trim() || (Array.isArray(b.housingPreferences?.preferredCities) ? b.housingPreferences.preferredCities.find(c => typeof c === 'string' && c.trim()) : '') || (validInventory[0]?.city || '').trim();
        const recHasLoc = Boolean((Array.isArray(b.localities) && b.localities.length) || (Array.isArray(b.housingPreferences?.preferredLocalities) && b.housingPreferences.preferredLocalities.length) || (typeof b.locality === 'string' && b.locality.trim().length > 0) || resolvedRecipient.isLiveInHost);
        if (b.role === 'admin' || b.isAdmin === true || b.roommateDiscoveryConsentVersion !== 1 || b.roommateDiscoveryEnabled !== true || !b.name?.trim() || !recCity || !recHasLoc || !resolvedRecipient.isDiscoveryEligible) {
          fail('permission-denied', 'This member is not accepting discovery requests.');
        }
      }
      if (current) return {
        connectionId: current.id, status: 'pending', reused: true, schemaVersion: 2,
        incoming: current.data().toUserId === uid, purpose: current.data().purpose || null,
      };
      const counted = stillCountedRecipients.includes(target) || (reconciled.effectiveUsed > 0 && forward.docs.some(s => {
        const c = s.data();
        const createdMs = ms(c.createdAt);
        const expiredPending = c.status === 'pending' && createdMs > 0 && nowMs - createdMs >= PENDING_RELEASE_MS;
        return c.schemaVersion === 2 && !expiredPending && createdMs > 0 && monthWindow(createdMs).period === window.period;
      }));
      if (!counted && reconciled.effectiveUsed >= MONTHLY_REQUEST_LIMIT) {
        fail('resource-exhausted', `Your ${MONTHLY_REQUEST_LIMIT} monthly requests are used. Your allowance renews ${new Date(window.renewsAt).toISOString()}. Unanswered requests refund after 48 hours.`);
      }
      const countedToday = reconciled.activeDailySet.has(target);
      if (!countedToday && reconciled.activeDailySet.size >= DAILY_REQUEST_LIMIT) {
        fail('resource-exhausted', `Daily limit of ${DAILY_REQUEST_LIMIT} new introductions reached. Try again after ${new Date(window.dailyRenewsAt).toISOString()}.`);
      }
      const senderSummaryLocs = senderLocs.length ? senderLocs : (senderPrefLocs.length ? senderPrefLocs : (typeof a.locality === 'string' && a.locality.trim() ? [a.locality.trim()] : []));
      const cleanMoveIn = typeof data.moveIn === 'string' ? data.moveIn.trim().slice(0, 64) : '';
      const cleanScreeningAnswers = {};
      if (data.screeningAnswers && typeof data.screeningAnswers === 'object' && !Array.isArray(data.screeningAnswers)) {
        for (const [k, v] of Object.entries(data.screeningAnswers).slice(0, 10)) {
          if (typeof k === 'string' && k.trim() && typeof v === 'string' && v.trim()) {
            cleanScreeningAnswers[k.trim().slice(0, 240)] = v.trim().slice(0, 2000);
          }
        }
      }
      tx.set(connection, {
        fromUserId: uid,
        toUserId: target,
        status: 'pending',
        purpose,
        note,
        ...(cleanMoveIn ? { moveIn: cleanMoveIn } : {}),
        ...(Object.keys(cleanScreeningAnswers).length ? { screeningAnswers: cleanScreeningAnswers } : {}),
        senderSummary: { name: a.name, city: senderCity, localities: senderSummaryLocs.slice(0, 3), profession: String(a.profession || '').slice(0, 64) },
        ...(data.listingId ? { listingId: data.listingId } : {}),
        createdAt: fieldValue.serverTimestamp(),
        updatedAt: fieldValue.serverTimestamp(),
        expiresAt: new Date(nowMs + PENDING_RELEASE_MS),
        schemaVersion: 2,
      });
      const lock = { participants: [uid, target], connectionId: connection.id };
      tx.set(ownLock, lock);
      tx.set(reverseLock, lock);
      const nextRecipients = [...new Set([...stillCountedRecipients, target])];
      // An answered introduction permanently counts for this month.
      const refundable = !counted || reconciled.activePending.some(e => e.recipientId === target);
      const nextPending = [
        ...reconciled.activePending.filter(e => e.connectionId !== connection.id),
        ...(refundable ? [{ connectionId: connection.id, recipientId: target, createdAtMs: nowMs }] : []),
      ];
      const nextDaily = { ...(ledgerData.dailyRecipients || {}) };
      nextDaily[window.dayKey] = [...new Set([...reconciled.activeDailySet, target])];
      tx.set(allowance, {
        used: counted ? reconciled.effectiveUsed : reconciled.effectiveUsed + 1,
        recipients: nextRecipients,
        pendingEntries: nextPending,
        dailyRecipients: nextDaily,
        period: window.period,
        updatedAt: fieldValue.serverTimestamp(),
      }, { merge: true });
      tx.set(db.doc(`notifications/${connection.id}_pending`), {
        userId: target,
        actorId: uid,
        connectionId: connection.id,
        type: 'connect',
        purpose,
        title: purpose === 'room_offer' ? 'New room offer' : purpose === 'listing_question' ? 'New listing enquiry' : purpose === 'look_together' ? 'Request to look together' : 'New Connection Request',
        description: note.slice(0, 120),
        ...(data.listingId ? { listingId: data.listingId } : {}),
        read: false,
        createdAt: fieldValue.serverTimestamp(),
      });
      return { connectionId: connection.id, status: 'pending', reused: false, schemaVersion: 2 };
    });
  }

  async function decideConnectionRequest(request) {
    const uid = request.auth?.uid, { connectionId, status } = request.data || {};
    if (!uid) fail('unauthenticated', 'Sign in to respond.');
    if (!validId(connectionId) || !['accepted', 'rejected'].includes(status)) fail('invalid-argument', 'Choose a valid request decision.');
    const db = getDb(), ref = db.doc(`connections/${connectionId}`);
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'requests', HttpsError);
      const snap = await tx.get(ref);
      if (!snap.exists || snap.data().toUserId !== uid) fail('permission-denied', 'Only the recipient can decide this request.');
      const c = snap.data(), peer = c.fromUserId;
      const created = ms(c.createdAt);
      const senderPeriod = created > 0 ? monthWindow(created).period : monthWindow(now()).period;
      const senderAllowanceRef = quotaRef(db, peer, senderPeriod);
      const pendingRef = db.doc('notifications/' + connectionId + '_pending');
      const [aSnap, bSnap, index, senderAllowanceSnap, pending] = await Promise.all([
        tx.get(db.doc(`users/${peer}`)),
        tx.get(db.doc(`users/${uid}`)),
        tx.get(db.doc(`conversationPairs/${peer}___${uid}`)),
        tx.get(senderAllowanceRef),
        tx.get(pendingRef),
      ]);
      const a = aSnap.data(), b = bSnap.data();
      if (!active(a) || !active(b) || (a.blockedUserIds || []).includes(uid) || (b.blockedUserIds || []).includes(peer)) fail('permission-denied', 'Communication is unavailable.');
      if (status === 'accepted' && (created < ms(a.communicationRevokedAt?.[uid]) || created < ms(b.communicationRevokedAt?.[peer])
        || (!c.listingId && (created < ms(a.personCommunicationRevokedAt?.[uid]) || created < ms(b.personCommunicationRevokedAt?.[peer]))))) fail('failed-precondition', 'Fresh consent is required after a block or disconnect.');
      if (![status, 'pending'].includes(c.status)) fail('failed-precondition', 'This request is no longer pending.');
      let room;
      if (status === 'accepted') {
        const pair = r => r.exists && Array.isArray(r.data().participants) && r.data().participants.length === 2 && r.data().participants.includes(peer) && r.data().participants.includes(uid);
        if (index.exists) {
          const key = index.data().roomId;
          if (typeof key === 'string' && key && !key.includes('/') && key !== '.' && key !== '..') room = await tx.get(db.doc('chatRooms/' + key));
          if (!room || !pair(room)) fail('failed-precondition', 'Conversation index needs repair. Contact support.');
        } else {
          // The pair index above serializes creation. Only legacy chats need discovery.
          const rooms = await db.collection('chatRooms').where('participants', 'in', [[peer, uid], [uid, peer]]).select().get();
          const candidate = rooms.docs.sort((a, b) => a.id.localeCompare(b.id))[0];
          if (candidate) {
            room = await tx.get(candidate.ref);
            if (!pair(room)) fail('failed-precondition', 'Conversation index needs repair. Contact support.');
          }
        }
      }
      const roomId = room?.id || [peer, uid].sort().join('___');
      if (!room && status === 'accepted' && (await tx.get(db.doc('chatRooms/' + roomId))).exists) {
        fail('failed-precondition', 'Conversation index needs repair. Contact support.');
      }
      if (c.status === status) return { status, roomId: status === 'accepted' ? roomId : '', reused: true };
      if (status === 'accepted') {
        if (c.listingId) {
          const p = (await tx.get(db.doc('listings/' + c.listingId))).data();
          if (c.purpose === 'room_offer') checkOffer(p, a, b, peer, now());
          else if (!publishedFor(p, b, now()) || p.ownerId !== uid) fail('failed-precondition', 'This listing is no longer available.');
        } else {
          if (b.roommateDiscoveryConsentVersion !== 1 || !b.roommateDiscoveryEnabled)
            fail('failed-precondition', 'Confirm your Roommates visibility first.');
          if (c.purpose === 'look_together' && !resolveUserHousingIntent({...b, uid}, []).isTeamUpSeeker)
            fail('failed-precondition', 'Review your Team Up preferences first.');
        }
      }
      const previous = status === 'accepted' && c.listingId
        ? await tx.get(db.doc('listingPairs/' + peer + '_' + uid)) : null;
      tx.update(ref, { status, updatedAt: fieldValue.serverTimestamp() });
      // A decision from any surface resolves the original recipient alert.
      const alert = pending.data();
      if (alert?.userId === uid && alert.connectionId === connectionId && alert.read === false) {
        tx.update(pendingRef, { read: true, readAt: fieldValue.serverTimestamp() });
      }
      // Answering any introduction settles this recipient's shared monthly slot.
      if (senderAllowanceSnap?.exists && Array.isArray(senderAllowanceSnap.data()?.pendingEntries)) {
        const remainingPending = senderAllowanceSnap.data().pendingEntries.filter(e => e && e.connectionId !== connectionId && e.recipientId !== uid);
        tx.update(senderAllowanceRef, { pendingEntries: remainingPending, updatedAt: fieldValue.serverTimestamp() });
      }
      if (status === 'accepted') {
        const registry = c.listingId ? 'listingPairs' : 'acceptedPairs';
        for (const [user1, user2] of [[peer, uid], [uid, peer]]) tx.set(db.doc(`${registry}/${user1}_${user2}`), {
          user1, user2, ...(c.listingId ? changeGrant(previous.data(), {listingId:c.listingId, connectionId}) : {connectionId}), createdAt: fieldValue.serverTimestamp(),
        });
        const introNote = typeof c.note === 'string' ? c.note.trim() : '';
        tx.set(db.doc(`chatRooms/${roomId}`), {
          ...(!room ? { participants: [peer, uid], createdAt: fieldValue.serverTimestamp(), lastMessage: introNote.slice(0, 200), ...(introNote ? { lastMessageAt: fieldValue.serverTimestamp() } : {}), unreadBy: {} } : {}),
          unlocked: true, inboxBucketByUser: { [peer]: 'chats', [uid]: 'chats' }, updatedAt: fieldValue.serverTimestamp(),
          ...(c.listingId ? { listingContexts: fieldValue.arrayUnion(c.listingId) } : {}),
        }, { merge: true });
        if (!room && introNote) {
          tx.set(db.doc(`chatRooms/${roomId}/messages/${connectionId}_intro`), {
            senderId: peer,
            content: introNote,
            text: introNote,
            kind: 'text',
            type: 'text',
            createdAt: fieldValue.serverTimestamp(),
          });
        }
        for (const key of [`${peer}___${uid}`, `${uid}___${peer}`]) tx.set(db.doc(`conversationPairs/${key}`), { participants: [peer, uid], roomId });
      }
      tx.set(db.doc(`notifications/${connectionId}_${status}`), {
        userId: peer,
        actorId: uid,
        type: 'connect',
        connectionId,
        title: status === 'accepted' ? 'Communication accepted' : 'Request declined',
        description: status === 'accepted' ? 'You can now message each other.' : 'Your request was declined.',
        ...(status === 'accepted' ? { roomId, inboxBox: 'chats', actionUrl: '/messages?box=chats&chat=' + encodeURIComponent(roomId) } : {}),
        read: false,
        createdAt: fieldValue.serverTimestamp(),
      });
      return { status, roomId: status === 'accepted' ? roomId : '', reused: false };
    });
  }

  return { getRequestAllowance, sendConnectionRequest, decideConnectionRequest };
}

module.exports = { createConnectionService, monthWindow, reconcileLedger, MONTHLY_REQUEST_LIMIT, DAILY_REQUEST_LIMIT, PENDING_RELEASE_MS };
