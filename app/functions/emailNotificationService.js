const EMAIL_TRIGGER_TYPES = new Set([
  'message',
  'connect',
  'application',
  'listing',
  'verification',
  'welcome',
  'listing_approved',
  'listing_rejected',
  'support_reply',
  'freshness_reminder',
]);
const { createHash } = require('node:crypto');
const { deploymentOptions } = require('./notificationConfig');

const escapeHtml = (value) => String(value || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const isValidEmail = (value) => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const TEMPLATE_DEFAULTS = {
  welcome: {
    subject: 'Welcome to NestMate',
    title: 'Welcome to NestMate',
    description: 'Set your city, budget, and lifestyle preferences to unlock ranked room and roommate matches — zero brokerage.',
    cta: 'Explore matches',
    path: '/explore',
  },
  listing_approved: {
    subject: 'NestMate: Your listing is live',
    title: 'Your listing is approved and live',
    description: 'Your room listing passed review and is now visible in NestMate discovery.',
    cta: 'View My Listings',
    path: '/listings',
  },
  listing_rejected: {
    subject: 'NestMate: Updates needed for your listing',
    title: 'Your listing needs a few updates',
    description: 'Review the moderator note, update your listing details, and re-submit when ready.',
    cta: 'Edit listing',
    path: '/listings',
  },
  support_reply: {
    subject: 'NestMate: Update on your support request',
    title: 'We replied to your support request',
    description: 'Your support ticket has an update from the NestMate team.',
    cta: 'Open Support Center',
    path: '/help#support',
  },
  freshness_reminder: {
    subject: 'NestMate: Confirm your room is still available',
    title: 'Is your listing still available?',
    description: 'Tap once to confirm availability so your room stays visible in search results.',
    cta: 'Confirm still available',
    path: '/listings',
  },
};

function defaultActionPath(notification) {
  const type = String(notification?.type || 'info');
  if (type === 'message') return notification?.roomId ? `/messages?chat=${encodeURIComponent(notification.roomId)}` : '/messages';
  if (typeof notification?.actionUrl === 'string' && /^\/(?![/\\])/.test(notification.actionUrl)) {
    return notification.actionUrl;
  }
  if (TEMPLATE_DEFAULTS[type]) return TEMPLATE_DEFAULTS[type].path;
  if (type === 'connect') return '/connections?requests=1';
  if (type === 'application' && notification?.roomId) return `/messages?chat=${encodeURIComponent(notification.roomId)}`;
  if (type === 'verification') return '/profile?section=verify';
  if (type === 'listing') return '/listings';
  return '/notifications';
}

function buildNotificationEmail(notification, appUrl, project = process.env.GCLOUD_PROJECT) {
  if (!appUrl?.trim() && !project) throw new Error('Missing NESTMATE_APP_URL or Firebase project');
  const baseUrl = (appUrl?.trim() || `https://${project}.web.app`).replace(/\/+$/, '');
  const type = String(notification?.type || 'info');
  const template = TEMPLATE_DEFAULTS[type] || null;
  // Chat notification fields are written by a peer. Never forward user text or links to an inbox.
  const title = type === 'message' ? 'New message' :
    String(notification?.title || template?.title || 'Activity update on NestMate').replace(/[\r\n]+/g, ' ').trim();
  const description = type === 'message' ? 'Open your inbox to read the message.' : String(notification?.description || template?.description || '').trim();
  const ctaLabel = type === 'message' ? 'Open messages' : String(notification?.ctaLabel || template?.cta || 'View in NestMate');
  const actionPath = defaultActionPath(notification);
  const actionUrl = `${baseUrl}${actionPath}`;
  const unsubscribeUrl = `${baseUrl}/profile?section=settings&settingsTab=2`;
  const subject = title.startsWith('NestMate')
    ? title
    : (template?.subject && !notification?.title ? template.subject : `NestMate: ${title}`);
  const text = `${title}\n\n${description ? description + '\n\n' : ''}${ctaLabel}: ${actionUrl}\n\nManage email alerts or unsubscribe: ${unsubscribeUrl}`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1e2229;background:#ffffff;border:1px solid #eceae6;border-radius:16px">
      <div style="font-weight:700;font-size:16px;color:#E5501A;margin-bottom:12px">NestMate</div>
      <h2 style="margin:0 0 8px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h2>
      ${description ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#4a505c">${escapeHtml(description)}</p>` : ''}
      <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 22px;background:#E5501A;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:14px">${escapeHtml(ctaLabel)}</a>
      <p style="margin:24px 0 0;font-size:12px;color:#6c7380">You can turn email alerts off anytime in <a href="${escapeHtml(unsubscribeUrl)}" style="color:#E5501A">NestMate → Settings → Notifications</a>.</p>
    </div>
  `.trim();
  // Settings requires sign-in and does not implement one-click POST.
  const headers = {};
  return { subject, text, html, actionUrl, unsubscribeUrl, headers };
}

function createEmailNotificationService({
  getDb,
  getAuth,
  fieldValue,
  logger = console,
  fetchImpl = (...args) => fetch(...args),
  env = process.env,
}) {
  const { resend, from, webhookSecret } = deploymentOptions(env);
  const webhookUrl = env.NESTMATE_EMAIL_WEBHOOK_URL?.trim();
  const mailEnabled = env.NESTMATE_MAIL_COLLECTION_ENABLED?.trim() === 'true';
  function hasConfiguredProvider() {
    return Boolean(
      resend || webhookUrl || mailEnabled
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
    if (resend) {
      const key = env.RESEND_API_KEY?.trim();
      if (!key) throw new Error('Resend enabled without RESEND_API_KEY binding');
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error',
        headers: {
          Authorization: `Bearer ${key}`,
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
          headers: payload.headers,
        }),
      });
      if (!res.ok) throw new Error(`Resend delivery failed (${res.status})`);
      return 'resend';
    }

    if (webhookUrl) {
      const target = new URL(webhookUrl);
      if (target.protocol !== 'https:' || target.username || target.password) {
        throw new Error('Email webhook requires HTTPS without embedded credentials');
      }
      const headers = {
        'Content-Type': 'application/json',
        'Idempotency-Key': deliveryKey,
      };
      const secret = env.NESTMATE_EMAIL_WEBHOOK_SECRET?.trim();
      if (webhookSecret && !secret) throw new Error('Missing email webhook secret binding');
      if (secret) {
        headers.Authorization = `Bearer ${secret}`;
      }
      const res = await fetchImpl(webhookUrl, {
        method: 'POST', redirect: 'error',
        headers,
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ to, ...payload }),
      });
      if (!res.ok) {
        throw new Error(`Email webhook delivery failed (${res.status})`);
      }
      return 'webhook';
    }

    if (mailEnabled) {
      await db.runTransaction(async transaction => {
        const mail = db.doc(`mail/${deliveryKey}`);
        if ((await transaction.get(mail)).exists) return;
        transaction.create(mail, {
          to,
          userId,
          headers: payload.headers,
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
    if (notification.actorId && userDoc.blockedUserIds?.includes(notification.actorId)) {
      return { outcome: 'skipped_blocked' };
    }
    const categoryKey = type === 'listing_approved' || type === 'listing_rejected' || type === 'freshness_reminder'
      ? 'listing'
      : type;
    if (
      userDoc.notificationPreferences?.emailAlerts === false
      || userDoc.notificationPreferences?.emailCategories?.[type] === false
      || userDoc.notificationPreferences?.emailCategories?.[categoryKey] === false
    ) {
      return { outcome: 'skipped_opted_out' };
    }

    if (type === 'message') {
      const current = (await db.doc('notifications/' + notifId).get()).data();
      if (current?.userId !== recipientId || current.type !== type || current.read !== false ||
          current.actorId !== notification.actorId || current.roomId !== notification.roomId) {
        return { outcome: 'skipped_stale' };
      }
    }

    const recipientEmail = await resolveRecipientEmail(recipientId);
    if (!recipientEmail) {
      return { outcome: 'skipped_no_email' };
    }

    const emailPayload = buildNotificationEmail(notification, env.NESTMATE_APP_URL, env.GCLOUD_PROJECT);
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

module.exports = { createEmailNotificationService, buildNotificationEmail, EMAIL_TRIGGER_TYPES, TEMPLATE_DEFAULTS };
