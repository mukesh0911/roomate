const EMAIL_TRIGGER_TYPES = new Set(['message', 'connect', 'application', 'listing', 'verification']);
const { createHash } = require('node:crypto');

const escapeHtml = (value) => String(value || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const isValidEmail = (value) => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

function buildNotificationEmail(notification, appUrl) {
  const baseUrl = String(appUrl || 'https://nestmate.app').replace(/\/+$/, '');
  const type = String(notification?.type || 'info');
  const title = String(notification?.title || 'Activity update on NestMate').trim();
  const description = String(notification?.description || '').trim();
  const actionPath = typeof notification?.actionUrl === 'string' && /^\/(?![/\\])/.test(notification.actionUrl)
    ? notification.actionUrl
    : (type === 'message'
      ? (notification?.roomId ? `/messages?chat=${encodeURIComponent(notification.roomId)}` : '/messages')
      : type === 'connect'
        ? '/connections?requests=1'
        : type === 'application' && notification?.roomId
          ? `/messages?chat=${encodeURIComponent(notification.roomId)}`
          : type === 'verification' ? '/profile?section=verify'
            : type === 'listing' ? '/listings'
              : '/notifications');
  const actionUrl = `${baseUrl}${actionPath}`;
  const subject = title.startsWith('NestMate') ? title : `NestMate: ${title}`;
  const text = `${title}\n\n${description ? description + '\n\n' : ''}Open in NestMate: ${actionUrl}`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e2229;background:#ffffff;border:1px solid #eceae6;border-radius:16px">
      <div style="font-weight:700;font-size:16px;color:#ff5a36;margin-bottom:12px">NestMate</div>
      <h2 style="margin:0 0 8px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h2>
      ${description ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#4a505c">${escapeHtml(description)}</p>` : ''}
      <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 22px;background:#ff5a36;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:14px">View in NestMate</a>
      <p style="margin:24px 0 0;font-size:12px;color:#6c7380">You can turn email alerts off anytime in NestMate → Settings → Notifications.</p>
    </div>
  `.trim();
  return { subject, text, html, actionUrl };
}

function createEmailNotificationService({
  getDb,
  getAuth,
  fieldValue,
  logger = console,
  fetchImpl = (...args) => fetch(...args),
  env = process.env,
}) {
  function hasConfiguredProvider() {
    return Boolean(
      env.RESEND_API_KEY
      || env.NESTMATE_EMAIL_WEBHOOK_URL
      || env.NESTMATE_MAIL_COLLECTION_ENABLED === 'true'
    );
  }

  async function resolveRecipientEmail(userId) {
    try {
      const user = await getAuth().getUser(userId);
      return user.emailVerified && !user.disabled && isValidEmail(user.email) ? user.email.trim() : '';
    } catch (error) {
      if (error.code === 'auth/user-not-found') return '';
      throw error;
    }
  }

  async function dispatchViaProvider(db, notificationId, userId, to, payload) {
    const deliveryKey = 'nestmate-' + createHash('sha256').update(notificationId).digest('hex');
    if (env.RESEND_API_KEY) {
      const from = env.NESTMATE_EMAIL_FROM || 'NestMate <notifications@nestmate.app>';
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': deliveryKey,
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          from,
          to: [to],
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        }),
      });
      if (!res.ok) throw new Error(`Resend delivery failed (${res.status})`);
      return 'resend';
    }

    if (env.NESTMATE_EMAIL_WEBHOOK_URL) {
      const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': deliveryKey };
      if (env.NESTMATE_EMAIL_WEBHOOK_SECRET) {
        headers.Authorization = `Bearer ${env.NESTMATE_EMAIL_WEBHOOK_SECRET}`;
      }
      const res = await fetchImpl(env.NESTMATE_EMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ to, ...payload }),
      });
      if (!res.ok) {
        throw new Error(`Email webhook delivery failed (${res.status})`);
      }
      return 'webhook';
    }

    if (env.NESTMATE_MAIL_COLLECTION_ENABLED === 'true') {
      await db.runTransaction(async transaction => {
        const mail = db.doc(`mail/${deliveryKey}`);
        if ((await transaction.get(mail)).exists) return;
        transaction.create(mail, {
          to, userId,
          message: { subject: payload.subject, text: payload.text, html: payload.html },
          createdAt: fieldValue.serverTimestamp(),
        });
      });
      return 'mail_collection';
    }

    return null;
  }

  async function deliver(notifId, notification) {
    if (!notifId || !notification || typeof notification !== 'object') {
      return { outcome: 'ignored_invalid' };
    }
    const type = String(notification.type || '');
    if (!EMAIL_TRIGGER_TYPES.has(type)) {
      return { outcome: 'skipped_type', type };
    }
    const recipientId = typeof notification.userId === 'string' ? notification.userId.trim() : '';
    if (!recipientId || recipientId.includes('/')) {
      return { outcome: 'skipped_recipient' };
    }
    if (!hasConfiguredProvider()) {
      logger.info?.('notification_email_skipped_unconfigured', { notifId, type });
      return { outcome: 'skipped_unconfigured' };
    }

    const db = getDb();
    const logRef = db.doc(`emailDispatchLog/${notifId}`);
    const existingLog = await logRef.get();
    if (existingLog.exists) {
      return { outcome: 'skipped_duplicate' };
    }

    const userSnap = await db.doc(`users/${recipientId}`).get();
    if (!userSnap.exists) {
      return { outcome: 'skipped_missing_user' };
    }
    const userDoc = userSnap.data() || {};
    if ((userDoc.status || 'active') !== 'active') {
      return { outcome: 'skipped_inactive_user' };
    }
    if (userDoc.notificationPreferences?.emailAlerts === false || userDoc.notificationPreferences?.emailCategories?.[type] === false) {
      return { outcome: 'skipped_opted_out' };
    }

    const recipientEmail = await resolveRecipientEmail(recipientId);
    if (!recipientEmail) {
      return { outcome: 'skipped_no_email' };
    }

    const emailPayload = buildNotificationEmail(notification, env.NESTMATE_APP_URL);
    const provider = await dispatchViaProvider(db, notifId, recipientId, recipientEmail, emailPayload);
    if (!provider) {
      return { outcome: 'skipped_unconfigured' };
    }

    await logRef.set({
      notifId,
      userId: recipientId,
      type,
      provider,
      sentAt: fieldValue.serverTimestamp(),
    });

    logger.info?.('notification_email_sent', { notifId, type, provider });
    return { outcome: 'sent', provider };
  }

  return { deliver, buildNotificationEmail };
}

module.exports = { createEmailNotificationService, buildNotificationEmail, EMAIL_TRIGGER_TYPES };
