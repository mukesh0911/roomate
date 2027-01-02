const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createEmailNotificationService, buildNotificationEmail } = require('./emailNotificationService');

function makeDb({ notice = {userId:"u1",type:"message",read:false}, user = {}, priv = {}, dispatchLogged = false } = {}) {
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
          if (path.startsWith('notifications/')) return {data:()=>notice};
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

const resendEnv = {
  GCLOUD_PROJECT: 'demo-nestmate', NESTMATE_RESEND_ENABLED: 'true',
  NESTMATE_EMAIL_FROM: ' sender@example.test ', RESEND_API_KEY: ' test-only ',
};

describe('emailNotificationService', () => {
  it('binds secrets during CLI discovery using project overrides before runtime injection', () => {
    const fs = require('node:fs');
    const { join } = require('node:path');
    const { deploymentOptions } = require('./notificationConfig');
    const dir = fs.mkdtempSync(join(require('node:os').tmpdir(), 'nestmate-config-'));
    try {
      fs.writeFileSync(join(dir, '.env'), 'NESTMATE_RESEND_ENABLED=false');
      fs.writeFileSync(join(dir, '.env.demo-nestmate'), [
        'NESTMATE_RESEND_ENABLED="true"', 'NESTMATE_EMAIL_FROM="sender@example.test"',
        'NESTMATE_ENFORCE_APP_CHECK="true"',
      ].join('\n'));
      const discovery = deploymentOptions({ FUNCTIONS_CONTROL_API: 'true', GCLOUD_PROJECT: 'demo-nestmate' }, dir);
      assert.deepEqual(discovery.secrets, ['RESEND_API_KEY']);
      assert.equal(discovery.enforceAppCheck, true);
      assert.deepEqual(deploymentOptions({}, dir).secrets, []);
      assert.throws(() => deploymentOptions({ ...resendEnv, NESTMATE_EMAIL_FROM: ' ' }), /EMAIL_FROM/);
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });

  it('requires explicit opt-in, trims credentials and fails loudly on missing binding', async () => {
    const calls = [];
    const db = makeDb();
    const send = env => createEmailNotificationService({
      env, getDb: () => db, fieldValue: { serverTimestamp: () => 'ts' }, logger: {},
      getAuth: () => ({ getUser: async () => ({ email: 'member@example.test', emailVerified: true }) }),
      fetchImpl: async (_, request) => { calls.push(request); return { ok: true }; },
    }).deliver('id', { userId: 'member', type: 'welcome' });
    assert.equal((await send({ ...resendEnv, NESTMATE_RESEND_ENABLED: 'false' })).outcome, 'skipped_unconfigured');
    await assert.rejects(send({ ...resendEnv, RESEND_API_KEY: ' ' }), /RESEND_API_KEY/);
    assert.equal((await send(resendEnv)).provider, 'resend');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.Authorization, 'Bearer test-only');
    assert.equal(JSON.parse(calls[0].body).from, 'sender@example.test');
  });

  it('escapes HTML and targets inbox routes when building notification emails', () => {
    const built = buildNotificationEmail({
      type: 'message',
      title: 'New message from Riya <script>',
      description: 'Hi & hello',
      roomId: 'u1___u2',
    }, '', 'demo-nestmate');
    assert.match(built.subject, /^NestMate: New message/);
    assert.ok(!built.html.includes('<script>'));
    assert.equal(built.actionUrl, 'https://demo-nestmate.web.app/messages?chat=u1___u2');
    assert.equal(built.headers['List-Unsubscribe-Post'], undefined);
    assert.match(built.unsubscribeUrl, /section=settings&settingsTab=2$/);
  });

  it('supports welcome, listing_approved, listing_rejected, support_reply, and freshness_reminder templates', () => {
    for (const type of ['welcome', 'listing_approved', 'listing_rejected', 'support_reply', 'freshness_reminder']) {
      const built = buildNotificationEmail({ type }, ' https://demo-nestmate.web.app/ ');
      assert.ok(built.subject.includes('NestMate'));
      assert.ok(built.actionUrl.startsWith('https://demo-nestmate.web.app/'));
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
    const db = makeDb({ notice:{userId:'u1',type:'message',read:false,roomId:'r1'}, user: { status: 'active', notificationPreferences: { emailAlerts: true } }, priv: { email: 'riya@example.com' } });
    const requests = [];
    const svc = createEmailNotificationService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      logger: {},
      fetchImpl: async (url, opts) => {
        requests.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
        return { ok: true, status: 200 };
      },
      env: { GCLOUD_PROJECT: 'demo-nestmate', NESTMATE_EMAIL_WEBHOOK_URL: 'https://relay.example.test/send' },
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
      env: resendEnv,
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
      env: resendEnv,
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
      env: resendEnv,
    });
    assert.equal((await svc.deliver('n5', { type: 'message', userId: 'u1' })).outcome, 'skipped_opted_out');
    assert.equal(authLookups, 0);
    assert.equal((await svc.deliver('n6', { type: 'connect', userId: 'u1' })).outcome, 'skipped_no_email');
    assert.equal(authLookups, 1);
  });
});

it('keeps untrusted chat text and links out of all email fields', () => {
  const message = buildNotificationEmail({
    type: 'message', title: 'private-text', description: 'private-text', ctaLabel: 'private-text',
    actionUrl: '/private-text', roomId: 'room&other=1',
  }, 'https://app.example.test');
  assert.doesNotMatch(JSON.stringify(message), /private-text/);
  assert.equal(message.actionUrl, 'https://app.example.test/messages?chat=room%26other%3D1');
});

it('blocks plaintext webhooks and skips alerts from blocked users', async () => {
  const db = makeDb({notice:{userId:'member',type:'message',read:false,actorId:'peer'},user:{blockedUserIds:['blocked']}});
  const svc = createEmailNotificationService({
    env:{GCLOUD_PROJECT:'demo-nestmate',NESTMATE_EMAIL_WEBHOOK_URL:'https://relay.example.test'},
    getDb:()=>db, getAuth:()=>({getUser:async()=>({emailVerified:true,email:'qa@example.test'})}),
    fetchImpl:()=>assert.fail('unsafe delivery'),
  });
  const event = { userId:'member',type:'message',actorId:'blocked' };
  assert.equal((await svc.deliver('id',event)).outcome,'skipped_blocked');
  assert.throws(()=>createEmailNotificationService({env:{NESTMATE_EMAIL_WEBHOOK_URL:'http://relay.example.test'}}),/HTTPS/);
  assert.equal(db.writtenLogs.length,0);
});

it('suppresses deleted, read and reassigned message emails',async()=>{
  const event={type:'message',userId:'u1',read:false,actorId:'peer'};
  for(const notice of [null,{...event,read:true},{...event,userId:'other'}]){
    const db=makeDb({notice});
    const svc=createEmailNotificationService({getDb:()=>db,env:{NESTMATE_EMAIL_WEBHOOK_URL:'https://example.test'},
      fetchImpl:()=>assert.fail('unexpected email')});
    assert.equal((await svc.deliver('n',event)).outcome,'skipped_stale');
  }
});

it('rejects ambiguous email providers, insecure URLs and misspelled push settings',()=>{
  const {deploymentOptions}=require('./notificationConfig');
  assert.throws(()=>deploymentOptions({NESTMATE_MAIL_COLLECTION_ENABLED:'true',NESTMATE_EMAIL_WEBHOOK_URL:'https://example.test'}),/only one/);
  assert.throws(()=>deploymentOptions({NESTMATE_EMAIL_WEBHOOK_URL:'http://example.test'}),/HTTPS/);
  assert.throws(()=>deploymentOptions({NESTMATE_CHAT_PUSH_ENABLED:'yes'}),/true or false/);
  assert.equal(deploymentOptions({NESTMATE_CHAT_PUSH_ENABLED:'true'}).chatPush,true);
});
