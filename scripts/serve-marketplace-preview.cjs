// Local demo only. Never imports, resets or writes production data.
const { createRequire } = require('node:module');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fromFunctions = createRequire(path.resolve('app/functions/package.json'));
const project = process.env.GCLOUD_PROJECT;
if (project !== 'demo-nestmate-workflows') throw Error('The isolated demo project is required.');
for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env[key] || '')) throw Error('Loopback demo emulators are required.');
}
const { initializeApp } = fromFunctions('firebase-admin/app');
const { getAuth } = fromFunctions('firebase-admin/auth');
const { getFirestore, FieldValue } = fromFunctions('firebase-admin/firestore');
const { HttpsError } = fromFunctions('firebase-functions/v2/https');
initializeApp({ projectId: project });
const db = getFirestore(), auth = getAuth(), children = [];
const password = 'NestMateLocal123!';
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
async function main() {
  const users = [
    ['preview_seeker', 'seeker@nestmate.local', 'Preview Seeker', ['find_room', 'team_up']],
    ['preview_host', 'host@nestmate.local', 'Preview Host', ['have_room']],
    ['preview_reviewer', 'reviewer@nestmate.local', 'Preview Reviewer', []],
  ];
  for (const [uid, email, name, intents] of users) {
    try { await auth.createUser({ uid, email, displayName: name, emailVerified: true, password }); }
    catch (error) { if (error.code !== 'auth/uid-already-exists' && error.code !== 'auth/email-already-exists') throw error; }
    await db.doc('users/' + uid).set({ name, city: 'Pune', localities: ['Baner'], status: 'active',
      bio: 'A local preview account for trying NestMate housing journeys.', profession: 'Professional',
      budget: 18000, onboardingComplete: true, preferencesComplete: true, connectsUsed: 0,
      isVerified: uid === 'preview_host', roommateDiscoveryEnabled: uid !== 'preview_reviewer',
      housingPreferences: { activeIntents: intents, budgetMin: 5000, budgetMax: 18000, ...(uid === 'preview_host' ? { associatedListingId: 'preview-room' } : {}) },
      personalLifestyle: { version: 1, answers: { diet: 'veg', smoking: 'never', sleep: 'early', pets: 'no', cleanliness: 'regular', guests: 'sometimes' } },
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await db.doc('admins/reviewer@nestmate.local').set({ role: 'admin', active: true, enabled: true });
  await db.doc('verifications/preview_host').set({ status: 'APPROVED', declaredName: 'Preview Host' });
  await db.doc('listings/preview-room').set({ ownerId: 'preview_host', title: 'Preview room in Baner',
    description: 'Local demo inventory for testing requests, applications, availability and listing reviews.',
    city: 'Pune', locality: 'Baner', roomType: 'Private room', flatType: '2BHK', furnishing: 'Furnished',
    monthlyRent: 12000, partnerShare: 12000, totalRent: 12000, priceUnit: 'room', deposit: 24000,
    availableFrom: '2026-11-25', status: 'active', ownerVerified: true, isLiveInRoom: true,
    preferredGender: 'Any', houseRules: ['No smoking inside'], amenities: ['Wi-Fi', 'Washing machine'],
    screeningQuestions: ['When would you like to move?'],
    images: ['http://127.0.0.1:3001/photos/02-private-room.webp'],
    publicationVersion: 2, contentApprovedVersion: 'local-preview-approved',
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), lastConfirmedAt: FieldValue.serverTimestamp(),
  });
  await db.doc('discoveryConfig/v2').set({ ready: true, backendReleaseVersion: 'marketplace-v2', deployedAcceptance: false });
  const projections = require('../app/functions/discoveryV2').createDiscoveryV2({ getDb: () => db, HttpsError });
  await projections.project('listings', 'preview-room');
  for (const [uid] of users) await projections.project('users', uid);
  // Exercise populated application screens through the real local service.
  const applications = require('../app/functions/applicationChatService').createApplicationChatService({ getDb: () => db, fieldValue: FieldValue, HttpsError });
  await applications.submitRoomApplication({ auth: { uid: 'preview_seeker' }, data: {
    listingId: 'preview-room', note: 'I would like to discuss this local preview room.',
    answers: { 'When would you like to move?': 'Next month' },
  } });
  const environment = { ...process.env, VITE_FIREBASE_API_KEY: 'demo-key', VITE_FIREBASE_AUTH_DOMAIN: project + '.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: project, VITE_FIREBASE_STORAGE_BUCKET: project + '.appspot.com', VITE_FIREBASE_MESSAGING_SENDER_ID: '123456',
    VITE_FIREBASE_APP_ID: 'demo-app', VITE_USE_FIREBASE_EMULATORS: 'true', VITE_FIREBASE_AUTH_EMULATOR_PORT: '19080',
    VITE_FIRESTORE_EMULATOR_PORT: '18180', VITE_FIREBASE_STORAGE_EMULATOR_PORT: '19180', VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT: '19501' };
  const services = [
    [path.resolve('scripts/test-callable-server.cjs')],
    [path.resolve('app/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '3001', '--strictPort'],
  ];
  for (const args of services) {
    const child = spawn(process.execPath, args, { cwd: args.length > 1 ? path.resolve('app') : process.cwd(), env: environment, windowsHide: true, stdio: 'ignore' });
    children.push(child);
    child.on('error', () => { console.error('Local preview service could not start.'); stop(1); });
    child.on('exit', code => { if (!stopping) { console.error('Local preview service stopped:', code); stop(code || 1); } });
  }
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const [ui, backend] = await Promise.all([fetch('http://127.0.0.1:3001/src/main.tsx'), fetch('http://127.0.0.1:19501/' + project + '/us-central1/readDiscoveryV2')]);
      if (ui.ok && backend.status === 400) {
        console.log('PASS Local original-UI preview ready: http://127.0.0.1:3001/');
        if (process.argv.includes('--audit')) {
          const audit = spawn(process.execPath, [path.resolve('scripts/audit-accessibility.cjs')], { windowsHide: true, stdio: 'inherit' });
          children.push(audit);
          audit.on('error', () => stop(1));
          audit.on('exit', code => {
            if (code !== 0) { stop(Number.isInteger(code) ? code : 1); return; }
            const mobile = spawn(process.execPath, [path.resolve('scripts/test-mobile-beta-ui.cjs')], { windowsHide: true, stdio: 'inherit' });
            children.push(mobile);
            mobile.on('error', () => stop(1));
            mobile.on('exit', result => stop(Number.isInteger(result) ? result : 1));
          });
          return;
        }
        console.log('PASS Demo sign-ins: seeker@nestmate.local, host@nestmate.local, reviewer@nestmate.local');
        console.log('PASS Local-only password: ' + password);
        console.log('PASS Stop with Ctrl+C. Emulator data is temporary; production is untouched.');
        return;
      }
    } catch { /* Wait for local child services. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw Error('Local preview services did not become ready.');
}
main().catch(error => { console.error(error.message); stop(1); });
