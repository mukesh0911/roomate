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
      const headers = { 'Content-Type': 'application/json' };
      const webhookSecret = String(env.NESTMATE_NEWSLETTER_WEBHOOK_SECRET || '').trim();
      if (webhookSecret) {
        headers.Authorization = `Bearer ${webhookSecret}`;
      }
      const res = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers,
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
      const limit = Math.min(Math.max(Number(data?.limit || 500), 1), 1000);
      let q = db.collection('newsletterSubscriptions').orderBy('__name__').limit(limit);
      if (typeof data?.cursor === 'string' && data.cursor) q = q.startAfter(data.cursor);
      const snap = await q.get();
      const rows = ['email,consentVersion,subscribedAt'];
      for (const docSnap of snap.docs) {
        const d = docSnap.data() || {};
        const safeEmail = String(d.email || '').replace(/[\r\n,"]/g, '');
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
    const subscription = db.doc(`newsletterSubscriptions/${auth.uid}`);
    const result = await db.runTransaction(async transaction => {
      if (subscribed === false) {
        const existing = await transaction.get(subscription);
        transaction.delete(subscription);
        return { subscribed: false, email: existing.data()?.email || auth.token?.email?.toLowerCase() || '' };
      }
      if (subscribed === undefined) {
        return { subscribed: (await transaction.get(subscription)).exists, email: '' };
      }
      if (auth.token.email_verified !== true || typeof auth.token.email !== 'string') {
        throw new HttpsError('failed-precondition', 'Verify your account email before subscribing.');
      }
      const [account, existing] = await Promise.all([
        transaction.get(db.doc(`users/${auth.uid}`)),
        transaction.get(subscription),
      ]);
      if (!account.exists || (account.data().status || 'active') !== 'active') {
        throw new HttpsError('failed-precondition', 'An active NestMate account is required.');
      }
      const email = auth.token.email.toLowerCase();
      if (existing.data()?.email !== email) {
        transaction.set(subscription, {
          email,
          consentVersion: 1,
          subscribedAt: fieldValue.serverTimestamp(),
        });
      }
      return { subscribed: true, email };
    });

    if (subscribed !== undefined && result.email) {
      await syncExternalContact({ email: result.email, subscribed: result.subscribed, uid: auth.uid }).catch(err => {
        logger.warn?.('newsletter_sync_error', { message: err?.message || 'unknown' });
      });
    }
    return { subscribed: result.subscribed };
  }

  return { manage, syncExternalContact };
}

module.exports = { createNewsletterService };
