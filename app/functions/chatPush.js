const { createHash } = require('node:crypto');

const tokenId = token => createHash('sha256').update(token).digest('hex');
const deviceLastSeen = device => device.lastSeenAt ?? device.registeredAt;
const invalidToken = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);

// Only send generic chat alerts. Message content, identity and links never leave the app.
function createChatPush({ getDb, getMessaging, HttpsError, enabled, now = Date.now, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  async function configure(request) {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const { token, subscribe, previousId } = request.data || {};
    const id = subscribe && typeof token === 'string' && /^[a-zA-Z0-9_:-]{32,4096}$/.test(token)
      ? tokenId(token) : !subscribe && request.data?.id;
    if (typeof subscribe !== 'boolean' || typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) {
      throw new HttpsError('invalid-argument', 'Invalid browser registration.');
    }
    if (subscribe && !enabled) throw new HttpsError('failed-precondition', 'Chat alerts are not available.');
    const db = getDb(), ref = db.doc('pushSubscriptions/' + uid);
    return db.runTransaction(async tx => {
      const stored = (await tx.get(ref)).data() || {};
      const devices = stored.devices || {};
      if (!subscribe) {
        delete devices[id];
      } else {
        const user = await tx.get(db.doc('users/' + uid));
        if (!user.exists || (user.data().status || 'active') !== 'active') {
          throw new HttpsError('permission-denied', 'Active membership required.');
        }
        const time = now();
        if (previousId !== id && typeof previousId === 'string' && /^[a-f0-9]{64}$/.test(previousId)) {
          delete devices[previousId];
        }
        // Refresh activity without making queued alerts predate this subscription.
        const existing = devices[id];
        const registeredAt = existing && deviceLastSeen(existing) >= time - 30 * 86400000
          ? existing.registeredAt : time;
        devices[id] = { token, registeredAt, lastSeenAt: time };
        for (const [key,device] of Object.entries(devices)) {
          if (key !== id && deviceLastSeen(device) < time - 30 * 86400000) delete devices[key];
        }
      }
      const recent = Object.entries(devices).sort((a,b) => deviceLastSeen(b[1]) - deviceLastSeen(a[1]) || Number(b[0] === id) - Number(a[0] === id)).slice(0,5);
      if (recent.length) tx.set(ref, { devices: Object.fromEntries(recent), sent: stored.sent || {} });
      else tx.delete(ref);
      return { subscribed: subscribe, id };
    });
  }

  async function deliver(id, event) {
    if (!enabled || event?.type !== 'message' || event.read || !id || id.includes('/')) return;
    const uid = event.userId;
    if (typeof uid !== 'string' || !uid || uid.includes('/') || !event.actorId || event.actorId === uid) return;
    const db = getDb(), ref = db.doc('pushSubscriptions/' + uid);
    // Firestore may redeliver a create event. Reserve the alert before contacting FCM.
    // Keep only a bounded set of recent event digests; never store message content here.
    const reserve = retryIds => db.runTransaction(async tx => {
      const stored = (await tx.get(ref)).data();
      const key = tokenId(id);
      if (!stored?.devices || (!retryIds && stored.sent?.[key])) return [];
      const [user, notification] = await Promise.all([
        tx.get(db.doc('users/' + uid)), tx.get(db.doc('notifications/' + id)),
      ]);
      const profile = user.data(), current = notification.data();
      if (!profile || (profile.status || 'active') !== 'active' || profile.blockedUserIds?.includes(event.actorId)
        || current?.userId !== uid || current.read !== false || current.type !== 'message' || current.actorId !== event.actorId) return [];
      const time = now(), created = current.createdAt?.toMillis?.() ?? time;
      if (time - created > 300000) return [];
      const eligible = Object.entries(stored.devices).filter(([deviceId, device]) =>
        deviceId === tokenId(device.token) && deviceLastSeen(device) >= time - 30 * 86400000 && device.registeredAt <= created);
      if (retryIds) return eligible.filter(([key]) => retryIds.has(key));
      if (!eligible.length) return [];
      const recent = Object.entries(stored.sent || {}).filter(([,at]) => time - at < 300000)
        .sort((a,b) => b[1] - a[1]).slice(0,127);
      tx.update(ref, { sent: { ...Object.fromEntries(recent), [key]: time } });
      return eligible;
    });
    let retryIds;
    let failed = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await sleep(1000 * attempt);
      const devices = await reserve(retryIds);
      if (!devices.length) break;
      // A short TTL prevents stale chat alerts. The existing service worker opens /messages.
      const result = await getMessaging().sendEachForMulticast({
        tokens: devices.map(([,device]) => device.token),
        data: { type: 'message' }, webpush: { headers: { TTL: '300', Topic: tokenId(id).slice(0,32) } },
      });
      const invalid = result.responses.flatMap((response,i) => invalidToken.has(response.error?.code) ? [devices[i][0]] : []);
      if (invalid.length) await db.runTransaction(async tx => {
        const latest = (await tx.get(ref)).data()?.devices;
        if (!latest) return;
        for (const key of invalid) delete latest[key];
        if (Object.keys(latest).length) tx.update(ref, { devices: latest });
        else tx.delete(ref);
      });
      // Only retry explicit temporary failures. A transport error has unknown delivery status.
      retryIds = new Set();
      result.responses.forEach((response, i) => {
        const code = response.error?.code;
        if (response.success || invalidToken.has(code)) return;
        if (['messaging/internal-error', 'messaging/server-unavailable'].includes(code)) {
          retryIds.add(devices[i][0]);
        } else failed = true;
      });
      if (!retryIds.size) break;
      if (attempt === 2) failed = true;
    }
    if (failed) throw new Error('Chat alert provider failed.');
  }
  return { configure, deliver };
}
module.exports = { createChatPush };
