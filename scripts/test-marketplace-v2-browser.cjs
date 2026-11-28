const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process'), { createRequire } = require('node:module');
const fromFunctions = createRequire(path.resolve('app/functions/package.json'));
const { chromium, expect: baseExpect } = require('@playwright/test');
// Vite's first lazy route can compile after the HTTP readiness probe, especially
// directly after the rules suites. Assertions still fail on a bounded deadline.
const expect = baseExpect.configure({ timeout: 30000 });
module.exports = async function browserChecks({ db, discovery, project, output, step: runStep, person, place }) {
  let stage = 'Startup';
  const step = (name, run) => { stage = name; return runStep(name, run); };
  const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app'), { getAuth } = fromFunctions('firebase-admin/auth');
  const app = initializeApp({ projectId: project }, 'v2-browser-auth'), auth = getAuth(app), password = 'IsolatedFixturePassword123!';
  for (const uid of ['browser_a', 'browser_b']) {
    try { await auth.createUser({ uid, email: `${uid}@workflow.test`, emailVerified: true, password }); }
    catch (e) { if (e.code !== 'auth/uid-already-exists' && e.code !== 'auth/email-already-exists') throw e; await auth.updateUser(uid, { password, emailVerified: true }); }
    await db.doc(`users/${uid}`).set({ ...person(uid === 'browser_a' ? 'Browser Seeker' : 'Browser Host'), roommateDiscoveryEnabled: uid === 'browser_b', preferencesComplete: false });
    await discovery.project('users', uid);
  }
  await db.doc('users/browser_b').update({ housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'browser-room' } });
  await db.doc('listings/browser-room').set({ ...place('browser_b'), title: 'Browser garden room', images: ['http://127.0.0.1:4186/photos/02-private-room.webp'], isLiveInRoom: true });
  await discovery.project('listings', 'browser-room');
  const callable = spawn(process.execPath, [path.resolve('scripts/test-callable-server.cjs')], { env: process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostics = ''; for (const stream of [callable.stdout, callable.stderr]) stream.on('data', data => { diagnostics = (diagnostics + data).slice(-5000); });
  const environment = { ...process.env, VITE_FIREBASE_API_KEY: 'demo-key', VITE_FIREBASE_AUTH_DOMAIN: project + '.firebaseapp.com', VITE_FIREBASE_PROJECT_ID: project, VITE_FIREBASE_STORAGE_BUCKET: project + '.appspot.com', VITE_FIREBASE_MESSAGING_SENDER_ID: '123456', VITE_FIREBASE_APP_ID: 'demo-app', VITE_USE_FIREBASE_EMULATORS: 'true', VITE_FIREBASE_AUTH_EMULATOR_PORT: '19080', VITE_FIRESTORE_EMULATOR_PORT: '18180', VITE_FIREBASE_STORAGE_EMULATOR_PORT: '19180', VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT: '19501' };
  const vite = spawn(process.execPath, [path.resolve('app/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '4186', '--strictPort'], { cwd: path.resolve('app'), env: environment, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [vite.stdout, vite.stderr]) stream.on('data', data => { diagnostics = (diagnostics + data).slice(-5000); });
  let browser;
  const httpFailures = [], consoleErrors = [], successfulCommits = [], expectedFailures = [], callTimings = [], callStarts = new WeakMap();
  async function ready(url, check) {
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      if (vite.exitCode !== null || callable.exitCode !== null) throw Error('Local test server exited: ' + diagnostics);
      try { const response = await fetch(url, { signal: AbortSignal.timeout(5000) }); if (await check(response)) return; } catch {}
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw Error('Local test server did not become ready: ' + diagnostics);
  }
  try {
    await ready('http://127.0.0.1:4186/src/main.tsx', response => response.ok);
    await ready(`http://127.0.0.1:19501/${project}/us-central1/readDiscoveryV2`, response => response.status === 400);
    browser = await chromium.launch({ headless: true });
    const contexts = await Promise.all([browser.newContext({ viewport: { width: 1440, height: 1000 } }), browser.newContext({ viewport: { width: 1440, height: 1000 } })]);
    const errors = [], pages = await Promise.all(contexts.map(c => c.newPage()));
    function instrument(page) {
      page.setDefaultTimeout(30000); page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') consoleErrors.push({ text: message.text(), location: message.location() }); });
      page.on('request', request => { if (request.url().includes('19501/') && request.method() === 'POST') callStarts.set(request, Date.now()); });
      page.on('response', async response => {
        const started = callStarts.get(response.request()); if (started) { let data; try { data = response.request().postDataJSON()?.data; } catch {} callTimings.push({ stage, operation: response.url().split('/').at(-1), action: data?.action, elapsedMs: Date.now() - started, status: response.status() }); }
        const url = response.url().split('?')[0], at = Date.now(), currentStage = stage;
        const commit = url.endsWith('/documents:commit');
        if (response.status() < 400 && !(commit && response.status() === 200)) return;
        let data; try { data = response.request().postDataJSON(); } catch {}
        const writeKey = commit ? JSON.stringify((data?.writes || []).map(w => w.update?.name || w.delete || w.transform?.document).sort()) : '';
        if (response.status() === 200) { successfulCommits.push({ writeKey, at }); return; }
        let error; try { error = (await response.json())?.error; } catch {}
        httpFailures.push({ url, at, stage: currentStage, status: response.status(), code: error?.status, message: error?.message, writeKey, action: data?.data?.action, id: data?.data?.id });
      });
    }
    pages.forEach(instrument);
    const [a, b] = pages;
    await step('Anonymous room deep links work and people remain sign-in gated', async () => {
      await a.goto('http://127.0.0.1:4186/explore?room=browser-room');
      await expect(a.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible();
      await expect(a.getByRole('button', { name: 'Request to chat', exact: true })).toBeVisible();
      await expect(a.getByRole('button', { name: 'Apply for this room', exact: true })).toBeVisible();
      await a.goto('http://127.0.0.1:4186/explore?tab=roommates');
      await expect(a.getByText('People deserve a little privacy')).toBeVisible();
      await expect(a.getByRole('heading', { name: 'Browser Host', exact: true })).toHaveCount(0);
    });
    await step('Original navigation, compact cards, gallery and filter controls use the V2 discovery contract', async () => {
      await a.goto('http://127.0.0.1:4186/explore?city=Pune');
      await expect(a.locator('.rail')).toBeVisible(); await expect(a.locator('article.card.mp-card').first()).toBeVisible();
      await a.getByRole('button', { name: 'List view', exact: true }).click(); await expect(a.locator('.mp-card-grid')).toHaveClass(/list/);
      await a.getByRole('button', { name: 'Grid view', exact: true }).click(); await expect(a.locator('.mp-card-grid')).not.toHaveClass(/list/);
      await a.getByRole('button', { name: 'Filters', exact: true }).click();
      await a.getByLabel('Maximum rent / budget', { exact: true }).fill('13000'); await expect.poll(() => new URL(a.url()).searchParams.get('max')).toBeNull();
      await a.getByRole('button', { name: 'Close dialog', exact: true }).click(); await expect.poll(() => new URL(a.url()).searchParams.get('max')).toBeNull();
      await a.getByRole('button', { name: 'Filters', exact: true }).click(); await expect(a.getByLabel('Maximum rent / budget', { exact: true })).toHaveValue(''); await a.getByLabel('Maximum rent / budget', { exact: true }).fill('13000');
      await a.getByRole('button', { name: 'Show results', exact: true }).click(); await expect(a).toHaveURL(/max=13000/);
      await expect(a.getByRole('dialog')).toHaveCount(0); await expect(a.locator('article.card.mp-card').first()).toBeVisible();
      await a.getByLabel('Search locality', { exact: true }).fill('Baner'); await a.getByLabel('Search locality', { exact: true }).press('Enter');
      await expect(a).toHaveURL(/locality=Baner/); await expect.poll(() => new URL(a.url()).searchParams.get('max')).toBe('13000');
      await a.goto('http://127.0.0.1:4186/explore?room=browser-room'); await a.getByRole('button', { name: 'Show all photos (1)', exact: true }).click();
      await expect(a.getByRole('dialog').getByRole('img')).toBeVisible(); await a.keyboard.press('Escape'); await expect(a.getByRole('dialog')).toHaveCount(0);
    });
    async function login(page, uid) {
      await page.goto('http://127.0.0.1:4186/profile');
      await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click();
      await page.getByLabel('Email', { exact: true }).fill(uid + '@workflow.test');
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in with email', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Your profile & preferences' })).toBeVisible();
      await page.getByRole('button', { name: 'Edit profile', exact: true }).first().click();
    }
    await step('Authentication resumes the requested destination without an intent card or quiz', async () => {
      await login(a, 'browser_a'); await login(b, 'browser_b');
      await expect(a.getByText('What brings you to NestMate?')).toHaveCount(0);
    });
    await step('New email signup resumes its room action, essentials resume safely, and publication is explicit', async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 900 } }), c = await context.newPage();
      instrument(c);
      await c.goto('http://127.0.0.1:4186/explore?room=browser-room');
      await c.getByRole('button', { name: 'Request to chat', exact: true }).click();
      await c.getByRole('button', { name: 'Create an account', exact: true }).click();
      await c.getByLabel('Full Name', { exact: true }).fill('New Browser Member');
      await c.getByLabel('Email', { exact: true }).fill('new_browser@workflow.test'); await c.getByLabel('Password', { exact: true }).fill(password);
      await c.getByRole('button', { name: 'Create account', exact: true }).click();
      await expect(c.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible(); await expect(c.getByRole('dialog')).toHaveCount(0);
      await c.getByRole('button', { name: 'Request to chat', exact: true }).click();
      await expect(c.getByRole('heading', { name: 'A quick introduction' })).toBeVisible();
      await c.getByLabel('City', { exact: true }).selectOption('Pune'); await c.getByLabel('Preferred localities (up to 3)', { exact: true }).selectOption('Baner');
      await c.getByLabel('Introduction (optional)', { exact: true }).fill('A little about my housing search.');
      await c.getByRole('button', { name: 'Save changes', exact: true }).click();
      await expect(c.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible();
      const created = await auth.getUserByEmail('new_browser@workflow.test');
      assert.equal((await db.collection('connections').where('fromUserId','==',created.uid).get()).size, 0, 'Setup must never send automatically');
      await c.goto('http://127.0.0.1:4186/explore?tab=roommates'); await expect(c.getByRole('heading', { name: 'Browser Host', exact: true })).toBeVisible();
      await c.goto('http://127.0.0.1:4186/profile'); await c.getByRole('button', { name: 'Preferences', exact: true }).click(); await c.getByLabel('Team up to find a home', { exact: true }).check();
      await c.getByRole('button', { name: 'Save changes', exact: true }).click(); await expect(c.getByText('Changes saved.', { exact: true })).toBeVisible();
      assert.notEqual((await db.doc('users/' + created.uid).get()).data().roommateDiscoveryEnabled, true);
      await c.getByRole('button', { name: 'Profile visibility', exact: true }).click(); await c.getByRole('button', { name: 'Preview & publish', exact: true }).click(); await c.getByRole('button', { name: 'Save & publish my profile', exact: true }).click();
      await expect(c.getByRole('dialog')).toHaveCount(0); assert.equal((await db.doc('users/' + created.uid).get()).data().roommateDiscoveryEnabled, true);
      await c.getByRole('button', { name: 'Sign out', exact: true }).click(); await login(c,'browser_a'); await expect(c.getByLabel('Name', { exact: true })).toHaveValue('Browser Seeker');
      await context.close();
    });
    await step('Preference save does not publish a profile and Discard preserves saved personal information', async () => {
      await a.getByLabel('Introduction (optional)', { exact: true }).fill('An unsaved introduction');
      await a.getByRole('button', { name: 'Preferences', exact: true }).click(); await a.getByRole('button', { name: 'Edit profile', exact: true }).first().click();
      await expect(a.getByLabel('Introduction (optional)', { exact: true })).toHaveValue('An unsaved introduction');
      await a.getByRole('button', { name: 'Discard changes', exact: true }).click();
      await expect(a.getByLabel('Introduction (optional)', { exact: true })).toHaveValue('');
      await a.getByRole('button', { name: 'Preferences', exact: true }).click(); await a.getByLabel('Maximum monthly budget', { exact: true }).fill('22000');
      await a.getByRole('button', { name: 'Save changes', exact: true }).click();
      await expect(a.getByText('Changes saved.', { exact: true })).toBeVisible();
      assert.equal((await db.doc('users/browser_a').get()).data().roommateDiscoveryEnabled, false);
    });
    await step('A failed photo upload keeps one recoverable draft and retry submits content without changing personal habits', async () => {
      const before = (await db.doc('users/browser_b').get()).data();
      await b.goto('http://127.0.0.1:4186/listings?new=1');
      await b.getByLabel('Listing title', { exact: true }).fill('Browser upload recovery room');
      await b.getByLabel('City', { exact: true }).selectOption('Pune'); await b.getByLabel('Locality', { exact: true }).fill('Baner');
      await b.getByLabel('Room type', { exact: true }).selectOption('Private room');
      await b.getByLabel('Do you currently live in this home?', { exact: true }).selectOption('true');
      await b.getByLabel('Furnishing', { exact: true }).selectOption('Furnished');
      await b.getByLabel('Monthly rent', { exact: false }).fill('8000'); await b.getByLabel('Deposit', { exact: false }).fill('0');
      await b.getByLabel('Available from', { exact: true }).fill('2026-12-01'); await b.getByLabel('Description', { exact: true }).fill('A room with actual uploaded photos for a review journey.');
      await b.getByRole('button', { name: 'Continue', exact: true }).click();
      await b.getByLabel('Photos (up to 10 total)', { exact: true }).setInputFiles(path.resolve('app/public/photos/02-private-room.webp'));
      await b.getByLabel('House rules (one per line)', { exact: true }).fill('No smoking');
      await b.getByLabel('Declared gender eligibility', { exact: true }).selectOption('Any');
      await b.getByRole('button', { name: 'Continue', exact: true }).click();
      await b.getByLabel('I am authorised to advertise this accommodation and confirm the details are accurate.', { exact: true }).check();
      let rejected = false;
      await b.route('**/v0/b/**', async route => { if (!rejected && route.request().method() === 'POST') { rejected = true; await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 403, message: 'Injected local upload rejection' } }) }); } else await route.continue(); });
      await b.getByRole('button', { name: 'Submit for review', exact: true }).click();
      await expect(b.getByRole('alert').filter({ hasText: 'Your draft is in My listings' })).toBeVisible({ timeout: 30000 }); assert.equal(rejected, true);
      const drafts = await db.collection('listings').where('ownerId','==','browser_b').where('title','==','Browser upload recovery room').get(); assert.equal(drafts.size, 1); assert.equal(drafts.docs[0].data().status, 'draft');
      await b.unroute('**/v0/b/**'); await b.getByRole('button', { name: 'Submit for review', exact: true }).click();
      await expect(b.getByRole('dialog')).toHaveCount(0, { timeout: 30000 });
      const saved = (await drafts.docs[0].ref.get()).data(); assert.equal(saved.status, 'pending_verification'); assert.equal(saved.images.length, 1); assert.equal(saved.ownerVerified, false); assert.equal(saved.contentApprovedVersion, undefined);
      const after = (await db.doc('users/browser_b').get()).data(); assert.deepEqual(after.personalLifestyle, before.personalLifestyle); assert.deepEqual(after.quizAnswers, before.quizAnswers);
      assert.equal((await db.collection('listings').where('title','==','Browser upload recovery room').get()).size, 1);
    });
    await step('Application selection stays in Applications, preserves availability and does not open chat or consume allowance', async () => {
      const source = (await db.doc('users/browser_a').get()).data(), preferences = source.preferencesV2 || { schemaVersion: 2, revision: 0, answers: {} };
      await db.doc('users/browser_a').update({ preferencesV2: { ...preferences, revision: preferences.revision + 1, answers: { ...preferences.answers,
        'search.cities': { state: 'answered', value: ['Mumbai', 'Pune'] }, 'search.budgetMax': { state: 'answered', value: 20000 },
      } } });
      await a.goto('http://127.0.0.1:4186/explore?room=browser-room'); await a.getByRole('button', { name: 'Apply for this room', exact: true }).click();
      await a.getByLabel('Your introduction', { exact: true }).fill('I would like to apply to this room.'); await a.getByLabel('When would you like to move?', { exact: true }).fill('Next month');
      await a.getByRole('button', { name: 'Submit application', exact: true }).click(); await expect(a).toHaveURL(/box=applications/);
      await expect(a.getByText('New', { exact: true })).toBeVisible();
      await b.goto('http://127.0.0.1:4186/listings');
      const listing = b.locator('article.mp-panel').filter({ has: b.getByRole('heading', { name: 'Browser garden room', exact: true }) });
      await listing.getByLabel('Manage listing Browser garden room', { exact: true }).click(); await expect(listing.getByRole('button', { name: 'Edit listing', exact: true })).toBeVisible();
      await listing.getByLabel('Manage listing Browser garden room', { exact: true }).click(); await expect(listing.getByRole('button', { name: 'Edit listing', exact: true })).not.toBeVisible();
      await listing.getByText('Applicants (1)', { exact: true }).click(); await listing.getByRole('button', { name: 'Select applicant', exact: true }).click();
      await expect(a.getByText('Selected', { exact: true })).toBeVisible();
      assert.equal((await db.doc('listings/browser-room').get()).data().status, 'active');
      assert.equal((await db.doc('listingPairs/browser_a_browser_b').get()).exists, false);
      const applications = await db.collection('applications').where('applicantId','==','browser_a').get(); assert.equal(applications.size, 1);
      const { roomFit } = require('../app/functions/sharedCompatibilityV3');
      const applicant = (await db.doc('users/browser_a').get()).data(), room = (await db.doc('listings/browser-room').get()).data();
      const initialFit = roomFit(applicant, room);
      await a.getByRole('button', { name: 'Check current room fit', exact: true }).click();
      await listing.getByRole('button', { name: 'Check current room fit', exact: true }).click();
      await expect(a.getByRole('button', { name: initialFit.score + '% room fit', exact: true })).toBeVisible();
      await expect(listing.getByRole('button', { name: initialFit.score + '% room fit', exact: true })).toBeVisible();
      const changed = { ...applicant, preferencesV2: { ...applicant.preferencesV2, revision: applicant.preferencesV2.revision + 1,
        answers: { ...applicant.preferencesV2.answers, 'search.budgetMax': { state: 'answered', value: 5000 } } } };
      await db.doc('users/browser_a').update({ preferencesV2: changed.preferencesV2 });
      const updatedFit = roomFit(changed, room); assert.notEqual(updatedFit.score, initialFit.score);
      await a.getByRole('button', { name: 'Refresh fit', exact: true }).click();
      await listing.getByRole('button', { name: 'Refresh fit', exact: true }).click();
      await expect(a.getByRole('button', { name: updatedFit.score + '% room fit', exact: true })).toBeVisible();
      await expect(listing.getByRole('button', { name: updatedFit.score + '% room fit', exact: true })).toBeVisible();
      assert.equal((await applications.docs[0].ref.get()).data().fit.score, initialFit.score, 'The UI must fetch current evidence even before a background score sync');
      for (const width of [320, 390, 768]) {
        await a.setViewportSize({ width, height: 740 });
        await expect(a.getByRole('button', { name: updatedFit.score + '% room fit', exact: true })).toBeVisible();
        await a.getByRole('button', { name: 'Withdraw application', exact: true }).click({ trial: true });
        await a.getByRole('link', { name: 'Back to Inbox', exact: true }).click();
        await expect(a.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible();
        await a.getByRole('button', { name: 'Applications', exact: true }).click();
        await a.getByRole('button', { name: 'Check current room fit', exact: true }).click();
        await expect(a.getByRole('button', { name: updatedFit.score + '% room fit', exact: true })).toBeVisible();
      }
      await a.setViewportSize({ width: 1440, height: 1000 });
      assert.equal((await db.doc('chatRooms/' + applications.docs[0].data().roomId).get()).data().unlocked, false);
      await a.getByRole('button', { name: 'Chats', exact: true }).click(); await expect(a.getByText('Your accepted conversations will appear here.', { exact: true })).toBeVisible();
      const period = new Date().toISOString().slice(0, 7); assert.equal((await db.doc(`requestAllowances/browser_a/months/${period}`).get()).exists, false);
    });
    await step('Listing chat consent, accepted conversation reuse and two-user message delivery work', async () => {
      await a.goto('http://127.0.0.1:4186/explore?room=browser-room');
      await a.getByRole('button', { name: 'Request to chat', exact: true }).click();
      await a.getByLabel('Your introduction', { exact: true }).fill('Hello, I would love to discuss this room.');
      await a.getByRole('button', { name: 'Send request', exact: true }).click();
      await b.goto('http://127.0.0.1:4186/messages?box=requests');
      await expect(b.getByText('Hello, I would love to discuss this room.', { exact: true })).toBeVisible();
      await expect(b.getByText('Received · pending', { exact: true })).toBeVisible();
      await b.getByRole('button', { name: 'Accept & open chat', exact: true }).click();
      await expect(b.getByLabel('Message', { exact: true })).toBeEnabled();
      await a.goto('http://127.0.0.1:4186/explore?room=browser-room');
      await a.getByRole('button', { name: 'Message', exact: true }).click();
      await a.getByLabel('Message', { exact: true }).fill('Is the room still available?');
      await a.getByRole('button', { name: 'Send message', exact: true }).click();
      await expect(b.getByRole('list', { name: 'Conversation messages' }).getByText('Is the room still available?', { exact: true })).toBeVisible();
      await b.getByLabel('Message', { exact: true }).fill('Yes, let us arrange a viewing.');
      await b.getByRole('button', { name: 'Send message', exact: true }).click();
      await expect(a.getByRole('list', { name: 'Conversation messages' }).getByText('Yes, let us arrange a viewing.', { exact: true })).toBeVisible();
      const period = new Date().toISOString().slice(0, 7);
      assert.equal((await db.doc(`requestAllowances/browser_a/months/${period}`).get()).data().used, 1);
    });
    await step('Reports persist a real recipient-bound moderation record and show a receipt', async () => {
      await a.getByRole('button', { name: 'Report member', exact: true }).click();
      await a.getByLabel('Report details', { exact: true }).fill('Please review this conversation fixture.');
      await a.getByRole('button', { name: 'Submit report', exact: true }).click();
      await expect(a.getByRole('status').filter({ hasText: 'Your report was stored' })).toBeVisible();
      const reports = await db.collection('reports').where('reporterId','==','browser_a').get(); assert.equal(reports.size, 1);
      await a.getByRole('button', { name: 'Close dialog', exact: true }).click();
    });
    await step('Chat drafts survive live updates and a block disables stale open composers', async () => {
      await a.getByLabel('Message', { exact: true }).fill('Draft that must survive');
      const chatUrl = a.url(); await a.getByRole('link', { name: 'All conversations', exact: false }).click();
      await a.getByRole('link').filter({ has: a.getByRole('heading', { name: 'Browser Host', exact: true }) }).click();
      await expect(a).toHaveURL(chatUrl); await expect(a.getByLabel('Message', { exact: true })).toHaveValue('Draft that must survive');
      await b.getByLabel('Message', { exact: true }).fill('One more message'); await b.getByRole('button', { name: 'Send message', exact: true }).click();
      await expect(a.getByRole('list', { name: 'Conversation messages' }).getByText('One more message', { exact: true })).toBeVisible(); await expect(a.getByLabel('Message', { exact: true })).toHaveValue('Draft that must survive');
      await b.getByRole('button', { name: 'Block member', exact: true }).click();
      await expect(a.getByLabel('Message', { exact: true })).toBeDisabled({ timeout: 30000 });
      for (const width of [320, 390, 768]) {
        await a.setViewportSize({ width, height: 740 });
        await expect(a.getByLabel('Message', { exact: true })).toBeVisible();
      }
      await a.setViewportSize({ width: 1440, height: 1000 });
      await expect(a.getByRole('list', { name: 'Conversation messages' }).getByText('Is the room still available?', { exact: true })).toBeVisible();
    });
    await step('Saved resolves missing records independently and offers removal without a fake empty feed', async () => {
      await db.doc('users/browser_a').update({ savedRoomIds: ['browser-room', 'removed-room'] });
      await a.goto('http://127.0.0.1:4186/saved');
      await expect(a.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible();
      await expect(a.getByText('No longer available', { exact: true })).toBeVisible();
      await a.getByRole('button', { name: 'Remove from Saved', exact: true }).click();
      await expect(a.getByText('No longer available', { exact: true })).toHaveCount(0);
    });
    await step('A missing callable shows a recoverable service error without removing Saved records', async () => {
      let rejected = false;
      await a.route('**/readDiscoveryV2', async route => { if (route.request().postDataJSON()?.data?.action === 'place') { rejected = true; await route.fulfill({ status: 404, contentType: 'text/html', body: '<html>Local missing callable fixture</html>' }); } else await route.continue(); });
      await a.goto('http://127.0.0.1:4186/saved');
      await expect(a.getByRole('heading', { name: 'Could not load this favourite', exact: true })).toBeVisible(); await expect(a.getByText('NestMate is temporarily unavailable', { exact: false })).toBeVisible(); assert.equal(rejected, true);
      await expect(a.getByText('No longer available', { exact: true })).toHaveCount(0); assert.deepEqual((await db.doc('users/browser_a').get()).data().savedRoomIds, ['browser-room']);
      await a.unroute('**/readDiscoveryV2'); await a.getByRole('button', { name: 'Retry favourite', exact: true }).click(); await expect(a.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible();
    });
    await step('Support drafts survive reload and remain isolated when switching accounts', async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 900 } }), c = await context.newPage(); instrument(c);
      await login(c, 'browser_a'); await c.goto('http://127.0.0.1:4186/help');
      await c.getByLabel('Message', { exact: true }).fill('Private support draft from account A'); await c.reload();
      await expect(c.getByLabel('Message', { exact: true })).toHaveValue('Private support draft from account A');
      await c.goto('http://127.0.0.1:4186/profile'); await c.getByRole('button', { name: 'Sign out', exact: true }).filter({ visible: true }).click();
      await login(c, 'browser_b'); await c.goto('http://127.0.0.1:4186/help'); await expect(c.getByLabel('Message', { exact: true })).toHaveValue('');
      await c.getByLabel('Message', { exact: true }).fill('Separate support draft from account B');
      await c.goto('http://127.0.0.1:4186/profile'); await c.getByRole('button', { name: 'Sign out', exact: true }).filter({ visible: true }).click();
      await login(c, 'browser_a'); await c.goto('http://127.0.0.1:4186/help'); await expect(c.getByLabel('Message', { exact: true })).toHaveValue('Private support draft from account A');
      await context.close();
    });
    await step('A refreshed feed invalidates an older in-flight continuation without skipping boundary records', async () => {
      for (let i = 0; i < 25; i++) { const id = 'browser-pagination-' + i; await db.doc('listings/' + id).set({ ...place('browser_b'), title: 'Pagination room ' + i }); await discovery.project('listings', id); }
      await a.goto('http://127.0.0.1:4186/explore?city=Pune'); await expect(a.locator('article.mp-card')).toHaveCount(12);
      let release, held; const releasePromise = new Promise(resolve => { release = resolve; }), heldPromise = new Promise(resolve => { held = resolve; }); let paused = false;
      await a.route('**/readDiscoveryV2', async route => { const data = route.request().postDataJSON()?.data; if (!paused && data?.action === 'places' && data.cursor) { paused = true; held(); await releasePromise; } await route.continue(); });
      await a.getByRole('button', { name: 'Load more', exact: true }).click(); await heldPromise;
      await db.doc('listings/browser-refresh-head').set({ ...place('browser_b'), title: 'Newest refreshed room' }); await discovery.project('listings', 'browser-refresh-head');
      await expect(a.getByRole('heading', { name: 'Newest refreshed room', exact: true })).toBeVisible();
      const continued = a.waitForResponse(response => response.url().endsWith('/readDiscoveryV2') && !!response.request().postDataJSON()?.data?.cursor);
      release(); await continued; await expect(a.locator('article.mp-card')).toHaveCount(12);
      await a.unroute('**/readDiscoveryV2'); await a.getByRole('button', { name: 'Load more', exact: true }).click(); await expect(a.locator('article.mp-card')).toHaveCount(24);
      const first = await discovery.read({ auth: { uid: 'browser_a' }, data: { action: 'places', filters: { city: 'Pune' }, limit: 12 } });
      const second = await discovery.read({ auth: { uid: 'browser_a' }, data: { action: 'places', filters: { city: 'Pune' }, limit: 12, cursor: first.cursor } });
      const expected = [...first.records, ...second.records].map(r => r.id), actual = await a.locator('a.mp-card-image').evaluateAll(links => links.map(link => new URL(link.href).searchParams.get('room')));
      assert.deepEqual(actual, expected); assert.equal(new Set(actual).size, 24);
    });
    await step('Application deep links outside the first page resolve independently and older pages deduplicate', async () => {
      const uid = 'browser_archive', owner = 'browser_archive_host';
      await auth.createUser({ uid, email: uid + '@workflow.test', password, emailVerified: true });
      await db.doc('users/' + uid).set({ ...person('Archive Applicant'), bio: 'Looking for a shared home.' }); await db.doc('users/' + owner).set(person('Archive Host'));
      const { FieldValue } = fromFunctions('firebase-admin/firestore'), { HttpsError } = fromFunctions('firebase-functions/v2/https');
      const service = require('../app/functions/applicationChatService').createApplicationChatService({ getDb: () => db, fieldValue: FieldValue, HttpsError });
      const submitted = [];
      for (let i = 0; i < 55; i++) {
        const listingId = 'archive-room-' + String(i).padStart(2, '0'), title = 'Archive room ' + i;
        await db.doc('listings/' + listingId).set({ ...place(owner), city: 'Chennai', title });
        const result = await service.submitRoomApplication({ auth: { uid }, data: { listingId, note: 'Archive application ' + i, answers: { 'When would you like to move?': 'Next month' } } }); submitted.push({ ...result, title });
      }
      const ordered = await db.collection('applications').where('applicantId', '==', uid).orderBy('__name__').get(), target = submitted.find(r => r.applicationId === ordered.docs.at(-1).id);
      assert.equal(ordered.size, 55); assert.ok(!ordered.docs.slice(0, 50).some(d => d.id === target.applicationId));
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), c = await context.newPage(); instrument(c); await login(c, uid);
      await c.goto('http://127.0.0.1:4186/messages?app=' + target.applicationId); await expect(c.getByRole('heading', { name: target.title, exact: true })).toBeVisible();
      await c.goto('http://127.0.0.1:4186/messages?box=applications'); const cards = c.locator('article.mp-panel').filter({ hasText: 'Application status is independent' }); await expect(cards).toHaveCount(50);
      await c.getByRole('button', { name: 'Load more my applications', exact: true }).click(); await expect(cards).toHaveCount(55); await expect(c.getByRole('button', { name: 'Load more my applications', exact: true })).toHaveCount(0);
      assert.equal(new Set(await cards.locator('h2').allTextContents()).size, 55); assert.equal((await db.collection('chatRooms').where('participants', 'array-contains', uid).get()).size, 1);
      await context.close();
    });
    await step('Optional invitation dismissal persists across reload and an independent signed-in device', async () => {
      const uid = 'browser_prompt'; await auth.createUser({ uid, email: uid + '@workflow.test', password, emailVerified: true }); await db.doc('users/' + uid).set(person('Prompt Member'));
      const first = await browser.newContext({ viewport: { width: 390, height: 900 } }), c = await first.newPage(); instrument(c); await login(c, uid); await c.goto('http://127.0.0.1:4186/explore?city=Pune');
      await expect(c.getByRole('heading', { name: 'A better fit starts with you', exact: true })).toBeVisible(); await expect(c.getByRole('dialog')).toHaveCount(0);
      await c.getByRole('button', { name: 'Dismiss matching setup invitation', exact: true }).click(); await expect.poll(async () => (await db.doc('users/' + uid + '/preferencePromptState/browse').get()).data()?.dismissedAt?.toMillis() || 0).toBeGreaterThan(0);
      await c.reload(); await expect(c.locator('article.mp-card').first()).toBeVisible(); await expect(c.getByRole('heading', { name: 'A better fit starts with you', exact: true })).toHaveCount(0);
      const second = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), d = await second.newPage(); instrument(d); await login(d, uid); await d.goto('http://127.0.0.1:4186/explore?city=Pune'); await expect(d.locator('article.mp-card').first()).toBeVisible();
      await expect(d.getByRole('heading', { name: 'A better fit starts with you', exact: true })).toHaveCount(0); await expect(d.getByRole('dialog')).toHaveCount(0); await first.close(); await second.close();
    });
    await step('Mobile preference actions stay above navigation and Save and Discard remain clickable', async () => {
      for (const width of [320, 390, 768]) {
        await a.setViewportSize({ width, height: 740 }); await a.goto('http://127.0.0.1:4186/profile?section=prefs');
        const save = a.getByRole('button', { name: 'Save changes', exact: true }), discard = a.getByRole('button', { name: 'Discard changes', exact: true });
        await save.scrollIntoViewIfNeeded(); await save.click({ trial: true }); await discard.click({ trial: true });
        const actionRect = await save.boundingBox(), navRect = await a.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox(); assert.ok(actionRect && navRect && actionRect.y + actionRect.height <= navRect.y, 'Save must not overlap the fixed navigation');
        assert.ok(actionRect.height >= 44, 'Save must retain a usable touch target'); await discard.click(); await expect(a.getByText('Unsaved changes discarded.', { exact: true })).toBeVisible();
      }
    });
    await step('Core screens fit eleven viewport widths with keyboard-visible navigation', async () => {
      for (const width of [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920]) {
        await a.setViewportSize({ width, height: 1000 });
        await a.goto('http://127.0.0.1:4186/explore?room=browser-room');
        await expect(a.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible();
        assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Overflow at ${width}px`);
        await a.screenshot({ path: path.join(output, `room-${width}.png`), fullPage: true });
        for (const [name, url, heading] of [['feed','/explore?city=Pune','Find a room that fits your life'],['profile','/profile','Your profile & preferences'],['inbox','/messages','Inbox'],['hosting','/listings','My listings']]) {
          await a.goto('http://127.0.0.1:4186' + url); await expect(a.getByRole('heading', { name: heading, exact: true })).toBeVisible();
          await expect(a.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0);
          if (name === 'feed') await expect(a.locator('article.mp-card')).toHaveCount(12);
          if (name === 'feed' && width < 900) { const input = await a.getByLabel('Search locality', { exact: true }).boundingBox(); assert.ok(input && input.width >= 60, 'The mobile locality input must remain usable'); const controls = await a.locator('.nm-results-heading .ctl').boundingBox(); assert.ok(controls && controls.x + controls.width <= width + 1, 'Sort/filter controls must fit beside the heading'); }
          assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} overflow at ${width}px`);
          await a.screenshot({ path: path.join(output, `${name}-${width}.png`), fullPage: true });
        }
        if (width < 768) await expect(a.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
      }
      await b.goto('http://127.0.0.1:4186/listings'); await expect(b.getByRole('heading', { name: 'Browser garden room', exact: true })).toBeVisible(); await b.screenshot({ path: path.join(output, 'host-listings-1440.png'), fullPage: true });
      await a.keyboard.press('Tab'); assert.ok(await a.evaluate(() => document.activeElement !== document.body));
    });
    await step('Original staff navigation keeps identity access separate and support handling remains a trusted action', async () => {
      const uid = 'browser_staff'; await auth.createUser({ uid, email: uid + '@workflow.test', emailVerified: true, password });
      await db.doc('users/' + uid).set({ ...person('Browser Reviewer'), roommateDiscoveryEnabled: false, housingPreferences: { activeIntents: [] } });
      await db.doc('admins/' + uid + '@workflow.test').set({ role: 'moderator', active: true });
      await db.doc('supportTickets/browser-support').set({ userId: 'browser_a', status: 'open', topic: 'account', message: 'Please review my account setup.' });
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), page = await context.newPage(); instrument(page);
      await login(page, uid); await page.getByRole('link', { name: 'Staff workspace', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Review & support', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Identity review', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Support tickets', exact: true }).click(); await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Ticket browser-support', exact: true }) }).getByRole('button', { name: 'Update handling', exact: true }).click();
      await page.getByLabel('Private handling note', { exact: true }).fill('Reviewing the reported account setup.'); await page.getByRole('button', { name: 'in review', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0); await expect.poll(async () => (await db.doc('supportTickets/browser-support').get()).data().status).toBe('in_review');
      await expect(page.getByText('account · in_review', { exact: true })).toBeVisible();
      await page.screenshot({ path: path.join(output, 'staff-1440.png'), fullPage: true });
      await page.setViewportSize({ width: 390, height: 900 }); await page.getByRole('button', { name: 'Review navigation', exact: true }).click();
      await page.getByRole('button', { name: 'Listing content', exact: true }).click(); await expect(page.getByRole('button', { name: 'Inspect submitted version', exact: true })).toBeVisible();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await page.screenshot({ path: path.join(output, 'staff-390.png'), fullPage: true });
      await context.close();
    });
    await step('No unhandled browser exceptions or unexplained console errors occur in accepted journeys', async () => {
      const unexplainedHttp = [];
      for (const failure of httpFailures) {
        let reason;
        if (failure.status === 403 && failure.url.startsWith('http://127.0.0.1:19180/v0/b/') && failure.stage.startsWith('A failed photo upload')) reason = 'Deliberately rejected upload; the one-draft recovery and successful retry were asserted.';
        if (failure.status === 404 && failure.url.endsWith('/readDiscoveryV2') && failure.stage.startsWith('A missing callable') && failure.action === 'place' && failure.id === 'browser-room') reason = 'Deliberately unavailable callable; friendly service error, preserved Saved IDs and successful retry were asserted.';
        if (failure.status === 404 && failure.url.endsWith('/readDiscoveryV2') && failure.code === 'NOT_FOUND' && failure.id === 'removed-room' && failure.action === 'place') reason = 'Deliberately missing Saved record; neutral state and removal were asserted.';
        if (failure.status === 400 && failure.url.endsWith('/documents:commit') && failure.code === 'FAILED_PRECONDITION' && /precondition|version|changed/i.test(failure.message || '') && successfulCommits.some(success => success.writeKey === failure.writeKey && success.at >= failure.at && success.at - failure.at < 30000)) reason = 'Firestore optimistic transaction retried a changed document version and committed successfully.';
        if (reason) expectedFailures.push({ ...failure, reason }); else unexplainedHttp.push(failure);
      }
      const allowances = expectedFailures.map(f => ({ url: f.url, status: f.status, used: false }));
      const unexplainedConsole = consoleErrors.filter(error => {
        const status = Number(error.text.match(/status of (\d+)/)?.[1]), url = error.location.url.split('?')[0];
        const expected = allowances.find(f => !f.used && f.url === url && f.status === status);
        if (expected) { expected.used = true; return false; } return true;
      });
      assert.deepEqual(errors, []); assert.deepEqual(unexplainedHttp, []); assert.deepEqual(unexplainedConsole, []);
    });
  } catch (error) { if (browser) for (const [i, context] of browser.contexts().entries()) for (const page of context.pages()) { await page.screenshot({ path: path.join(output, `failure-${i}.png`), fullPage: true }).catch(() => {}); } throw error; } finally { fs.writeFileSync(path.join(output, 'browser-callable-timings.json'), JSON.stringify(callTimings, null, 2)); fs.writeFileSync(path.join(output, 'browser-http-failures.json'), JSON.stringify({ httpFailures, expectedFailures, consoleErrors }, null, 2)); if (browser) await browser.close(); vite.kill(); callable.kill(); await deleteApp(app); }
};
