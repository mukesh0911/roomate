const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createEmailNotificationService, buildNotificationEmail } = require('./emailNotificationService');

function makeDb({ user = {}, priv = {}, dispatchLogged = false } = {}) {
  const addedMail = [];
  const writtenLogs = [];
  return {
    addedMail,
    writtenLogs,
    doc(path) {
      return {
        async get() {
          if (path.startsWith('emailDispatchLog/')) {
            return { exists: dispatchLogged, data: () => ({}) };
          }
          if (path.startsWith('users/')) {
            return { exists: user !== null, data: () => user };
          }
          if (path.startsWith('privateUserData/')) {
            return { exists: priv !== null, data: () => priv };
          }
          return { exists: false, data: () => ({}) };
        },
        async set(data) {
          writtenLogs.push({ path, data });
        },
      };
    },
    collection(name) {
      return {
        async add(data) {
          if (name === 'mail') addedMail.push(data);
          return { id: 'mail_1' };
        },
      };
    },
  };
}

describe('emailNotificationService', () => {
  it('escapes HTML and targets inbox routes when building notification emails', () => {
    const built = buildNotificationEmail({
      type: 'message',
      title: 'New message from Riya <script>',
      description: 'Hi & hello',
      roomId: 'u1___u2',
    });
    assert.match(built.subject, /^NestMate: New message/);
    assert.ok(!built.html.includes('<script>'));
    assert.equal(built.actionUrl, 'https://nestmate.in/messages?chat=u1___u2');
    assert.equal(built.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.match(built.headers['List-Unsubscribe'], /nestmate\.in/);
  });

  it('supports welcome, listing_approved, listing_rejected, support_reply, and freshness_reminder templates', () => {
    for (const type of ['welcome', 'listing_approved', 'listing_rejected', 'support_reply', 'freshness_reminder']) {
      const built = buildNotificationEmail({ type });
      assert.ok(built.subject.includes('NestMate'));
      assert.ok(built.actionUrl.startsWith('https://nestmate.in/'));
      assert.ok(built.html.includes('#E5501A'));
    }
  });

  it('skips gracefully when no email provider is configured', async () => {
    const db = makeDb({ user: { status: 'active' }, priv: { email: 'riya@example.com' } });
    const svc = createEmailNotificationService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      logger: {},
      env: {},
    });
    const res = await svc.deliver('n1', { type: 'message', userId: 'u1', title: 'New message', description: 'Hey!' });
    assert.equal(res.outcome, 'skipped_unconfigured');
    assert.equal(db.writtenLogs.length, 0);
  });

  it('dispatches via webhook when user has email alerts enabled and logs idempotency record', async () => {
    const db = makeDb({ user: { status: 'active', notificationPreferences: { emailAlerts: true } }, priv: { email: 'riya@example.com' } });
    const requests = [];
    const svc = createEmailNotificationService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      logger: {},
      fetchImpl: async (url, opts) => {
        requests.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
        return { ok: true, status: 200 };
      },
      env: { NESTMATE_EMAIL_WEBHOOK_URL: 'https://relay.example.test/send' },
      getAuth: () => ({ getUser: async () => ({ email: 'riya@example.com', emailVerified: true }) }),
    });
    const res = await svc.deliver('n2', { type: 'message', userId: 'u1', title: 'New message', description: 'Hello there', roomId: 'r1' });
    assert.equal(res.outcome, 'sent');
    assert.equal(res.provider, 'webhook');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.to, 'riya@example.com');
    assert.match(requests[0].headers['Idempotency-Key'], /^nestmate-[a-f0-9]{64}$/);
    assert.equal(db.writtenLogs.length, 1);
  });

  it('skips users who turned off emailAlerts in Settings', async () => {
    const db = makeDb({ user: { status: 'active', notificationPreferences: { emailAlerts: false } }, priv: { email: 'riya@example.com' } });
    let called = false;
    const svc = createEmailNotificationService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      logger: {},
      fetchImpl: async () => { called = true; return { ok: true, status: 200 }; },
      env: { RESEND_API_KEY: 're_test_key' },
    });
    const res = await svc.deliver('n3', { type: 'message', userId: 'u1', title: 'New message', description: 'Hello' });
    assert.equal(res.outcome, 'skipped_opted_out');
    assert.equal(called, false);
  });

  it('deduplicates repeated triggers via emailDispatchLog', async () => {
    const db = makeDb({ user: { status: 'active' }, priv: { email: 'riya@example.com' }, dispatchLogged: true });
    let called = false;
    const svc = createEmailNotificationService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      logger: {},
      fetchImpl: async () => { called = true; return { ok: true, status: 200 }; },
      env: { RESEND_API_KEY: 're_test_key' },
    });
    const res = await svc.deliver('n4', { type: 'connect', userId: 'u1', title: 'Request', description: 'Connect' });
    assert.equal(res.outcome, 'skipped_duplicate');
    assert.equal(called, false);
  });

  it('suppresses an opted-out category and requires a verified recipient', async () => {
    const db = makeDb({ user: { notificationPreferences: { emailAlerts: true, emailCategories: { message: false } } } });
    let authLookups = 0;
    const svc = createEmailNotificationService({
      getDb: () => db,
      getAuth: () => ({ getUser: async () => { authLookups++; return { email: 'member@example.com', emailVerified: false }; } }),
      fieldValue: { serverTimestamp: () => 'ts' },
      env: { RESEND_API_KEY: 're_test_key' },
    });
    assert.equal((await svc.deliver('n5', { type: 'message', userId: 'u1' })).outcome, 'skipped_opted_out');
    assert.equal(authLookups, 0);
    assert.equal((await svc.deliver('n6', { type: 'connect', userId: 'u1' })).outcome, 'skipped_no_email');
    assert.equal(authLookups, 1);
  });
});
