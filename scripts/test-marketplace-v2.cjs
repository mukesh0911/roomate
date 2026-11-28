// Current acceptance: real Firestore/Storage rules, trusted services and independent browser principals.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { createRequire } = require('node:module'), { spawn } = require('node:child_process');
const appRequire = createRequire(path.resolve('app/package.json')), functionsRequire = createRequire(path.resolve('app/functions/package.json'));
const { initializeTestEnvironment, assertFails, assertSucceeds } = appRequire('@firebase/rules-unit-testing');
const sdk = appRequire('firebase/firestore');
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = functionsRequire('firebase-admin/firestore');
const { HttpsError } = functionsRequire('firebase-functions/v2/https');
const project = process.env.GCLOUD_PROJECT, results = [];
function sourceHash() {
 const hash = require('node:crypto').createHash('sha256');
 const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) { const file = path.join(dir,e.name); if (e.isDirectory() && !['node_modules','.workflow-tests'].includes(e.name)) walk(file); else if (e.isFile() && /\.(tsx?|js|css|rules)$/.test(e.name)) hash.update(file).update(fs.readFileSync(file)); } };
 walk('app/src'); walk('app/functions'); hash.update(fs.readFileSync('app/firestore.rules')).update(fs.readFileSync('app/storage.rules')); return hash.digest('hex');
}
const revisionHash = sourceHash();
const output = path.resolve('.artifacts/marketplace-v2');
fs.mkdirSync(output, { recursive: true });
const report = () => fs.writeFileSync(path.join(output, process.argv.includes('--browser-only') ? 'acceptance-browser.json' : 'acceptance.json'), JSON.stringify({ generatedAt: new Date().toISOString(), project, sourceHash: revisionHash, results, boundary: 'Local demo emulators and real SDK callable wrappers; deployed triggers, remote indexes, email and OAuth need staging acceptance.' }, null, 2));
async function step(name, run) { try { await run(); results.push({ name, status: 'PASS' }); console.log('PASS ' + name); } catch (e) { results.push({ name, status: 'FAIL', error: e.message }); console.error('FAIL ' + name + ': ' + e.message); throw e; } finally { report(); } }
const person = name => ({ name, status: 'active', city: 'Pune', localities: ['Baner'], budget: 20000, onboardingComplete: true, roommateDiscoveryEnabled: true, housingPreferences: { activeIntents: ['team_up'] }, blockedUserIds: [], connectsUsed: 5, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
const place = ownerId => ({ ownerId, title: 'Baner garden room', city: 'Pune', locality: 'Baner', status: 'active', ownerVerified: true, preferredGender: 'Any', roomType: 'Private room', flatType: '2BHK', furnishing: 'Furnished', description: 'A real room fixture in a shared home.', monthlyRent: 12000, partnerShare: 12000, totalRent: 12000, priceUnit: 'room', deposit: 0, images: [], isLiveInRoom: false, houseRules: [], amenities: [], screeningQuestions: ['When would you like to move?'], availableFrom: '2026-11-01', createdAt: Timestamp.now(), lastConfirmedAt: Timestamp.now(), updatedAt: Timestamp.now() });
async function main() {
  if (!project?.startsWith('demo-')) throw Error('Explicit demo project required.');
  for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key] || '')) throw Error('Loopback emulators required.');
  const admin = initializeApp({ projectId: project }, 'marketplace-v2-acceptance'), db = getFirestore(admin);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':'), [storageHost, storagePort] = process.env.FIREBASE_STORAGE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: project, firestore: { host, port: Number(port) }, storage: { host: storageHost, port: Number(storagePort) } });
  const connection = require('../app/functions/connectionService').createConnectionService({ getDb: () => db, fieldValue: FieldValue, HttpsError });
  const discovery = require('../app/functions/discoveryV2').createDiscoveryV2({ getDb: () => db, HttpsError });
  const listing = require('../app/functions/listingService').createListingService({ getDb: () => db, fieldValue: FieldValue, HttpsError });
  const applications = require('../app/functions/applicationChatService').createApplicationChatService({ getDb: () => db, fieldValue: FieldValue, HttpsError });
  const staff = require('../app/functions/staffService').createStaffService({ getDb: () => db, fieldValue: FieldValue, HttpsError });
  const req = (uid, data) => ({ auth: { uid }, data });
  const staffReq = (uid, data) => ({ auth: { uid, token: { email: uid + '@workflow.test', email_verified: true } }, data });
  const aDb = env.authenticatedContext('a').firestore(), bDb = env.authenticatedContext('b').firestore();
  try {
    await env.clearFirestore();
    for (const uid of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'newbie', 'administrator', 'moderator']) await db.doc(`users/${uid}`).set(person(uid));
    await db.doc('users/newbie').update({ onboardingComplete: false, city: '', localities: [], roommateDiscoveryEnabled: false, housingPreferences: { activeIntents: [] } });
    await db.doc('admins/administrator@workflow.test').set({ role: 'admin', active: true });
    await db.doc('admins/moderator@workflow.test').set({ role: 'moderator', active: true });
    await db.doc('discoveryConfig/v2').set({ ready: true });
    await db.doc('listings/room').set(place('b'));
    await discovery.project('listings', 'room');
    for (const uid of ['a', 'b', 'c']) await discovery.project('users', uid);

    if (!process.argv.includes('--browser-only')) {
    await step('Concurrent reverse requests create one record, one charge and one recipient notification', async () => {
      const [one, two] = await Promise.all([connection.sendConnectionRequest(req('a', { toUserId: 'b', note: 'Hello from Alice' })), connection.sendConnectionRequest(req('b', { toUserId: 'a', note: 'Hello from the host' }))]);
      assert.equal(one.connectionId, two.connectionId);
      assert.equal((await db.collection('connections').get()).size, 1);
      const period = new Date().toISOString().slice(0, 7);
      const ledgers = await Promise.all(['a', 'b'].map(uid => db.doc(`requestAllowances/${uid}/months/${period}`).get()));
      assert.equal(ledgers.reduce((n, s) => n + (s.data()?.used || 0), 0), 1);
      assert.equal((await db.collection('notifications').get()).size, 1);
      assert.equal((await db.doc('users/a').get()).data().connectsUsed, 5);
    });
    await step('Browser and staff clients cannot forge requests or monthly allowance records', async () => {
      await assertFails(sdk.setDoc(sdk.doc(aDb, 'connections', 'forged'), { fromUserId: 'a', toUserId: 'c', status: 'pending' }));
      await assertFails(sdk.setDoc(sdk.doc(aDb, 'requestAllowances', 'a', 'months', '2099-01'), { used: 0 }));
      await assertFails(sdk.getDoc(sdk.doc(env.unauthenticatedContext().firestore(), 'users', 'b')));
      await assertFails(sdk.getDoc(sdk.doc(aDb, 'users', 'b')));
    });
    await step('Monthly limit uses server time and renews without converting lifetime counters', async () => {
      let clock = Date.UTC(2030, 0, 31, 23, 59, 59);
      const service = require('../app/functions/connectionService').createConnectionService({ getDb: () => db, fieldValue: FieldValue, HttpsError, now: () => clock });
      for (const target of ['c', 'd', 'e', 'f', 'g']) await service.sendConnectionRequest(req('a', { toUserId: target, note: 'Hello, looking for a home' }));
      await assert.rejects(service.sendConnectionRequest(req('a', { toUserId: 'h', note: 'Hello' })), e => e.code === 'resource-exhausted');
      clock += 1000; await service.sendConnectionRequest(req('a', { toUserId: 'h', note: 'Hello in the new month' }));
      assert.equal((await service.getRequestAllowance(req('a', {}))).remaining, 4);
      assert.equal((await db.doc('users/a').get()).data().connectsUsed, 5);
    });
    await step('Legacy premium flags cannot bypass five monthly outbound requests or suppress usage accounting', async () => {
      const uid = 'legacy_premium_quota'; await db.doc('users/' + uid).set({ ...person('Legacy Account'), isPremium: true });
      for (const target of ['c', 'd', 'e', 'f', 'g']) await connection.sendConnectionRequest(req(uid, { toUserId: target, note: 'Looking for a home' }));
      await assert.rejects(connection.sendConnectionRequest(req(uid, { toUserId: 'h', note: 'A sixth request' })), error => error.code === 'resource-exhausted');
      const allowance = await connection.getRequestAllowance(req(uid, {})); assert.equal(allowance.used, 5); assert.equal(allowance.remaining, 0); assert.equal(allowance.existingEntitlement, false);
      await connection.sendConnectionRequest(req(uid, { toUserId: 'c', note: 'Retry existing request' })); assert.equal((await connection.getRequestAllowance(req(uid, {}))).used, 5);
      assert.equal((await db.doc('users/' + uid).get()).data().isPremium, true); assert.equal((await db.collection('connections').where('fromUserId', '==', uid).get()).size, 5);
    });
    await step('Decline prevents another unsolicited request but allows recipient initiation', async () => {
      const connectionDoc = (await db.collection('connections').where('fromUserId', '==', 'a').where('toUserId', '==', 'c').get()).docs[0];
      await connectionDoc.ref.update({ status: 'rejected' });
      await assert.rejects(connection.sendConnectionRequest(req('a', { toUserId: 'c', note: 'Again' })), e => e.code === 'failed-precondition');
      await connection.sendConnectionRequest(req('c', { toUserId: 'a', note: 'I would like to reopen' }));
    });
    await step('Incomplete members can browse people without publishing or answering a quiz', async () => {
      const result = await discovery.read(req('newbie', { action: 'people' }));
      assert.ok(result.records.length > 0); assert.equal((await db.doc('users/newbie').get()).data().roommateDiscoveryEnabled, false);
      const serialized = JSON.stringify(result); assert.ok(!serialized.includes('quizAnswers')); assert.ok(!serialized.includes('personalLifestyle')); assert.ok(!serialized.includes('householdExpectations'));
      assert.ok(result.records.every(r => r.fit.score === null));
    });
    await step('Discovery filters before output pagination and binds continuation to viewer and filters', async () => {
      for (let i = 0; i < 28; i++) { const p = { ...place('b'), title: 'Inventory ' + i, monthlyRent: 9000 + i * 1000, partnerShare: 9000 + i * 1000, totalRent: 9000 + i * 1000, locality: i === 26 ? 'Adyar' : 'Baner', createdAt: Timestamp.fromMillis(Date.now() - i * 1000) }; await db.doc(`listings/inventory_${i}`).set(p); await discovery.project('listings', `inventory_${i}`); }
      const result = await discovery.read({ data: { action: 'places', filters: { localityId: 'adyar', max: 40000 }, limit: 1 } });
      assert.equal(result.records.length, 1); assert.equal(result.records[0].locality, 'Adyar');
      await assert.rejects(discovery.read(req('a', { action: 'places', filters: { localityId: 'baner' }, cursor: result.cursor })), e => e.code === 'failed-precondition');
      const rent = await discovery.read({ data: { action: 'places', filters: { city: 'Pune', priceUnit: 'room', sort: 'rent_asc', min: 15000, max: 18000 } } });
      assert.deepEqual(rent.records.map(r => r.rentAmount), [15000, 16000, 17000, 18000]);
      await assert.rejects(discovery.read({ data: { action: 'places', filters: { sort: 'rent_asc' } } }), e => e.code === 'invalid-argument');
    });
    await step('Stable detail loads independently and immediately excludes removed or private records', async () => {
      assert.equal((await discovery.read({ data: { action: 'place', id: 'inventory_26' } })).record.id, 'inventory_26');
      await db.doc('listings/inventory_26').update({ status: 'filled' });
      await assert.rejects(discovery.read({ data: { action: 'place', id: 'inventory_26' } }), e => e.code === 'not-found');
      await db.doc('users/c').update({ roommateDiscoveryEnabled: false });
      await assert.rejects(discovery.read(req('a', { action: 'person', id: 'c' })), e => e.code === 'not-found');
    });
    await step('Applications remain independent from communication and selection never fills inventory', async () => {
      const one = await applications.submitRoomApplication(req('d', { listingId: 'room', note: 'I would like to apply', answers: { 'When would you like to move?': 'Next week' } }));
      const two = await applications.submitRoomApplication(req('e', { listingId: 'room', note: 'Interested in this room', answers: { 'When would you like to move?': 'This month' } }));
      await applications.decideRoomApplication(req('b', { applicationId: one.applicationId, nextStatus: 'shortlisted' }));
      await applications.decideRoomApplication(req('b', { applicationId: one.applicationId, nextStatus: 'selected' }));
      assert.equal((await db.doc('listings/room').get()).data().status, 'active');
      assert.equal((await db.doc('listingPairs/d_b').get()).exists, false);
      assert.equal((await db.doc(`applications/${two.applicationId}`).get()).data().status, 'pending');
      const app = (await db.doc(`applications/${one.applicationId}`).get()).data(); assert.equal(app.scoringVersion, require('../app/functions/sharedCompatibilityV3').FIT_VERSION); assert.equal(app.fit.engineVersion, require('../app/functions/sharedCompatibilityV3').FIT_VERSION);
      await assert.rejects(applications.decideRoomApplication(req('f', { applicationId: one.applicationId, nextStatus: 'rejected' })));
    });
    await step('Request decisions reuse application conversations, require current recipient consent and retry without extra charges', async () => {
      const request = await connection.sendConnectionRequest(req('f', { toUserId: 'b', listingId: 'room', note: 'Can we discuss this room?' }));
      const application = await applications.submitRoomApplication(req('f', { listingId: 'room', note: 'My application', answers: { 'When would you like to move?': 'Next week' } }));
      await assert.rejects(connection.decideConnectionRequest(req('f', { connectionId: request.connectionId, status: 'accepted' })), e => e.code === 'permission-denied');
      await db.doc('users/b').update({ blockedUserIds: ['f'] });
      await assert.rejects(connection.decideConnectionRequest(req('b', { connectionId: request.connectionId, status: 'accepted' })), e => e.code === 'permission-denied');
      await db.doc('users/b').update({ blockedUserIds: [] });
      const result = await connection.decideConnectionRequest(req('b', { connectionId: request.connectionId, status: 'accepted' }));
      assert.equal(result.roomId, application.roomId); assert.equal((await db.doc('chatRooms/' + result.roomId).get()).data().unlocked, true);
      const repeated = await connection.decideConnectionRequest(req('b', { connectionId: request.connectionId, status: 'accepted' }));
      assert.equal(repeated.roomId, result.roomId); assert.equal(repeated.reused, true);
      assert.equal((await db.doc('listingPairs/f_b').get()).data().connectionId, request.connectionId);
      assert.equal((await db.doc('acceptedPairs/f_b').get()).exists, false);
      assert.equal((await db.doc('listings/room').get()).data().status, 'active');
      const period = new Date().toISOString().slice(0, 7); assert.equal((await db.doc(`requestAllowances/f/months/${period}`).get()).data().used, 1);
      await db.doc('users/b').update({ 'communicationRevokedAt.f': Timestamp.fromMillis(Date.now() + 1000) });
      await assert.rejects(connection.decideConnectionRequest(req('b', { connectionId: request.connectionId, status: 'accepted' })), e => e.code === 'failed-precondition');
    });
    await step('Versioned content approval requires independent identity approval and preserves live content during edits', async () => {
      const fields = { ...place('b'), images: ['http://127.0.0.1:4186/photos/02-private-room.webp'] };
      await db.doc('listings/review').set({ ...fields, title: 'Original approved room', publicationVersion: 2, contentApprovedVersion: 'original' });
      const staged = await listing.manage(req('b', { action: 'submit', listingId: 'review', authority: true, expectedVersion: '', fields: { ...fields, title: 'New reviewed room' } }));
      assert.equal((await db.doc('listings/review').get()).data().title, 'Original approved room');
      await assert.rejects(listing.review(staffReq('moderator', { listingId: 'review', version: staged.version, approve: true })), e => e.code === 'failed-precondition');
      await db.doc('users/b').update({ isVerified: true }); await db.doc('verifications/b').set({ status: 'APPROVED' });
      await assert.rejects(listing.review(staffReq('moderator', { listingId: 'review', version: 'stale', approve: true })), e => e.code === 'failed-precondition');
      await listing.review(staffReq('moderator', { listingId: 'review', version: staged.version, approve: true }));
      assert.equal((await db.doc('listings/review').get()).data().title, 'New reviewed room');
      await assertFails(sdk.updateDoc(sdk.doc(bDb, 'listings/review'), { title: 'Bypass' }));
      await assertFails(sdk.getDoc(sdk.doc(env.authenticatedContext('moderator', { email: 'moderator@workflow.test', email_verified: true }).firestore(), 'verifications/b')));
      await assert.rejects(listing.manage(req('b', { action: 'save', listingId: 'review', expectedVersion: '', authority: true, fields })), e => e.code === 'failed-precondition');
      await db.doc('users/b').update({isVerified:false});
      await assert.rejects(discovery.read(req('a',{action:'place',id:'review'})),e=>e.code==='not-found');
      await db.doc('users/b').update({isVerified:true});
    });
    await step('Staff support updates enforce capability and stale-version protection', async () => {
      await db.doc('supportTickets/ticket').set({ userId: 'a', status: 'open', message: 'Please help me with my account' });
      await assert.rejects(staff.updateSupport(staffReq('a', { ticketId: 'ticket', status: 'resolved', expectedStatus: 'open', note: 'Handled' })), e => e.code === 'permission-denied');
      await staff.updateSupport(staffReq('moderator', { ticketId: 'ticket', status: 'in_review', expectedStatus: 'open', note: 'Investigating account setup' }));
      await assert.rejects(staff.updateSupport(staffReq('moderator', { ticketId: 'ticket', status: 'resolved', expectedStatus: 'open', note: 'Stale' })), e => e.code === 'failed-precondition');
    });
    await step('Server rollback switches stop mutations without reopening private reads', async () => {
      await db.doc('discoveryConfig/v2').update({ 'operations.requests': false });
      await assert.rejects(connection.sendConnectionRequest(req('h', { toUserId: 'i', note: 'Hello there' })), e => e.code === 'failed-precondition');
      await assertFails(sdk.getDoc(sdk.doc(aDb,'users/b')));
      await db.doc('discoveryConfig/v2').update({ 'operations.requests': true });
    });
    await step('Staff administration is distinct, audited and unavailable to ordinary administrators', async () => {
      await assert.rejects(staff.manageStaff(staffReq('administrator', { email: 'new.staff@workflow.test', role: 'moderator', active: true, expectedRevision: 0, note: 'Add reviewer' })), e => e.code === 'permission-denied');
      await db.doc('admins/bootstrap@workflow.test').set({ role: 'superadmin', active: true });
      await staff.manageStaff(staffReq('bootstrap', { email: 'new.staff@workflow.test', role: 'moderator', active: true, expectedRevision: 0, note: 'Add content and support reviewer' }));
      assert.equal((await db.doc('admins/new.staff@workflow.test').get()).data().revision, 1);
      await assertFails(sdk.setDoc(sdk.doc(env.authenticatedContext('administrator', { email: 'administrator@workflow.test', email_verified: true }).firestore(), 'admins/forged@workflow.test'), { role: 'superadmin' }));
    });
    await step('Validated preference commands preserve partial profiles, reject stale revisions and deny direct writers', async () => {
      const service=require('../app/functions/preferenceService').createPreferenceService({getDb:()=>db,fieldValue:FieldValue,HttpsError});
      const command={schemaVersion:2,expectedRevision:0,patch:{'personal.diet':{state:'answered',value:'veg'},'search.cities':{state:'answered',value:['Mumbai']}}};
      const result=await service.update(req('newbie',command));assert.equal(result.revision,1);
      const p=(await db.doc('users/newbie').get()).data();assert.equal(p.city,'');assert.deepEqual(p.localities,[]);assert.equal(p.roommateDiscoveryEnabled,false);assert.deepEqual(p.housingPreferences.preferredCities,['Mumbai']);
      await assert.rejects(service.update(req('newbie',command)),e=>e.code==='failed-precondition');
      await assert.rejects(service.update(req('newbie',{schemaVersion:2,expectedRevision:1,patch:{'personal.smoking':{state:'answered',value:'fake'}}})),e=>e.code==='invalid-argument');
      await assertFails(sdk.updateDoc(sdk.doc(env.authenticatedContext('newbie').firestore(),'users/newbie'),{preferencesV2:{revision:999}}));
    });
    await step('Partial drafts retain unknown facts, stable retry IDs and real-date submission validation',async()=>{
      const before=(await db.doc('users/b').get()).data().personalLifestyle;
      const command=req('b',{action:'create',listingId:'partial-draft',authority:true,fields:{title:'Partial home',houseRules:['No smoking']}});
      const first=await listing.manage(command),retry=await listing.manage(command);assert.equal(first.version,retry.version);
      const p=(await db.doc('listings/partial-draft').get()).data();assert.equal(p.monthlyRent,null);assert.equal(p.deposit,null);assert.equal(p.preferredGender,'');assert.equal(p.isLiveInRoom,null);assert.equal(p.status,'draft');
      await assert.rejects(listing.manage(req('b',{action:'submit',listingId:'partial-draft',authority:true,expectedVersion:first.version,fields:{}})),e=>e.code==='failed-precondition');
      await assert.rejects(listing.manage(req('b',{action:'save',listingId:'partial-draft',authority:true,expectedVersion:first.version,fields:{availableFrom:'2026-02-30'}})),e=>e.code==='invalid-argument');
      assert.deepEqual((await db.doc('users/b').get()).data().personalLifestyle,before);
    });
    await step('Legacy galleries above the new photo cap survive material review without permitting new oversized galleries', async () => {
      const listingId = 'legacy-gallery', images = Array.from({ length: 12 }, (_, i) => 'http://127.0.0.1:4186/photos/02-private-room.webp?legacy=' + i);
      await db.doc('users/c').update({ isVerified: true }); await db.doc('verifications/c').set({ status: 'APPROVED' }); await db.doc('listings/' + listingId).set({ ...place('c'), images });
      const pending = await listing.manage(req('c', { listingId, action: 'submit', expectedVersion: '', authority: true, fields: { description: 'Updated description retaining the existing gallery.' } }));
      assert.deepEqual((await db.doc('listings/' + listingId).get()).data().images, images); await listing.review(staffReq('administrator', { listingId, version: pending.version, approve: true, note: 'Content reviewed' }));
      assert.deepEqual((await db.doc('listings/' + listingId).get()).data().images, images); assert.equal((await db.doc('listings/' + listingId).get()).data().status, 'active');
      await assert.rejects(listing.manage(req('c', { listingId, action: 'save', expectedVersion: pending.version, authority: true, fields: { images: [...images.slice(0, 11), 'https://example.test/new-photo.webp'] } })), e => e.code === 'invalid-argument');
      await assert.rejects(listing.manage(req('c', { listingId: 'oversized-new-gallery', action: 'create', authority: true, fields: { images } })), e => e.code === 'invalid-argument');
      await db.doc('listings/oversized-unapproved-draft').set({ ...place('c'), status: 'draft', publicationVersion: 2, ownerVerified: false, images });
      await assert.rejects(listing.manage(req('c', { listingId: 'oversized-unapproved-draft', action: 'submit', expectedVersion: '', authority: true })), e => e.code === 'invalid-argument');
      assert.equal((await db.doc('listings/oversized-new-gallery').get()).exists, false); assert.deepEqual((await db.doc('listings/' + listingId).get()).data().images, images);
    });
    await step('Trusted identity review checkpoints portfolios above 498 records without publishing their content',async()=>{
      const service=require('../app/functions/identityService').createIdentityService({getDb:()=>db,fieldValue:FieldValue,HttpsError});
      await db.doc('users/portfolio').set(person('Portfolio'));
      const documentPath='verificationDocs/portfolio/current.jpg';await db.doc('verifications/portfolio').set({status:'PENDING',documentPath});
      for(let offset=0;offset<501;offset+=100){const batch=db.batch();for(let i=offset;i<Math.min(501,offset+100);i++)batch.set(db.doc('listings/portfolio_'+String(i).padStart(4,'0')),{ownerId:'portfolio',status:'draft',ownerVerified:false,createdAt:Timestamp.now()});await batch.commit();}
      await assert.rejects(service.review(staffReq('moderator',{userId:'portfolio',documentPath,approve:true,note:'Reviewed'})),e=>e.code==='permission-denied');
      await service.review(staffReq('administrator',{userId:'portfolio',documentPath,approve:true,note:'Reviewed private evidence'}));
      for(let page=0;page<7;page++){await service.process('portfolio');if((await db.doc('identityReviewJobs/portfolio').get()).data().status==='complete')break;}
      assert.equal((await db.doc('identityReviewJobs/portfolio').get()).data().status,'complete');
      const rows=await db.collection('listings').where('ownerId','==','portfolio').get();assert.equal(rows.size,501);assert.ok(rows.docs.every(s=>s.data().ownerVerified===true&&s.data().status==='draft'));
      await service.process('portfolio');await assert.rejects(service.review(staffReq('administrator',{userId:'portfolio',documentPath,approve:true,note:'Retry'})),e=>e.code==='failed-precondition');
    });
    await step('Trusted support intake enforces authentication, retry identity and bounded per-minute admission',async()=>{
      const service=require('../app/functions/abuseService').createAbuseService({getDb:()=>db,fieldValue:FieldValue,HttpsError});
      const data={requestId:'workflow-support',topic:'account',message:'Please help with account setup'};
      await assert.rejects(service.support({data}),e=>e.code==='unauthenticated');
      const first=await service.support(req('a',data)),second=await service.support(req('a',data));assert.equal(first.ticketId,second.ticketId);
      const ticket=(await db.doc('supportTickets/'+first.ticketId).get()).data();assert.ok(ticket.createdAt.toMillis()>0);
      await service.consume(req('newbie',{}),'admission-test',1);await assert.rejects(service.consume(req('newbie',{}),'admission-test',1),e=>e.code==='resource-exhausted');
    });
    await step('Identity revocation blocks new listing actions before portfolio propagation without charging quota', async () => {
      const owner = 'identity_revoke_host', guest = 'identity_revoke_guest', listingId = 'identity-revoked-room';
      await db.doc('users/' + owner).set({ ...person('Identity Host'), isVerified: true, housingPreferences: { activeIntents: ['have_room'], associatedListingId: listingId } }); await db.doc('users/' + guest).set(person('Identity Guest'));
      await db.doc('listings/' + listingId).set({ ...place(owner), publicationVersion: 2, contentApprovedVersion: 'approved-content', isLiveInRoom: true }); await discovery.project('listings', listingId); await discovery.project('users', owner);
      const identity = require('../app/functions/identityService').createIdentityService({ getDb: () => db, fieldValue: FieldValue, HttpsError }), documentPath = 'verificationDocs/' + owner + '/new.jpg';
      await db.doc('verifications/' + owner).set({ status: 'PENDING', documentPath }); await identity.review(staffReq('administrator', { userId: owner, documentPath, approve: false, note: 'Identity evidence rejected' }));
      assert.equal((await db.doc('listings/' + listingId).get()).data().ownerVerified, true); // The propagation job has deliberately not run.
      await assert.rejects(discovery.read(req(guest, { action: 'place', id: listingId })), e => e.code === 'not-found');
      await assert.rejects(connection.sendConnectionRequest(req(guest, { toUserId: owner, listingId, note: 'Interested in the room' })), e => e.code === 'failed-precondition');
      await assert.rejects(connection.sendConnectionRequest(req(guest, { toUserId: owner, note: 'Interested in teaming up' })), e => e.code === 'permission-denied');
      await assert.rejects(applications.submitRoomApplication(req(guest, { listingId, note: 'Interested in the room', answers: { 'When would you like to move?': 'Next month' } })), e => e.code === 'failed-precondition');
      assert.equal((await connection.getRequestAllowance(req(guest, {}))).used, 0); assert.equal((await db.collection('applications').where('applicantId', '==', guest).get()).size, 0);
      assert.equal((await db.doc('listings/' + listingId).get()).data().status, 'active'); // No blanket unpublication or application/inventory coupling.
    });
    await step('Projection migration dry run and repeatable apply preserve all source record counts', async () => {
      const migrationOutput=path.join(output,'migration-'+process.pid+'.json');
      const run = args => { const child = require('node:child_process').spawnSync(process.execPath, ['scripts/migrate-marketplace-v2.cjs', '--project=' + project, '--output=' + migrationOutput, ...args], { env: process.env, stdio: ['ignore','pipe','pipe'], encoding: 'utf8', windowsHide: true }); assert.equal(child.status, 0, child.stderr); return JSON.parse(fs.readFileSync(migrationOutput,'utf8')); };
      const dry = run([]); assert.equal(dry.applied, false); assert.equal(dry.after, null);
      const applied = run(['--apply']); assert.equal(applied.before.sourceUsers, applied.after.sourceUsers); assert.equal(applied.before.sourceListings, applied.after.sourceListings);
      const repeat = run(['--apply']); assert.deepEqual(repeat.counts, applied.counts); assert.equal(repeat.sourceHash, applied.sourceHash);
    });
    if (process.argv.includes('--rules')) {
      const run = (args, extra) => { const child = require('node:child_process').spawnSync(process.execPath, args, { env: { ...process.env, ...extra }, stdio: ['ignore','pipe','pipe'], encoding: 'utf8', windowsHide: true }); const log = String(child.stdout || '') + String(child.stderr || ''); fs.writeFileSync(path.join(output, extra.RUN_RULES_TESTS ? 'firestore-rules.txt' : 'storage-rules.txt'), log); if (child.status) console.error(log.slice(-15000)); assert.equal(child.status, 0, 'Rules suite failed; see local rule artifact'); };
      await step('Complete Firestore and Storage rule suites pass against real emulator principals', async () => {
        run(['app/node_modules/vitest/vitest.mjs', 'run', 'firestore.rules.test.ts', '--root', 'app', '--maxWorkers=1'], { RUN_RULES_TESTS: '1', GCLOUD_PROJECT: project + '-rules' });
        run(['app/node_modules/vitest/vitest.mjs', 'run', 'storage.rules.test.ts', '--root', 'app', '--maxWorkers=1'], { RUN_STORAGE_RULES_TESTS: '1', GCLOUD_PROJECT: project });
      });
    }
    }
    if (!process.argv.includes('--backend-only')) await require('./test-marketplace-v2-browser.cjs')({ env, sdk, db, discovery, project, output, step, person, place });
    await step('Acceptance evidence matches unchanged application and service source', async () => assert.equal(sourceHash(), revisionHash));
  } finally { await env.cleanup(); await deleteApp(admin); report(); }
}
main().catch(error => { console.error(error.stack); report(); process.exitCode = 1; });
