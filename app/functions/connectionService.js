const { isPgFull } = require('./pgInventory');
const { assertOperation } = require('./releasePolicy');
const active = u => !!u && (u.status || 'active') === 'active';
const { resolveUserHousingIntent } = require('./sharedUserIntent');
const ms = v => v?.toMillis?.() || (v?.seconds ? v.seconds * 1000 : 0);
function monthWindow(now) {
  const d = new Date(now);
  return { period: d.toISOString().slice(0, 7), renewsAt: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) };
}
function createConnectionService({ getDb, fieldValue, HttpsError, now = Date.now }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const validId = v => typeof v === 'string' && /^[^/\s]{1,128}$/.test(v) && v !== '.' && v !== '..';
  const quotaRef = (db, uid, period) => db.doc(`requestAllowances/${uid}/months/${period}`);
  async function getRequestAllowance(request) {
    const uid = request.auth?.uid;
    if (!uid) fail('unauthenticated', 'Sign in to view your allowance.');
    const db = getDb(), window = monthWindow(now());
    const [me, ledger] = await Promise.all([db.doc(`users/${uid}`).get(), quotaRef(db, uid, window.period).get()]);
    if (!me.exists) fail('failed-precondition', 'Your account is still being prepared. Try again.');
    const used = ledger.exists ? ledger.data().used || 0 : 0;
    return { ...window, limit: 5, used, remaining: Math.max(0, 5 - used), existingEntitlement: false, schemaVersion: 2 };
  }
  async function sendConnectionRequest(request) {
    const uid = request.auth?.uid, data = request.data || {}, target = data.toUserId;
    if (!uid) fail('unauthenticated', 'Sign in to connect.');
    if (!validId(target) || target === uid) fail('invalid-argument', 'Choose another member.');
    if (data.listingId && !validId(data.listingId)) fail('invalid-argument', 'Invalid listing.');
    const note = typeof data.note === 'string' ? data.note.trim() : '';
    if (note.length < 2 || note.length > 2000) fail('invalid-argument', 'Add an introduction between 2 and 2,000 characters.');
    const db = getDb(), connection = db.collection('connections').doc();
    const ownLock = db.doc(`connectionPairs/${uid}___${target}`), reverseLock = db.doc(`connectionPairs/${target}___${uid}`);
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'requests', HttpsError);
      // Evaluate the current UTC period inside every retry, including a month-boundary retry.
      const window = monthWindow(now()), allowance = quotaRef(db, uid, window.period);
      const [aSnap, bSnap, forward, reverse, ledger, listing] = await Promise.all([
        tx.get(db.doc(`users/${uid}`)), tx.get(db.doc(`users/${target}`)),
        tx.get(db.collection('connections').where('fromUserId', '==', uid).where('toUserId', '==', target)),
        tx.get(db.collection('connections').where('fromUserId', '==', target).where('toUserId', '==', uid)),
        tx.get(allowance), data.listingId ? tx.get(db.doc(`listings/${data.listingId}`)) : Promise.resolve(null),
      ]);
      await Promise.all([tx.get(ownLock), tx.get(reverseLock)]);
      const a = aSnap.data(), b = bSnap.data();
      if (!active(a) || !active(b) || (a.blockedUserIds || []).includes(target) || (b.blockedUserIds || []).includes(uid)) fail('permission-denied', 'Communication is unavailable.');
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
      if (data.listingId) {
        const p = listing?.data();
        const anchor = ms(p?.lastConfirmedAt) || ms(p?.updatedAt) || ms(p?.createdAt);
        if (!p || isPgFull(p) || p.ownerId !== target || p.status !== 'active' || p.isDeleted || p.ownerVerified === false || (p.publicationVersion === 2 && (!p.contentApprovedVersion || b.isVerified !== true)) || (anchor && now() - anchor >= 45 * 86400000) || (ms(p.expiresAt) && ms(p.expiresAt) <= now())) fail('failed-precondition', 'This listing is no longer available.');
      } else {
        const inventory = await tx.get(db.collection('listings').where('ownerId', '==', target).where('status', '==', 'active').limit(30));
        const validInventory = inventory.docs.map(s => ({ ...s.data(), id: s.id })).filter(p => {
          const anchor = ms(p.lastConfirmedAt) || ms(p.updatedAt) || ms(p.createdAt);
          return !p.isDeleted && p.ownerVerified !== false && (p.publicationVersion !== 2 || (!!p.contentApprovedVersion && b.isVerified === true)) && anchor && now() - anchor < 45 * 86400000;
        });
        const resolvedRecipient = resolveUserHousingIntent({ ...b, uid: target }, validInventory);
        const recCity = b.city?.trim() || (Array.isArray(b.housingPreferences?.preferredCities) ? b.housingPreferences.preferredCities.find(c => typeof c === 'string' && c.trim()) : '') || (validInventory[0]?.city || '').trim();
        const recHasLoc = Boolean((Array.isArray(b.localities) && b.localities.length) || (Array.isArray(b.housingPreferences?.preferredLocalities) && b.housingPreferences.preferredLocalities.length) || resolvedRecipient.isLiveInHost);
        if (b.roommateDiscoveryConsentVersion !== 1 || b.roommateDiscoveryEnabled !== true || !b.name?.trim() || !recCity || !recHasLoc || !resolvedRecipient.isDiscoveryEligible || (!resolvedRecipient.isLiveInHost && b.roommateDiscoveryEnabled !== true)) {
          fail('permission-denied', 'This member is not accepting discovery requests.');
        }
      }
      const used = ledger.exists ? ledger.data().used || 0 : 0;
      if (current) return { connectionId: current.id, status: 'pending', reused: true, schemaVersion: 2 };
      const counted = ledger.data()?.recipients?.includes(target) || (used > 0 && forward.docs.some(s => {
        const c = s.data();
        return c.schemaVersion === 2 && ms(c.createdAt) > 0 && monthWindow(ms(c.createdAt)).period === window.period;
      }));
      if (!counted && used >= 5) fail('resource-exhausted', `Your five monthly requests are used. Your allowance renews ${new Date(window.renewsAt).toISOString()}.`);
      const senderSummaryLocs = senderLocs.length ? senderLocs : (senderPrefLocs.length ? senderPrefLocs : (typeof a.locality === 'string' && a.locality.trim() ? [a.locality.trim()] : []));
      tx.set(connection, { fromUserId: uid, toUserId: target, status: 'pending', note,
        senderSummary: { name: a.name, city: senderCity, localities: senderSummaryLocs.slice(0, 3), profession: String(a.profession || '').slice(0, 64) },
        ...(data.listingId ? { listingId: data.listingId } : {}),
        createdAt: fieldValue.serverTimestamp(), updatedAt: fieldValue.serverTimestamp(), schemaVersion: 2 });
      const lock = { participants: [uid, target], connectionId: connection.id };
      tx.set(ownLock, lock); tx.set(reverseLock, lock);
      tx.set(allowance, { used: counted ? used : used + 1, recipients: fieldValue.arrayUnion(target), period: window.period, updatedAt: fieldValue.serverTimestamp() }, { merge: true });
      tx.set(db.doc(`notifications/${connection.id}_pending`), {
        userId: target, actorId: uid, connectionId: connection.id, type: 'connect', title: 'New Connection Request',
        description: note.slice(0, 120), ...(data.listingId ? { listingId: data.listingId } : {}),
        read: false, createdAt: fieldValue.serverTimestamp(),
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
      const [aSnap, bSnap, index, rooms] = await Promise.all([
        tx.get(db.doc(`users/${peer}`)), tx.get(db.doc(`users/${uid}`)),
        tx.get(db.doc(`conversationPairs/${peer}___${uid}`)),
        tx.get(db.collection('chatRooms').where('participants', 'array-contains', uid)),
      ]);
      const a = aSnap.data(), b = bSnap.data();
      if (!active(a) || !active(b) || (a.blockedUserIds || []).includes(uid) || (b.blockedUserIds || []).includes(peer)) fail('permission-denied', 'Communication is unavailable.');
      const created = ms(c.createdAt);
      if (status === 'accepted' && (created < ms(a.communicationRevokedAt?.[uid]) || created < ms(b.communicationRevokedAt?.[peer])
        || (!c.listingId && (created < ms(a.personCommunicationRevokedAt?.[uid]) || created < ms(b.personCommunicationRevokedAt?.[peer]))))) fail('failed-precondition', 'Fresh consent is required after a block or disconnect.');
      if (![status, 'pending'].includes(c.status)) fail('failed-precondition', 'This request is no longer pending.');
      const matches = rooms.docs.filter(r => r.data().participants?.length === 2 && r.data().participants.includes(peer)).sort((a, b) => a.id.localeCompare(b.id));
      const indexed = index.exists ? matches.find(r => r.id === index.data().roomId) : null;
      if (index.exists && !indexed) fail('failed-precondition', 'Conversation index needs repair. Contact support.');
      const room = indexed || matches[0], roomId = room?.id || [peer, uid].sort().join('___');
      if (c.status === status) return { status, roomId: status === 'accepted' ? roomId : '', reused: true };
      if (status === 'accepted') {
        if (c.listingId) {
          const p = (await tx.get(db.doc('listings/' + c.listingId))).data();
          const anchor = ms(p?.lastConfirmedAt) || ms(p?.updatedAt) || ms(p?.createdAt);
          if (!p || isPgFull(p) || p.ownerId !== uid || p.status !== 'active' || p.isDeleted || p.ownerVerified === false || (p.publicationVersion === 2 && (!p.contentApprovedVersion || b.isVerified !== true)) || (anchor && now() - anchor >= 45 * 86400000) || (ms(p.expiresAt) && ms(p.expiresAt) <= now())) fail('failed-precondition', 'This listing is no longer available.');
        } else if (b.roommateDiscoveryConsentVersion !== 1 || !b.roommateDiscoveryEnabled) fail('failed-precondition', 'Confirm your Roommates visibility first.');
      }
      tx.update(ref, { status, updatedAt: fieldValue.serverTimestamp() });
      if (status === 'accepted') {
        const registry = c.listingId ? 'listingPairs' : 'acceptedPairs';
        for (const [user1, user2] of [[peer, uid], [uid, peer]]) tx.set(db.doc(`${registry}/${user1}_${user2}`), {
          user1, user2, connectionId, ...(c.listingId ? { listingId: c.listingId } : {}), createdAt: fieldValue.serverTimestamp(),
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
        userId: peer, actorId: uid, type: 'connect', connectionId, title: status === 'accepted' ? 'Communication accepted' : 'Request declined',
        description: status === 'accepted' ? 'You can now message each other.' : 'Your request was declined.',
        ...(status === 'accepted' ? { roomId, inboxBox: 'chats', actionUrl: '/messages?box=chats&chat=' + encodeURIComponent(roomId) } : {}),
        read: false, createdAt: fieldValue.serverTimestamp(),
      });
      return { status, roomId: status === 'accepted' ? roomId : '', reused: false };
    });
  }
  return { getRequestAllowance, sendConnectionRequest, decideConnectionRequest };

}
module.exports = { createConnectionService, monthWindow };
