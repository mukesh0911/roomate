/**
 * Newsletter consent & external sync (Brevo-compatible API / webhook).
 * Does NOT send bulk marketing campaigns from Cloud Functions — syncs verified
 * opt-ins/opt-outs to an external ESP (e.g. Brevo) or exports CSV for admins.
 */
function createNewsletterService({
  getDb,
  fieldValue,
  HttpsError,
  fetchImpl = (...args) => fetch(...args),
  env = process.env,
  logger = console,
}) {
  async function syncExternalContact({ email, subscribed, uid }) {
    const brevoKey = String(env.BREVO_API_KEY || '').trim();
    if (brevoKey) {
      const listId = Number(String(env.BREVO_LIST_ID || '0').trim());
      const url = subscribed
        ? 'https://api.brevo.com/v3/contacts'
        : `https://api.brevo.com/v3/contacts/${encodeURIComponent(email)}`;
      const body = subscribed
        ? JSON.stringify({
          email,
          updateEnabled: true,
          ...(listId > 0 ? { listIds: [listId] } : {}),
          attributes: { NESTMATE_UID: uid, SOURCE: 'nestmate_web' },
        })
        : JSON.stringify({
          emailBlacklisted: true,
          ...(listId > 0 ? { unlinkListIds: [listId] } : {}),
        });
      const res = await fetchImpl(url, {
        method: subscribed ? 'POST' : 'PUT',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        body,
      });
      if (!res.ok) {
        logger.warn?.('newsletter_brevo_sync_failed', { status: res.status });
      }
      return { synced: res.ok, provider: 'brevo' };
    }

    const webhookUrl = String(env.NESTMATE_NEWSLETTER_WEBHOOK_URL || '').trim();
    if (webhookUrl) {
      const endpoint = new URL(webhookUrl);
      if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
        throw new Error('Use a secure newsletter endpoint without embedded credentials.');
      }
      const headers = { 'Content-Type': 'application/json' };
      const webhookSecret = String(env.NESTMATE_NEWSLETTER_WEBHOOK_SECRET || '').trim();
      if (webhookSecret) {
        headers.Authorization = `Bearer ${webhookSecret}`;
      }
      const res = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ email, subscribed, uid, updatedAt: new Date().toISOString() }),
      });
      if (!res.ok) {
        logger.warn?.('newsletter_webhook_sync_failed', { status: res.status });
      }
      return { synced: res.ok, provider: 'webhook' };
    }

    return { synced: false, provider: 'none' };
  }

  async function manage({ auth, data }) {
    if (!auth) throw new HttpsError('unauthenticated', 'Sign in to manage your subscription.');
    const db = getDb();
    if (data?.action === 'exportCsv') {
      const token = auth.token || {};
      if (token.email_verified !== true || !token.email) {
        throw new HttpsError('permission-denied', 'Administrator access required.');
      }
      const adminSnap = await db.doc(`admins/${token.email.toLowerCase()}`).get();
      const role = String(adminSnap.data()?.role || '').toLowerCase();
      if (!adminSnap.exists || !['admin', 'superadmin'].includes(role) || adminSnap.data().active === false || adminSnap.data().enabled === false) {
        throw new HttpsError('permission-denied', 'Administrator access required.');
      }
      const limit = Number(data?.limit ?? 500);
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new HttpsError('invalid-argument', 'Choose a page size from 1 to 1000.');
      }
      let q = db.collection('newsletterSubscriptions').orderBy('__name__').limit(limit);
      if (typeof data?.cursor === 'string' && data.cursor) q = q.startAfter(data.cursor);
      const snap = await q.get();
      const rows = ['email,consentVersion,subscribedAt'];
      for (const docSnap of snap.docs) {
        const d = docSnap.data() || {};
        const cleanedEmail = String(d.email || '').replace(/[\r\n,"]/g, '');
        const safeEmail = /^[=+@-]/.test(cleanedEmail.trimStart()) ? "'" + cleanedEmail : cleanedEmail;
        const subAt = typeof d.subscribedAt?.toDate === 'function' ? d.subscribedAt.toDate().toISOString() : '';
        rows.push(`${safeEmail},${Number(d.consentVersion || 1)},${subAt}`);
      }
      return {
        csv: rows.join('\n'),
        count: snap.docs.length,
        nextCursor: snap.docs.length === limit ? snap.docs.at(-1)?.id || null : null,
      };
    }

    const subscribed = data?.subscribed;
    if (subscribed !== undefined && typeof subscribed !== 'boolean') {
      throw new HttpsError('invalid-argument', 'Choose subscribe or unsubscribe.');
    }
    if (data?.expectedUid !== undefined && data.expectedUid !== auth.uid) {
      throw new HttpsError('failed-precondition', 'Your account changed. Reload your preferences.');
    }
    const subscription = db.doc(`newsletterSubscriptions/${auth.uid}`);
    // Child document survives opt-out, stays out of consent exports, and is
    // recursively removed by the account deletion worker.
    const outbox = db.doc(`newsletterSubscriptions/${auth.uid}/sync/current`);
    const retry = data?.action === 'retry';
    const result = await db.runTransaction(async tx => {
      const [existing, saved] = await Promise.all([tx.get(subscription), tx.get(outbox)]);
      const pending = saved.data()?.pending || [];
      if (subscribed === undefined && !retry) return { subscribed: existing.exists, pending: pending.length > 0 };
      const old = existing.data()?.email || '';
      let email = old;
      if (subscribed === true) {
        if (auth.token?.email_verified !== true || typeof auth.token.email !== 'string' || !auth.token.email.trim()) {
          throw new HttpsError('failed-precondition', 'Verify your account email before subscribing.');
        }
        const account = await tx.get(db.doc(`users/${auth.uid}`));
        if (!account.exists || (account.data().status || 'active') !== 'active') {
          throw new HttpsError('failed-precondition', 'An active NestMate account is required.');
        }
        email = auth.token.email.trim().toLowerCase();
      } else if (subscribed === false) email = '';

      if (old !== email) {
        if (email) tx.set(subscription, { email, consentVersion: 1, subscribedAt: fieldValue.serverTimestamp() });
        else tx.delete(subscription);
      }
      // Later changes supersede undelivered opt-ins. Always suppress the
      // previously verified address before adding a replacement.
      const queue = pending.filter(item => item.email !== email && !(old !== email && item.email === old));
      if (old && old !== email) queue.push({ email: old, subscribed: false });
      if (email && (email !== old || pending.some(item => item.email === email))) queue.push({ email, subscribed: true });
      if (!queue.length) return { subscribed: !!email, pending: false };
      const busy = saved.data()?.until > Date.now();
      const lease = busy ? saved.data().lease : require('node:crypto').randomUUID();
      tx.set(outbox, { pending: queue, lease, until: busy ? saved.data().until : Date.now() + 45000 });
      return { subscribed: !!email, pending: true, lease: busy ? null : lease, next: queue[0] };
    });

    let next = result.next;
    // Bound provider work per callable and never hold a transaction over HTTP.
    for (let i = 0; result.lease && next && i < 3; i++) {
      let delivered = false;
      try {
        const response = await syncExternalContact({ ...next, uid: auth.uid });
        delivered = response.synced || response.provider === 'none';
      } catch (err) {
        logger.warn?.('newsletter_sync_error', { timeout: err?.name === 'TimeoutError' });
      }
      next = await db.runTransaction(async tx => {
        const saved = (await tx.get(outbox)).data();
        if (saved?.lease !== result.lease) return null;
        const pending = saved.pending.filter(item => !delivered || item.email !== next.email || item.subscribed !== next.subscribed);
        if (!pending.length) {
          tx.delete(outbox);
          return null;
        }
        const stop = !delivered || i === 2;
        tx.set(outbox, { ...saved, pending, until: stop ? 0 : saved.until });
        return stop ? null : pending[0];
      });
    }
    if (!result.lease) return { subscribed: result.subscribed, pending: result.pending };
    const [current, remaining] = await db.runTransaction(tx => Promise.all([tx.get(subscription), tx.get(outbox)]));
    return { subscribed: current.exists, pending: remaining.exists };
  }

  return { manage, syncExternalContact };
}

module.exports = { createNewsletterService };
