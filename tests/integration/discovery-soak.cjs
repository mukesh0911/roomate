// Run against isolated demo Auth-free Firestore. Set FIRESTORE_EMULATOR_HOST
// and GCLOUD_PROJECT=demo-nestmate. Never clear a shared database.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { setTimeout: delay } = require('node:timers/promises');
const local = createRequire(require.resolve('../../app/functions/package.json'));
const projectId = process.env.GCLOUD_PROJECT;
assert.equal(projectId, 'demo-nestmate');
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^127\.0\.0\.1:\d+$/);
const { initializeApp, deleteApp } = local('firebase-admin/app');
const { getFirestore } = local('firebase-admin/firestore');
const { createDiscoveryV2, normalizePlace, normalizePerson } = local('./discoveryV2');
const { createAbuseService } = local('./abuseService');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const tag = randomUUID();
const paths = new Set();
const deps = { getDb: () => db, HttpsError: local('firebase-functions/v2/https').HttpsError };
const service = createDiscoveryV2(deps);
const uid = tag + 'viewer';
const read = (data) => service.read({ auth: { uid }, data });
async function write(records) {
  for (let i = 0; i < records.length; i += 400) {
    const batch = db.batch();
    for (const [path, value] of records.slice(i, i + 400)) {
      paths.add(path);
      if (value) batch.set(db.doc(path), value);
      else batch.delete(db.doc(path));
    }
    await batch.commit();
  }
}
async function budget() {
  const now = Date.now();
  const workers = Array.from({ length: 12 }, () => createAbuseService({ ...deps, now: () => now }));
  const results = await Promise.all(
    workers.map(async (service) => {
      const codes = [];
      for (let n = 0; n < 12; n++) {
        try {
          await service.consume({ auth: { uid } }, 'discovery', 120);
          codes.push('ok');
        } catch (error) {
          codes.push(error.code);
        }
      }
      return codes;
    }),
  );
  assert.equal(results.flat().filter((c) => c === 'ok').length, 120);
  assert.equal(results.flat().filter((c) => c === 'resource-exhausted').length, 24);
  console.log('PASS 12 independent workers, 120 grants and 24 denials');
}
async function run() {
  await budget();
  const config = db.doc('discoveryConfig/v2');
  if (!(await config.get()).exists) {
    await config.create({ ready: true });
    paths.add(config.path);
  }
  const now = Date.now(),
    cities = ['North', 'East', 'South'].map((x) => x + tag);
  const profile = {
    name: 'Resident',
    status: 'active',
    city: cities[0],
    localities: ['Central'],
    onboardingComplete: true,
    housingPreferences: { activeIntents: ['team_up'] },
    roommateDiscoveryEnabled: true,
    roommateDiscoveryConsentVersion: 1,
  };
  const records = [['users/' + uid, profile]];
  const expected = [[], [], []];
  for (let i = 0; i < 600; i++) {
    const id = tag + 'place' + i,
      ownerId = tag + 'owner' + (i % 36);
    const city = cities[i % 3],
      createdAt = now - i;
    const place = {
      ownerId,
      city,
      createdAt,
      updatedAt: createdAt,
      locality: 'Central',
      roomType: 'Private room',
      title: 'Home ' + i,
      monthlyRent: 9000 + i,
      status: 'active',
    };
    records.push(['listings/' + id, place], ['discoveryPlacesV2/' + id, normalizePlace(place)]);
    expected[i % 3].push(id);
    if (i < 36) {
      const owner = { ...profile, city, createdAt, updatedAt: createdAt };
      records.push(
        ['users/' + ownerId, owner],
        ['discoveryPeopleV2/' + ownerId, normalizePerson(owner)],
      );
    }
  }
  await write(records);
  const queries = [];
  for (const [i, city] of cities.entries()) {
    const filters = { city };
    const seen = [];
    let cursor;
    do {
      const query = { action: 'places', filters, limit: 24, ...(cursor ? { cursor } : {}) };
      const page = await read(query);
      if (!cursor) queries.push([query, expected[i].slice(0, 24)]);
      seen.push(...page.records.map((x) => x.id));
      assert.ok(seen.length <= 200);
      cursor = page.cursor;
    } while (cursor);
    assert.deepEqual(seen, expected[i]);
    const people = { action: 'people', filters, limit: 12 };
    const ids = Array.from({ length: 12 }, (_, n) => tag + 'owner' + (i + 3 * n));
    assert.deepEqual(
      (await read(people)).records.map((p) => p.uid),
      ids,
    );
    queries.push([people, ids]);
  }
  console.log('PASS 600 listings across three cities, 36 members, ordered pages');
  const seconds = Number(process.env.SOAK_SECONDS || 0);
  assert.ok(Number.isInteger(seconds) && seconds >= 0 && seconds <= 3600);
  const start = performance.now(),
    times = [];
  let next = 0;
  if (seconds) {
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        while (performance.now() - start < seconds * 1000) {
          const [query, ids] = queries[next++ % queries.length];
          const t = performance.now();
          const page = await read(query);
          times.push(Math.round(performance.now() - t));
          assert.deepEqual(
            page.records.map((x) => x.id || x.uid),
            ids,
          );
          await delay(250);
        }
      }),
    );
    times.sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        seconds,
        requests: times.length,
        p95: times[Math.ceil(0.95 * times.length) - 1],
        max: times.at(-1),
      }),
    );
  }
  // Replay old index entries after a block and a consent withdrawal.
  const id = tag + 'owner0',
    person = { action: 'person', id },
    home = { action: 'place', id: expected[0][0] };
  await db.doc('users/' + id).update({ roommateDiscoveryConsentVersion: 0 });
  await assert.rejects(read(person), { code: 'not-found' });
  assert.ok((await read(home)).record);
  await db.doc('users/' + id).update({ roommateDiscoveryConsentVersion: 1, blockedUserIds: [uid] });
  for (const query of [person, home]) await assert.rejects(read(query), { code: 'not-found' });
  console.log('PASS consent version and blocked direct links with stale projections');
}
run().finally(async () => {
  try {
    await write([...paths].map((path) => [path, null]));
  } finally {
    await deleteApp(app);
  }
});
