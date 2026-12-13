#!/usr/bin/env node
const assert = require('node:assert/strict');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { BY_KEY: P, IDS } = require('../data/emulator-universe.cjs');

const PROJECT_ID = 'demo-nestmate';

function requireLocalEmulators() {
  for (const name of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
    assert.match(process.env[name] || '', /^(127\.0\.0\.1|localhost):\d+$/, `${name} must be a local emulator`);
  }
  assert.equal(process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT, PROJECT_ID);
}

async function signIn(persona) {
  const response = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: persona.email, password: persona.password, returnSecureToken: true }),
    }
  );
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.idToken;
}

async function callDeletion(idToken, confirmation) {
  return fetch(`http://127.0.0.1:15001/${PROJECT_ID}/us-central1/requestAccountDeletion`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ data: { confirmation } }),
  });
}

async function seedDeletionFixture(db, auth, bucket, user) {
  const peer = P.OWNER_A.uid;
  await auth.createUser({ uid: user.uid, email: user.email, password: user.password, emailVerified: true });
  const createdAt = Timestamp.now();
  const entries = {
    [`users/${user.uid}`]: { name: 'Disposable fixture', email: user.email, status: 'active' },
    [`users/${peer}`]: { name: 'Retained peer', status: 'active' },
    [`privateUserData/${user.uid}`]: { email: user.email },
    [`userContacts/${user.uid}`]: { email: user.email },
    [`connections/${IDS.CONNECTION_DELETE}`]: { fromUserId: user.uid, toUserId: peer, status: 'accepted' },
    [`acceptedPairs/${user.uid}_${peer}`]: { user1: user.uid, user2: peer },
    [`acceptedPairs/${peer}_${user.uid}`]: { user1: peer, user2: user.uid },
    [`chatRooms/${IDS.CHAT_DELETE}`]: { participants: [user.uid, peer], unlocked: true, lastMessageAt: createdAt },
    [`chatRooms/${IDS.CHAT_DELETE}/messages/qa_msg_delete`]: { senderId: user.uid, senderName: 'Disposable fixture', content: 'Delete me', createdAt },
    'notifications/qa_notif_delete': { userId: user.uid, type: 'system', createdAt },
    'reports/qa_report_delete': { reporterId: user.uid, targetId: peer, status: 'pending' },
    'reviews/qa_review_delete': { authorId: user.uid, targetUserId: peer, rating: 4 },
    [`accountExports/${user.uid}`]: { status: 'complete', generation: 'fixture' },
  };
  const batch = db.batch();
  for (const [path, data] of Object.entries(entries)) batch.set(db.doc(path), data);
  await batch.commit();
  await Promise.all([
    bucket.file(`profiles/${user.uid}/qa-delete-fixture.txt`).save('emulator-only fixture'),
    bucket.file(`accountExports/${user.uid}/fixture/export_fixture.ndjson.gz`).save('emulator-only export'),
  ]);
}

async function main() {
  requireLocalEmulators();
  const app = getApps()[0] || initializeApp({ projectId: PROJECT_ID, storageBucket: `${PROJECT_ID}.appspot.com` });
  const db = getFirestore(app);
  const auth = getAuth(app);
  const bucket = getStorage(app).bucket();
  const user = P.DISPOSABLE_USER;
  await seedDeletionFixture(db, auth, bucket, user);

  assert.equal((await db.doc(`users/${user.uid}`).get()).exists, true, 'fixture user must exist');
  assert.equal((await db.doc(`chatRooms/${IDS.CHAT_DELETE}/messages/qa_msg_delete`).get()).exists, true, 'nested message fixture must exist');
  assert.equal((await bucket.file(`profiles/${user.uid}/qa-delete-fixture.txt`).exists())[0], true, 'storage fixture must exist');

  const idToken = await signIn(user);
  const invalid = await callDeletion(idToken, 'delete');
  const invalidBody = await invalid.json();
  assert.equal(invalid.status, 400, `invalid confirmation should fail: ${JSON.stringify(invalidBody)}`);
  assert.equal((await db.doc(`users/${user.uid}`).get()).exists, true, 'invalid request must not mutate account');

  const response = await callDeletion(idToken, 'DELETE');
  const responseBody = await response.json();
  assert.equal(response.status, 200, JSON.stringify(responseBody));
  assert.deepEqual(responseBody, { result: { jobId: user.uid, status: 'queued', deleted: false } });

  const job = db.doc(`accountDeletionJobs/${user.uid}`);
  const deadline = Date.now() + 90000;
  let state;
  do {
    state = (await job.get()).data();
    if (state?.status === 'complete') break;
    await new Promise(resolve => setTimeout(resolve, 1000));
  } while (Date.now() < deadline);
  assert.equal(state?.status, 'complete', `deletion worker stopped in phase ${state?.phase}`);

  await assert.rejects(() => auth.getUser(user.uid), error => error.code === 'auth/user-not-found');

  const directPaths = [
    `privateUserData/${user.uid}`,
    `userContacts/${user.uid}`,
    `accountExports/${user.uid}`,
    `connections/${IDS.CONNECTION_DELETE}`,
    `acceptedPairs/${user.uid}_${P.OWNER_A.uid}`,
    `acceptedPairs/${P.OWNER_A.uid}_${user.uid}`,
    'notifications/qa_notif_delete',
    'reports/qa_report_delete',
    'reviews/qa_review_delete',
  ];
  for (const path of directPaths) {
    assert.equal((await db.doc(path).get()).exists, false, `${path} should be deleted`);
  }

  assert.equal((await bucket.file(`profiles/${user.uid}/qa-delete-fixture.txt`).exists())[0], false, 'profile files should be deleted');
  assert.equal((await bucket.file(`accountExports/${user.uid}/fixture/export_fixture.ndjson.gz`).exists())[0], false, 'export files should be deleted');
  const account = (await db.doc(`users/${user.uid}`).get()).data();
  assert.equal(account.status, 'deleted');
  assert.equal(account.email, undefined);
  const history = (await db.doc(`chatRooms/${IDS.CHAT_DELETE}/messages/qa_msg_delete`).get()).data();
  assert.equal(history.content, 'Delete me');
  assert.equal(history.senderName, 'Deleted member');
  assert.equal(history.deletedSender, true);
  console.log(`ACCOUNT_DELETION_OK firestore=${directPaths.length} auth=deleted storage=deleted history=retained_anonymized`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
