// Run on an empty local demo-nestmate suite using app/firebase.workflow.json.
// Start Vite --mode test on 3014 with VITE_FIREBASE_AUTH_EMULATOR_PORT=19080,
// VITE_FIRESTORE_EMULATOR_PORT=18180, VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT=19501.
// Only the initial profiles and approved listing are provisioned with Admin SDK.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');
const local = createRequire(require.resolve('../../app/functions/package.json'));
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:18180';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:19080';
const { initializeApp, deleteApp } = local('firebase-admin/app');
const { getFirestore, FieldValue } = local('firebase-admin/firestore');
const projectId = 'demo-nestmate';
const origin = 'http://127.0.0.1:3014';
const run = randomUUID().slice(0, 8);
const listing = 'home-' + run;
const names = ['Arun', 'Bala', 'Chitra', 'Divya'];
const roles = ['team_up', 'team_up', 'have_room', 'find_room'];

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const app = initializeApp({ projectId });
  const db = getFirestore(app);
  const capture = async (tab, name) => {
    if (!process.env.EVIDENCE) return;
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({path: process.env.EVIDENCE+'/'+name+'.png',animations:'disabled'});
  };
  const start = performance.now();
  const pass = label => console.log('PASS', label, Math.round(performance.now() - start), 'ms elapsed');
  try {
    const source = await (await fetch(origin + '/src/lib/firebase.ts')).text();
    const modules = ['auth','firestore'].map(key => source.match(new RegExp('from "([^"]+/firebase_' + key + '[.]js[^"]*)"'))[1]);
    const users = await Promise.all(names.map(async (name, i) => {
      const context = await browser.newContext({ viewport: { width: i % 2 ? 390 : 1440, height: 900 }, serviceWorkers: 'block' });
      const page = await context.newPage();
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname !== '127.0.0.1' || !['3014','18180','19080','19501'].includes(url.port)) return route.abort();
        return route.continue();
      });
      await page.goto(origin + '/@vite/client');
      const uid = await page.evaluate(async ({ modules, email, password }) => {
        const f = await import('/src/lib/firebase.ts');
        if (f.auth.app.options.projectId !== 'demo-nestmate' || !f.auth.emulatorConfig) throw Error('Local emulators required');
        const auth = await import(modules[0]);
        const fs = await import(modules[1]);
        const { user } = await auth.createUserWithEmailAndPassword(f.auth, email, password);
        window.api = await import('/src/lib/nestmateBackend.ts');
        window.readDoc = async path => (await fs.getDocFromServer(fs.doc(f.db, path))).data();
        window.alerts = [];
        window.watch = () => api.subscribeLiveNotifications(user.uid, list => { window.alerts = list; });
        return user.uid;
      }, { modules, email: name + '-' + run + '@example.test', password: randomUUID() });
      await db.doc('users/' + uid).set({
        name, city:'Chennai', localities:['Adyar'], bio:'Looking for a quiet home', status:'active', role:i===2?'owner':'seeker',
        onboardingComplete:true, intentOnboardingComplete:true, isVerified:i===2, budget:16000,
        roommateDiscoveryEnabled:i!==3, roommateDiscoveryConsentVersion:1,
        notificationPreferences:{ emailAlerts:false },
        housingPreferences:{ activeIntents:[roles[i]], preferredCities:['Chennai'], preferredLocalities:['Adyar'],
          budgetMax:16000, ...(i===2 ? { associatedListingId:listing } : {}) },
      });
      await page.evaluate(() => { watch(); });
      return {
        page, uid,
        ui: async path => {
          const tab = await context.newPage();
          tab.on('pageerror', error => console.error('UI exception',error.message));
          tab.setDefaultTimeout(12000);
          await tab.goto(origin + path);
          return tab;
        },
        call: (fn,...args) => page.evaluate(([fn,args]) => api[fn](...args).catch(e => { throw Error(e.code + " " + e.message); }), [fn,args]),
        read: path => page.evaluate(path => readDoc(path).catch(e => { throw Error(e.code); }), path),
        alert: async id => {
          await page.waitForFunction(id => alerts.some(a => a.id === id), id, {timeout:12000});
          return page.evaluate(id => alerts.find(a => a.id === id), id);
        }
      };
    }));
    const [a,b,c,d] = users;
    assert.equal(new Set(users.map(u=>u.uid)).size,4);
    pass('four isolated Firebase Auth sessions');
    await db.doc('listings/' + listing).set({
      ownerId:c.uid, title:'Adyar private room', city:'Chennai', locality:'Adyar', roomType:'Private room',
      monthlyRent:12345, deposit:15000, status:'active', publicationVersion:2, contentApprovedVersion:'v1',
      ownerVerified:true, isLiveInRoom:true, lastConfirmedAt:FieldValue.serverTimestamp(),
    });
    const people = await a.call('fetchBoundedExploreRoommates',{ currentUid:a.uid, city:'Chennai',pageSize:48 });
    const find = u => people.roommates.find(p => p.uid===u.uid);
    assert.ok(find(b)?.resolvedIntent.isTeamUpSeeker);
    assert.equal(find(c)?.associatedListingId, listing);
    assert.ok(!find(a) && !find(d));
    assert.equal((await d.call('fetchPlaceByIdBackend',listing)).rent,12345);
    pass('roommate visibility, selected live-in home and rent');
    const request = () => a.call('sendConnectionRequestBackend', b.uid, null, { note:'Shall we look together?' });
    const [team, inbox] = await Promise.all([a.ui('/roommates'),b.ui('/notifications')]);
    const button = team.locator('article[data-r]').filter({hasText:'Bala'}).locator('[data-conn]');
    await button.waitFor();
    await capture(team,'01-team');
    await button.click();
    await b.page.waitForFunction(uid => alerts.some(n => n.ty==='req' && n.fromUserId===uid),a.uid,{timeout:10000});
    const id = await b.page.evaluate(uid => alerts.find(n => n.ty==='req' && n.fromUserId===uid).connectionId,a.uid);
    assert.ok(id);
    pass('desktop Team Up button delivered a live request');
    assert.equal(await request(),id);
    assert.equal((await b.alert(id+'_pending')).fromUserId,a.uid);
    await assert.rejects(d.call('updateConnectionStatusBackend',id,'accepted'), /recipient|permission/i);
    await inbox.locator('[data-na=Accepted]').waitFor();
    await capture(inbox,'02-request');
    await inbox.locator('[data-nt="'+id+'_pending"] [data-na=Accepted]').click();
    const {roomId} = await a.alert(id+'_accepted');
    assert.equal((await b.call('updateConnectionStatusBackend',id,'accepted')).roomId,roomId);
    await Promise.all([team.close(),inbox.close()]);
    pass('mobile Accept button and repeated decision reuse one chat');
    assert.equal((await a.alert(id+'_accepted')).roomId,roomId);
    assert.ok(roomId);
    assert.equal((await b.read('notifications/'+id+'_pending')).read,true);
    pass('Team Up request, duplicate retry, recipient decision and two alerts');
    const room = 'chatRooms/'+roomId;
    const send = (u,key,text) => u.call('sendMessageBackend',roomId,text,'',key);
    await send(a,'first','Hello Bala');
    await send(a,'first','Hello Bala');
    await assert.rejects(a.call('sendMessageBackend',roomId,'Hello Bala','','first','tour_proposal'), /retry does not match/);
    const notice = roomId+'_first';
    assert.equal((await b.alert(notice)).roomId,roomId);
    assert.equal((await b.read(room)).unreadBy[b.uid],1);
    assert.equal((await b.read(room+'/messages/first')).content,'Hello Bala');
    await send(a,'second','Adyar?');
    assert.equal(await b.call('markConversationReadBackend',roomId,'first'),false);
    assert.equal((await b.read(room)).unreadBy[b.uid],2);
    assert.equal(await b.call('markConversationReadBackend',roomId,'second'),true);
    await b.call('markVisibleAlertsReadBackend',[notice,roomId+'_second']);
    assert.equal((await b.read(room)).unreadBy[b.uid],0);
    assert.equal((await b.read('notifications/'+notice)).read,true);
    await send(b,'reply','Yes');
    assert.equal((await a.alert(roomId+'_reply')).fromUserId,b.uid);
    pass('two-way chat, retry deduplication, stale read protection and bell sync');
    await assert.rejects(c.read(room+'/messages/first'),/permission/i);
    await assert.rejects(d.read('notifications/'+notice),/permission/i);
    pass('unrelated accounts denied access');
    const [home,host] = await Promise.all([d.ui('/explore?room='+listing),c.ui('/notifications')]);
    await home.locator('[data-apply-place="'+listing+'"]:visible').first().click();
    await home.fill('#app-note','Can I visit?');
    await capture(home,'03-apply');
    await home.click('[data-app-submit]');
    await c.page.waitForFunction(id=>alerts.some(n=>n.listingId===id && n.ty==='app'),listing,{timeout:12000});
    const application = await c.page.evaluate(id => alerts.find(n=>n.listingId===id && n.ty==='app'),listing);
    assert.ok(application.roomId && application.applicationId);
    assert.notEqual(application.roomId,roomId);
    assert.equal((await c.alert(application.applicationId+'_pending')).applicationId,application.applicationId);
    await host.locator('[data-nt="'+application.id+'"]').click();
    const select = host.locator('[data-app-act="selected"][data-app-id="'+application.applicationId+'"]');
    await select.waitFor();
    await capture(host,'04-host');
    await select.click();
    await d.alert(application.applicationId+'_selected');
    assert.equal((await d.read('chatRooms/'+application.roomId)).unlocked,true);
    await Promise.all([home.close(),host.close()]);
    assert.equal((await c.read('notifications/'+application.applicationId+'_pending')).read,true);
    assert.equal((await d.alert(application.applicationId+'_selected')).roomId,application.roomId);
    await c.call('sendMessageBackend',application.roomId,'Visit tomorrow?','','visit');
    assert.equal((await d.alert(application.roomId+'_visit')).fromUserId,c.uid);
    for (const u of [a,b]) assert.equal(await u.page.evaluate(id => alerts.some(n=>n.roomId===id), application.roomId),false);
    pass('application, host selection, separate chat and isolated notifications');
    const other = await a.call('sendConnectionRequestBackend', c.uid, listing, {note:'Is your place available?'});
    await c.call('updateConnectionStatusBackend',other,'rejected');
    assert.equal((await a.alert(other+'_rejected')).fromUserId,c.uid);
    assert.equal((await c.read('notifications/'+other+'_pending')).read,true);
    pass('declined listing inquiry resolves only its own alert');
    const [chat, bell] = await Promise.all([a.ui('/messages?chat='+encodeURIComponent(roomId)),b.ui('/notifications')]);
    await chat.locator('#cin').fill('Shall we meet at noon?');
    await chat.locator('#csd').click();
    const row = bell.locator('[data-nt]').filter({hasText:'Shall we meet at noon?'});
    await row.locator('b').filter({hasText:'Arun'}).waitFor();
    await capture(bell,'05-alert');
    await row.click();
    await bell.locator('[data-thread-id="'+roomId+'"]').getByText('Shall we meet at noon?',{exact:false}).first().waitFor();
    await b.page.waitForFunction(r => alerts.filter(n=>n.roomId===r && n.ty==='msg').every(n=>n.r),roomId,{timeout:10000});
    assert.equal(await bell.locator('.nm-icebreakers').count(),0);
    await capture(bell,'06-chat');
    await capture(chat,'07-chat');
    pass('desktop composer to mobile notification, correct thread and read state');
    await Promise.all([chat.close(),bell.close()]);
    const burstStart = performance.now();
    await Promise.all([send(a,'parallel1','One'),send(a,'parallel2','Two'),send(b,'parallel3','Three')]);
    const counts = (await b.read(room)).unreadBy;
    assert.equal(counts[b.uid],2);
    assert.equal(counts[a.uid],1);
    pass('three concurrent sends preserved both unread counters in '+Math.round(performance.now()-burstStart)+' ms');
    await b.call('blockUserBackend',a.uid);
    await assert.rejects(send(a,'blocked','Are you there?'), /permission|unavailable|blocked/i);
    pass('blocking prevents further sends');
    for (const member of [a,b]) {
      const edit = await member.ui('/profile?section=edit');
      const profile = db.doc('users/'+member.uid);
      const draft = 'Architect ' + edit.viewportSize().width;
      await edit.fill('#ed-job', draft);
      const save = edit.locator('[data-sv]');
      await edit.context().setOffline(true);
      try {
        await save.click();
        await edit.waitForFunction(() => !document.querySelector('[data-sv]')?.disabled);
        assert.equal(await edit.inputValue('#ed-job'), draft);
        assert.notEqual((await profile.get()).data().profession, draft);
      } finally {
        await edit.context().setOffline(false);
      }
      await edit.waitForFunction(() => navigator.onLine);
      await save.click();
      const deadline = Date.now()+12000;
      while (Date.now()<deadline && (await profile.get()).data().profession!==draft) {
        await new Promise(resolve => setTimeout(resolve,200));
      }
      assert.equal((await profile.get()).data().profession,draft);
      pass('offline profile draft survives and saves after reconnect '+edit.viewportSize().width);
      await edit.close();
    }
    await db.doc('users/'+d.uid).update({
      onboardingComplete:false, intentOnboardingComplete:FieldValue.delete(),
      housingPreferences:FieldValue.delete(),
    });
    const legacy = await d.ui('/profile');
    for (const goal of ['find_room','list_room']) await legacy.locator('[data-switch-goal='+goal+']').waitFor();
    pass('returning legacy account can choose either goal');
  } finally {
    await browser.close();
    await deleteApp(app);
  }
}
main().catch(error => { console.error(error); process.exitCode=1; });
