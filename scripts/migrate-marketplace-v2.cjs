// Additive projection-only migration. No account, listing, consent or history rewrite.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { createRequire } = require('node:module');
const fromFunctions = createRequire(path.resolve('app/functions/package.json'));
const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app');
const { getFirestore, FieldValue } = fromFunctions('firebase-admin/firestore');
const { createDiscoveryV2 } = require('../app/functions/discoveryV2');
const arg = name => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
async function main() {
  const projectId = arg('project');
  if (!projectId) throw Error('Provide --project=PROJECT. Default operation is a dry run.');
  const apply = process.argv.includes('--apply');
  const emulator = !!process.env.FIRESTORE_EMULATOR_HOST && projectId.startsWith('demo-');
  if (process.env.FIRESTORE_EMULATOR_HOST && !emulator) throw Error('Emulator migrations require a demo- project.');
  if (apply && !emulator && process.env.NESTMATE_MIGRATION_APPROVED_PROJECT !== projectId) throw Error('Production apply requires separately approved project authorization. No writes performed.');
  const app = initializeApp({ projectId }, 'marketplace-migration'), db = getFirestore(app);
  const service = createDiscoveryV2({ getDb: () => db, HttpsError: Error });
  const rows = [], counts = { users: 0, listings: 0, legacyLifestyle: 0 }, digest = crypto.createHash('sha256');
  try {
    for (const collection of ['users', 'listings']) {
      let cursor;
      do {
        let query = db.collection(collection).orderBy('__name__').limit(250);
        if (cursor) query = query.startAfter(cursor);
        const page = await query.get();
        for (const snap of page.docs) {
          counts[collection]++; rows.push([collection, snap.id]);
          digest.update(JSON.stringify([collection, snap.id, snap.updateTime?.toMillis()]));
          if (collection === 'users' && snap.data().quizAnswers && !snap.data().personalLifestyle) counts.legacyLifestyle++;
        }
        cursor = page.size === 250 ? page.docs.at(-1) : null;
      } while (cursor);
    }
    const sourceHash = digest.digest('hex');
    const before = { sourceUsers: counts.users, sourceListings: counts.listings, peopleProjections: (await db.collection('discoveryPeopleV2').count().get()).data().count, placeProjections: (await db.collection('discoveryPlacesV2').count().get()).data().count };
    const output = path.resolve(arg('output') || '.artifacts/marketplace-v2-migration.json');
    if (apply && !emulator) {
      const manifest = JSON.parse(fs.readFileSync(arg('manifest') || '', 'utf8'));
      if (manifest.projectId !== projectId || manifest.sourceHash !== sourceHash || manifest.applied) throw Error('Reviewed dry-run manifest does not match current source. Generate and review a fresh dry run.');
    }
    let completed = 0;
    const checkpoint = output + '.checkpoint.json';
    let resume = {};
    if (apply && fs.existsSync(checkpoint)) resume = JSON.parse(fs.readFileSync(checkpoint, 'utf8'));
    if (resume.projectId && (resume.projectId !== projectId || resume.sourceHash !== sourceHash)) throw Error('Checkpoint belongs to a different source. Review a new migration.');
    if (apply) {
      for (const [collection, id] of rows) {
        if (completed++ < (resume.completed || 0)) continue;
        await service.project(collection, id); // Transaction rereads the latest source; late events cannot restore stale fields.
        if (completed % 100 === 0) { fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(checkpoint, JSON.stringify({ projectId, sourceHash, completed })); }
      }
      await db.doc('discoveryConfig/v2').set({ ready: true, deployedAcceptance: false, sourceHash, counts, completedAt: FieldValue.serverTimestamp() }, { merge: true });
      await db.doc('discoverySignals/global').set({ updatedAt: FieldValue.serverTimestamp() });
    }
    const after = apply ? { sourceUsers: (await db.collection('users').count().get()).data().count, sourceListings: (await db.collection('listings').count().get()).data().count, peopleProjections: (await db.collection('discoveryPeopleV2').count().get()).data().count, placeProjections: (await db.collection('discoveryPlacesV2').count().get()).data().count } : null;
    const result = { before, after, schemaVersion: 2, projectId, sourceHash, counts, applied: apply, generatedAt: new Date().toISOString(), writes: apply ? 'Derived V2 projections and readiness marker only' : 'None', preserved: ['accounts', 'source listings', 'saved IDs', 'applications', 'consents', 'chat history', 'legacy answers', 'lifetime counters'] };
    fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ...result, output }, null, 2));
  } finally { await deleteApp(app); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
