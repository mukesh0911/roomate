const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

function harness() {
  const removed = [];
  const prefixes = [];
  const initialization = [];
  let dbAccesses = 0;
  const ref = path => ({ path, id: path.split('/').at(-1), parent: { id: path.split('/')[0] } });
  const db = {
    doc: ref,
    collection: collection => ({ where: (field, operator, value) => ({ get: async () => ({
      docs: collection === 'listings' && field === 'ownerId' && value === 'alice'
        ? [{ ref: ref('listings/alice-room'), id: 'alice-room' }] : [],
    }) }) }),
    recursiveDelete: async document => { removed.push(document.path); },
  };
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const stubs = {
    './observability': { observed: (_name, handler) => handler },
    './connectionService': require('./connectionService'),
    './notificationConfig': require('./notificationConfig'),
    './discoveryV2': require('./discoveryV2'),
    './listingService': require('./listingService'),
    './staffService': require('./staffService'),
    './preferenceService': require('./preferenceService'),
    './identityService': require('./identityService'),
    './abuseService': require('./abuseService'),
    './newsletterService': require('./newsletterService'),
    './emailNotificationService': require('./emailNotificationService'),
    './chatPush': require('./chatPush'),
    './maintenanceService': require('./maintenanceService'),
    './discoverySignals': require('./discoverySignals'),
    'firebase-admin/app': { initializeApp(options) { initialization.push(options); } },
    'firebase-admin/auth': { getAuth: () => ({ deleteUser: async () => {} }) },
    'firebase-admin/firestore': { FieldValue:{serverTimestamp:()=>0},FieldPath:{documentId:()=> '__name__'}, getFirestore: () => { dbAccesses++; return db; } },
    'firebase-admin/storage': { getStorage: () => ({ bucket: () => ({ deleteFiles: async options => { prefixes.push(options.prefix); } }) }) },
    'firebase-functions/v2': { setGlobalOptions: () => {} },
    'firebase-functions/v2/https': { HttpsError, onCall: (_options, handler) => handler },
    'firebase-functions/v2/firestore': { onDocumentCreated: (_options, handler) => handler, onDocumentWritten: (_options, handler) => handler },
    'firebase-functions/v2/scheduler': {onSchedule:(_options,handler)=>handler},
    './accountJobs':require('./accountJobs'),
    './discoveryGateway': require('./discoveryGateway'),
    './accountDeletionService': require('./accountDeletionService'),
    './applicationChatService': require('./applicationChatService'),
    './sharedCompatibilityV3': require('./sharedCompatibilityV3'),
  };
  const exports = {};
  vm.runInNewContext(readFileSync(`${__dirname}/index.js`, 'utf8'), {
    require: name => { if (!stubs[name]) throw new Error(`Unexpected dependency ${name}`); return stubs[name]; },
    exports, process: { env: { GCLOUD_PROJECT: 'demo-nestmate-production-readiness' } },
    Date, console,
  });
  return { handlers: exports, removed, prefixes, initialization, dbAccesses: () => dbAccesses };
}
const auth = overrides => ({ uid: 'alice', token: { auth_time: Math.floor(Date.now() / 1000), ...overrides } });

test('Functions uses the configured default bucket without substituting an appspot bucket', async () => {
  const { initialization } = harness();
  assert.equal(initialization.length, 1);
  assert.equal(initialization[0], undefined);
  const { initializeApp, deleteApp } = require('firebase-admin/app');
  const previous = process.env.FIREBASE_CONFIG;
  process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'demo-configured-bucket', storageBucket: 'demo-configured-bucket.firebasestorage.app' });
  const app = initializeApp(undefined, 'workflow-bucket-regression');
  try { assert.equal(app.options.storageBucket, 'demo-configured-bucket.firebasestorage.app'); }
  finally { await deleteApp(app); if (previous === undefined) delete process.env.FIREBASE_CONFIG; else process.env.FIREBASE_CONFIG = previous; }
});

test('account deletion rejects unauthenticated, unconfirmed, stale and future sessions', async () => {
  const { handlers, dbAccesses } = harness();
  await assert.rejects(handlers.requestAccountDeletion({ data: { confirmation: 'DELETE' } }), { code: 'unauthenticated' });
  await assert.rejects(handlers.requestAccountDeletion({ auth: auth(), data: {} }), { code: 'invalid-argument' });
  await assert.rejects(handlers.requestAccountDeletion({ auth: auth({ auth_time: 1 }), data: { confirmation: 'DELETE' } }), { code: 'failed-precondition' });
  await assert.rejects(handlers.requestAccountDeletion({ auth: auth({ auth_time: Math.floor(Date.now() / 1000) + 600 }), data: { confirmation: 'DELETE' } }), { code: 'failed-precondition' });
  assert.equal(dbAccesses(), 0);
});
test('gated deletion cannot erase any data or staff row even with a valid recent session', async () => {
  const { handlers, removed, prefixes, dbAccesses } = harness();
  await assert.rejects(handlers.requestAccountDeletion({ auth: auth({ email: 'admin@example.test', email_verified: false }), data: { confirmation: 'DELETE' } }), { code: 'failed-precondition' });
  assert.equal(dbAccesses(), 0);
  assert.deepEqual(removed, []);
  assert.deepEqual(prefixes, []);
});
test('discovery rejects invalid document paths before reading private accounts', async () => {
  const { handlers, dbAccesses } = harness();
  for (const candidateId of ['', 'alice', 'other/path', 'a'.repeat(129)]) {
    await assert.rejects(handlers.getDiscoveryCompatibility({ auth: auth(), data: { candidateId } }), { code: 'invalid-argument' });
  }
  assert.equal(dbAccesses(), 0);
});
test('disabled deletion capabilities and job events cannot access privileged services', async () => {
  const { handlers, dbAccesses } = harness();
  const capability = await handlers.requestAccountDeletion({ auth: auth(), data: { action: 'capabilities' } });
  assert.equal(capability.available, false);
  assert.equal(capability.sharedHistory, 'retained_with_removed_account_identity');
  assert.deepEqual(await handlers.processAccountDeletionJob({ params: { uid: 'alice' } }), { blocked: true });
  assert.equal(dbAccesses(), 0);
});

test('abuseService rate limits readDiscovery, manageListingV2, submitRoomApplication, and manageNewsletterSubscription', async () => {
  const crypto = require('node:crypto');
  const rateDb = (() => {
    const store = new Map();
    const makeRef = (path) => ({ path,
      async get() { const value = store.get(path); return { exists: store.has(path), data: () => value, updateTime: value }; },
      async create(value) { assert.equal(store.has(path), false); store.set(path, value); },
      async update(value, precondition) { assert.equal(precondition.lastUpdateTime, store.get(path)); store.set(path, value); },
    });
    return {
      doc: makeRef,
      async runTransaction(fn) {
        const writes = [];
        const tx = {
          async get(ref) {
            const val = store.get(ref.path);
            return { exists: val !== undefined, data: () => val };
          },
          set(ref, value) { writes.push({ path: ref.path, value }); },
        };
        await fn(tx);
        for (const w of writes) store.set(w.path, w.value);
      },
      seedCount(op, uid, count) {
        const win = Math.floor(Date.now() / 60000);
        const key = 'operationLimits/' + crypto.createHash('sha256').update(op + ':' + uid).digest('hex');
        store.set(key, { window: win, count });
      },
    };
  })();
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const stubs = {
    './observability': { observed: (_name, handler) => handler },
    './connectionService': require('./connectionService'),
    './notificationConfig': require('./notificationConfig'),
    './discoveryV2': require('./discoveryV2'),
    './listingService': require('./listingService'),
    './staffService': require('./staffService'),
    './preferenceService': require('./preferenceService'),
    './identityService': require('./identityService'),
    './abuseService': require('./abuseService'),
    './newsletterService': require('./newsletterService'),
    './emailNotificationService': require('./emailNotificationService'),
    './chatPush': require('./chatPush'),
    './maintenanceService': require('./maintenanceService'),
    './discoverySignals': require('./discoverySignals'),
    'firebase-admin/app': { initializeApp() {} },
    'firebase-admin/auth': { getAuth: () => ({ deleteUser: async () => {} }) },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 0 }, FieldPath: { documentId: () => '__name__' }, getFirestore: () => rateDb },
    'firebase-admin/storage': { getStorage: () => ({ bucket: () => ({ deleteFiles: async () => {} }) }) },
    'firebase-functions/v2': { setGlobalOptions: () => {} },
    'firebase-functions/v2/https': { HttpsError, onCall: (_options, handler) => handler },
    'firebase-functions/v2/firestore': { onDocumentCreated: (_options, handler) => handler, onDocumentWritten: (_options, handler) => handler },
    'firebase-functions/v2/scheduler': { onSchedule: (_options, handler) => handler },
    './accountJobs': require('./accountJobs'),
    './discoveryGateway': require('./discoveryGateway'),
    './accountDeletionService': require('./accountDeletionService'),
    './applicationChatService': require('./applicationChatService'),
    './sharedCompatibilityV3': require('./sharedCompatibilityV3'),
  };
  const exports = {};
  vm.runInNewContext(readFileSync(`${__dirname}/index.js`, 'utf8'), {
    require: name => stubs[name],
    exports,
    process: { env: { GCLOUD_PROJECT: 'demo-nestmate-rate-limit' } },
    Date,
    console,
  });
  rateDb.seedCount('discovery', 'alice', 120);
  rateDb.seedCount('listing_manage', 'alice', 30);
  rateDb.seedCount('application_submit', 'alice', 20);
  rateDb.seedCount('newsletter_subscription', 'alice', 10);
  await assert.rejects(exports.readDiscovery({ auth: auth(), data: { action: 'places' } }), { code: 'resource-exhausted' });
  await assert.rejects(exports.manageListingV2({ auth: auth(), data: {} }), { code: 'resource-exhausted' });
  await assert.rejects(exports.submitRoomApplication({ auth: auth(), data: {} }), { code: 'resource-exhausted' });
  await assert.rejects(exports.manageNewsletterSubscription({ auth: auth(), data: {} }), { code: 'resource-exhausted' });
});
