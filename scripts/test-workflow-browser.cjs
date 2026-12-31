async function keyboardPicker(page, trigger, inputId) {
 const [chooser] = await Promise.all([
  page.waitForEvent('filechooser', { timeout: 8000 }),
  page.locator(trigger).press('Enter'),
 ]);
 if (await chooser.element().getAttribute('id') !== inputId) throw Error('Wrong picker for ' + trigger);
 return chooser;
}
const {spawn}=require('node:child_process');
const {createRequire}=require('node:module'),path=require('node:path'),fs=require('node:fs');
const rootRequire=createRequire(path.resolve('package.json'));
module.exports=async function browserChecks(env,sdk){
 if(!process.env.FIREBASE_AUTH_EMULATOR_HOST||!process.env.GCLOUD_PROJECT.startsWith('demo-'))throw Error('Demo Auth emulator required.');
 const project = process.env.GCLOUD_PROJECT;
 const port = name => {
  const [host, value] = (process.env[name] || '').split(':');
  if (!['127.0.0.1','localhost'].includes(host) || !/^\d+$/.test(value)) throw Error('Expected local ' + name);
  return value;
 };
 const authPort = port('FIREBASE_AUTH_EMULATOR_HOST');
 const firestorePort = port('FIRESTORE_EMULATOR_HOST');
 const storagePort = port('FIREBASE_STORAGE_EMULATOR_HOST');
 const callablePort = Number(process.env.WORKFLOW_CALLABLE_PORT || 19501);
 if (!Number.isInteger(callablePort) || callablePort < 1 || callablePort > 65535) throw Error('Invalid callable port');
 const callableServer=spawn(process.execPath,[path.resolve('scripts/test-callable-server.cjs')],{env:process.env,windowsHide:true,stdio:['ignore','ignore','pipe']});
 let workerDiagnostics = '';
 callableServer.stderr.on('data', chunk => {
  workerDiagnostics = (workerDiagnostics + String(chunk).split('\n').filter(line => line.startsWith('Local job')).join('\n') + '\n').slice(-4000);
 });
 const stopCallable=()=>{if(callableServer.exitCode===null)callableServer.kill();};
 process.once('exit',stopCallable);
 // Warm the actual SDK callable handlers before seeding fixtures.
 // Success requires the genuine unauthenticated rejection from each handler.
 for(const name of ['readDiscovery','getInteractionContext']) {
  const deadline=Date.now()+360000;let ready=false;
  while(Date.now()<deadline&&!ready) {
   if(callableServer.exitCode!==null){stopCallable();throw Error("Local callable HTTP host exited before readiness.");}
   try {
    const response=await fetch('http://127.0.0.1:'+callablePort+'/'+process.env.GCLOUD_PROJECT+'/us-central1/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:name==='readDiscovery'?{action:'people'}:{targetUid:'fixture'}}),signal:AbortSignal.timeout(180000)});
    const result=await response.json();ready=response.status===401&&result.error?.status==='UNAUTHENTICATED';
   } catch {}
   if(!ready)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  if(!ready){stopCallable();throw Error('Callable HTTP host did not become ready: '+name);}
 }
 const {initializeApp,deleteApp}=rootRequire('firebase-admin/app'),{getAuth}=rootRequire('firebase-admin/auth');
 const admin=initializeApp({projectId:process.env.GCLOUD_PROJECT},'workflow-browser');
 const password='IsolatedFixturePassword123!';
 for(const id of ['e','f'])await getAuth(admin).createUser({uid:id,email:id+'@workflow.test',password,emailVerified:true});
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  for(const id of ['e','f'])await sdk.setDoc(sdk.doc(db,'users',id),{name:id==='e'?'Browser Applicant':'Browser Host',bio:'Looking for compatible flatmates in Baner.',city:'Pune',localities:['Baner'],status:'active',intentOnboardingComplete:true,onboardingComplete:true,budget:20000,connectsUsed:0,blockedUserIds:[],housingPreferences:{activeIntents:['team_up'],preferredCities:['Pune'],preferredLocalities:['Baner']},roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true});
  await sdk.setDoc(sdk.doc(db,'listings','f-browser-place'),{ownerId:'f',ownerName:'Browser Host',title:'Browser Fixture Room',city:'Pune',locality:'Baner',roomType:'Private room',flatType:'2BHK',monthlyRent:12000,partnerShare:12000,totalRent:12000,deposit:0,status:'active',screeningQuestions:['Move date?'],images:['http://127.0.0.1:4186/assets/nestmate/photos/01-hero-woman.webp'],preferredGender:'Any',createdAt:sdk.Timestamp.now()});
 });
 const processEnv={...process.env,VITE_FIREBASE_API_KEY:'demo-key',VITE_FIREBASE_AUTH_DOMAIN:project+'.firebaseapp.com',VITE_FIREBASE_PROJECT_ID:project,VITE_FIREBASE_STORAGE_BUCKET:project+'.appspot.com',VITE_FIREBASE_MESSAGING_SENDER_ID:'123456',VITE_FIREBASE_APP_ID:'demo-app',VITE_USE_FIREBASE_EMULATORS:'true',VITE_ACCOUNT_EXPORT_ENABLED:'true',VITE_BROADCASTS_ENABLED:'true',VITE_FIREBASE_AUTH_EMULATOR_PORT:authPort,VITE_FIRESTORE_EMULATOR_PORT:firestorePort,VITE_FIREBASE_STORAGE_EMULATOR_PORT:storagePort,VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT:String(callablePort)};
 const server=spawn(process.execPath,[path.resolve('app/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--strictPort','--port','4186'],{cwd:path.resolve('app'),env:processEnv,windowsHide:true,stdio:['ignore','pipe','pipe']});
 let serverOutput='';for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>{serverOutput=(serverOutput+chunk.toString()).slice(-6000);});
 const {chromium}=rootRequire('@playwright/test');let browser;
 const results=[],errors=[],consoleErrors=[];
 const progress=phase=>fs.writeFileSync('docs/workflow-correction/browser-progress.json',JSON.stringify({phase,updatedAt:new Date().toISOString(),results},null,2));
 progress('preparing Vite');
 try{
  const until=Date.now()+180000;let ready=false;while(Date.now()<until){
   if(server.exitCode!==null)throw Error('Dedicated Vite server exited: '+serverOutput);
   try{const response=await fetch('http://127.0.0.1:4186/src/main.tsx',{signal:AbortSignal.timeout(15000)});if(response.ok){await response.text();ready=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,500));
  }if(!ready)throw Error('Dedicated Vite entry did not become ready: '+serverOutput);
  // Transform the existing large lazy route before starting assertion clocks.
  const exploreModule=await fetch('http://127.0.0.1:4186/src/pages/ExplorePage.tsx',{signal:AbortSignal.timeout(180000)});
  if(!exploreModule.ok)throw Error('Explore module failed to compile');await exploreModule.text();
  progress('launching browser');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:process.platform==='linux'?['--no-sandbox','--disable-dev-shm-usage']:[]});
  const contexts=await Promise.all([browser.newContext({viewport:{width:1440,height:1000}}),browser.newContext({viewport:{width:1440,height:1000}})]);
  for(const context of contexts) await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   return ['127.0.0.1','localhost'].includes(url.hostname)?route.continue():route.abort();
  });
  const pages=await Promise.all(contexts.map(c=>c.newPage()));
  for(const page of pages){page.setDefaultNavigationTimeout(180000);page.setDefaultTimeout(90000);}
  for(let i=0;i<pages.length;i++){
   progress('signing in fixture '+i);
   const page=pages[i];page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text().slice(0,1000));});
   await page.goto('http://127.0.0.1:4186/login',{waitUntil:'domcontentloaded'});
   await page.getByLabel('Email',{exact:true}).fill((i===0?'e':'f')+'@workflow.test');
   await page.getByLabel('Password',{exact:true}).fill(password);
   await page.getByRole('button',{name:'Sign in with email',exact:true}).click();
   await page.getByRole('button',{name:'Sign in with email',exact:true}).waitFor({state:'hidden'});
  }
  const [a,b]=pages;
  if (process.argv.includes('--surface-only')) {
   if (process.argv.includes('--phase17')) await require('../tests/integration/phase17.cjs')({a,b,env,sdk});
   else await require('../tests/integration/surface-inventory.cjs')(a);
   return {results, pageErrors:errors};
  }
  const step=async(name,fn)=>{if(process.argv.includes('--security-only')&&!name.startsWith('Untrusted listing'))return;progress(name);try{await fn();results.push({name,status:'PASS'});progress(name+' complete');}catch(e){results.push({name,status:'FAIL',error:e.message});progress(name+' failed');throw e;}};
  await step('Discovery outage shows a retry state and recovers without losing the page',async()=>{
   const unavailable=route=>route.abort('failed');
   await a.route('**/readDiscovery',unavailable);
   await a.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
   await a.getByText('Couldn’t load listings',{exact:true}).waitFor();
   await a.unroute('**/readDiscovery',unavailable);
   await a.getByRole('button',{name:'Try again',exact:true}).click();
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).waitFor();
   if(!a.url().includes('tab=rooms'))throw Error('Retry lost the selected discovery category');
  });
  await step('Featured Saved persists after reload and opens the actual listing ID',async()=>{
   await a.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
   const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'}).first();
   await card.waitFor();
   await card.locator('button[data-bookmark="f-browser-place"]').click();
   await card.locator('button[data-bookmark="f-browser-place"][aria-pressed="true"]:not([aria-disabled="true"])').waitFor();
   await a.goto('http://127.0.0.1:4186/saved',{waitUntil:'domcontentloaded'});
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).waitFor();
   await a.reload({waitUntil:'domcontentloaded'});
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).waitFor();
   await a.goto('http://127.0.0.1:4186/',{waitUntil:'domcontentloaded'});
   await a.locator('.nm-home main > div[aria-hidden="true"], .nm-live').last()
     .evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
   await a.locator('.nm-live a').filter({hasText:'Browser Fixture Room'}).first().click();
   await a.locator('.rd [data-msg]:visible, .rd [data-apply-place]:visible').first().waitFor();
   if(new URL(a.url()).searchParams.get('room')!=='f-browser-place')throw Error('Featured card lost the actual listing ID');
  });
  await step('Removing a saved listing in a second tab persists on the original account',async()=>{
   const second=await a.context().newPage();
   try {
    await second.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
    const saved='article.card button[data-bookmark="f-browser-place"]';
    await second.locator(saved+'[aria-pressed="true"]').first().click();
    await second.locator(saved+'[aria-pressed="false"]:not([aria-disabled="true"])').first().waitFor();
    await a.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
    await a.locator(saved+'[aria-pressed="false"]').first().waitFor({timeout:15000});
    await env.withSecurityRulesDisabled(async ctx=>{
     const member=await sdk.getDoc(sdk.doc(ctx.firestore(),'users','e'));
     if (!member.exists() || member.data().savedRoomIds?.includes('f-browser-place')) throw Error('Bookmark persisted after removal');
    });
    // The next journey follows this inquiry across Explore and Saved.
    await a.locator(saved+'[aria-pressed="false"]').first().click();
    await a.locator(saved+'[aria-pressed="true"]:not([aria-disabled="true"])').first().waitFor();
   } finally {await second.close()}
  });
  await step('Rooms Message requests listing consent; poster accepts in existing Connections UI',async()=>{
   await a.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
   const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'});
   await card.waitFor();await card.getByRole('button',{name:'Contact host'}).waitFor();await card.locator('[data-msg]').click();
   await a.locator('#contact-note').fill('Is the room available?');
   await a.locator('#contact-send').click();
   await a.getByText(/request sent/i).first().waitFor();
   await card.getByRole('button',{name:'Withdraw',exact:true}).waitFor();
   await a.goto('http://127.0.0.1:4186/explore?tab=all',{waitUntil:'domcontentloaded'});
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).getByRole('button',{name:'Withdraw',exact:true}).waitFor();
   await a.goto('http://127.0.0.1:4186/saved',{waitUntil:'domcontentloaded'});
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).getByRole('button',{name:'Withdraw',exact:true}).waitFor();
   await a.goto('http://127.0.0.1:4186/explore?tab=roommates',{waitUntil:'domcontentloaded'});
   const pendingPeer=a.locator('article').filter({hasText:'Browser Host'}).first();
   await pendingPeer.locator('[data-conn]').waitFor();
   if(await pendingPeer.locator('[data-msg]').count())throw Error('Listing inquiry granted personal access');
   await env.withSecurityRulesDisabled(async ctx=>{const docs=await sdk.getDocs(sdk.query(sdk.collection(ctx.firestore(),'connections'),sdk.where('fromUserId','==','e'),sdk.where('toUserId','==','f')));if(docs.size!==1)throw Error('Duplicate cross-section request');});
   await b.goto('http://127.0.0.1:4186/connections',{waitUntil:'domcontentloaded'});
   await b.locator('[data-conn-chat="accepted"]').first().click();
   await b.getByText(/Connection.*accepted/i).waitFor();
  });
  await step('Accepted consent is Message on room cards and details after reload',async()=>{
   await a.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
   const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'});
   await card.getByRole('button',{name:'Message the poster'}).waitFor();
   const cardScore=await card.locator('.mp').innerText();
   await card.locator('.ph img').first().waitFor();
   await card.locator('.ph img').first().evaluate(img=>img.decode());
   await card.getByText('Browser Fixture Room',{exact:true}).click();
   await a.locator('[data-msg]:visible').first().getByText(/Message/).waitFor();
   if(!(await a.locator('.rd').innerText()).includes('Browser Host'))throw Error('Incorrect listing owner');
   if(cardScore.includes('100%')&&!cardScore.includes('≈'))throw Error('Sparse preferences produced an unjustified full match');
  });
  await step('Roommates keeps personal consent separate and accepted listing sends a real message',async()=>{
   await a.goto('http://127.0.0.1:4186/explore?tab=roommates',{waitUntil:'domcontentloaded'});
   const peer=a.locator('article').filter({hasText:'Browser Host'}).first();
   await peer.locator('[data-conn]').waitFor();
   if(await peer.locator('[data-msg]').count()) throw Error('Listing grant leaked into Team Up');
   await a.goto('http://127.0.0.1:4186/explore?tab=rooms',{waitUntil:'domcontentloaded'});
   const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'});
   await card.getByRole('button',{name:'Message the poster'}).waitFor();
   await card.locator('[data-msg]').click();
   await a.locator('.hn').filter({hasText:'Browser Host'}).waitFor();
   await a.locator('#cin').fill('Browser message from listing consent');
   await a.waitForURL(url => url.searchParams.has('chat'));
   const roomId=new URL(a.url()).searchParams.get('chat');
   await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const room = sdk.doc(db, 'chatRooms', roomId);
    const batch = sdk.writeBatch(db);
    const createdAt = sdk.Timestamp.now();
    const content = 'Incoming message while a draft is open';
    batch.set(sdk.doc(room, 'messages', 'draft-refresh-fixture'), { senderId: 'f', content, read: false, createdAt });
    batch.update(room, { lastMessage: content, lastMessageId: 'draft-refresh-fixture', lastMessageAt: createdAt, updatedAt: createdAt });
    await batch.commit();
   });
   await a.locator('.ms').getByText('Incoming message while a draft is open', { exact: false }).first().waitFor();
   if(await a.locator('#cin').inputValue()!=='Browser message from listing consent')throw Error('Realtime hydration discarded the unsent message draft');
   await a.locator('#csd').click();
   await a.locator('.ms .b2:not(.is-pending)').getByText('Browser message from listing consent',{exact:false}).first().waitFor();
   if(!new URL(a.url()).searchParams.get('chat'))throw Error('Selected conversation has no stable URL');
   await a.reload({waitUntil:'domcontentloaded'});
   await a.locator('#cin').waitFor();
   await a.locator('.ms').getByText('Browser message from listing consent',{exact:false}).first().waitFor();
   await b.goto('http://127.0.0.1:4186/messages',{waitUntil:'domcontentloaded'});
   await b.getByText('Browser message from listing consent',{exact:false}).first().waitFor();
  });
  await step('Chat file denial, retry, private object path, recipient download and one notification (injected first denial then Firebase Storage)', async()=>{
    const chat=new URL(a.url()).searchParams.get('chat')
    const f={name:'check-in.txt',mimeType:'text/plain',buffer:Buffer.from('Gate opens at ten')}
    const storageUpload = url => url.port === storagePort && url.hostname === '127.0.0.1'
      && url.searchParams.get('name')?.startsWith('chats/' + chat + '/');
    const isUpload = req => req.method() === 'POST' && storageUpload(new URL(req.url()));
    const denyUpload = route => isUpload(route.request())
      ? route.fulfill({status:403,headers:{'access-control-allow-origin':'http://127.0.0.1:4186'},json:{error:{code:403,message:'Denied'}}})
      : route.fallback();
    await a.route(storageUpload, denyUpload);
    try {
      await (await keyboardPicker(a, '#choose-chat-file', 'cfile')).setFiles(f);
      await a.getByText('You do not have permission to access this file.',{exact:false}).first().waitFor();
      await a.locator('.ms .is-pending').waitFor({state:'detached'});
    } finally {
      await a.unroute(storageUpload, denyUpload);
    }
    const [upload] = await Promise.all([a.waitForRequest(isUpload), a.locator('#cfile').setInputFiles(f)]);
    const key = new URL(upload.url()).searchParams.get('name');
    await a.locator('.ms .chat-file-pill').first().waitFor()
    await b.goto(a.url(),{waitUntil:'domcontentloaded'})
    const pill=b.locator('.ms .chat-file-pill').first()
    await pill.waitFor()
    const [file]=await Promise.all([b.waitForEvent('download'),pill.click()])
    if(!fs.readFileSync(await file.path()).equals(f.buffer))throw Error('file mismatch')
    await env.withSecurityRulesDisabled(async ctx=>{
     const db=ctx.firestore(),msgs=await sdk.getDocs(sdk.collection(db,'chatRooms',chat,'messages'))
     const matches=msgs.docs.filter(d=>d.data().content===f.name)
     if(matches.length!==1||matches[0].data().imagePath!==key)throw Error('Duplicated attachment or wrong path')
     const notice=await sdk.getDoc(sdk.doc(db,'notifications',chat+'_'+matches[0].id))
     if(notice.data()?.userId!=='f')throw Error('Attachment notice missing')
    })
  })
  await step('Visit scheduler rejects old dates, cancels, proposes video and in-person tours, syncs accept and decline',async()=>{
    await b.goto(a.url(),{waitUntil:'domcontentloaded'})
    const open=()=>a.locator('[data-open-tour-scheduler]:visible').first().click()
    await open()
    await a.locator('[data-close-tour-scheduler]').last().click()
    await open()
    const input=a.locator('#nm-tour-date-input')
    await input.fill('2020-01-01')
    await a.click('[data-submit-tour]')
    await a.getByText('Choose tomorrow or a later date.',{exact:false}).first().waitFor()
    await input.fill(await input.getAttribute('min'))
    await a.click('[data-tour-type=video_tour]')
    await a.fill('#nm-tour-note-input','Video availability check')
    await a.click('[data-submit-tour]')
    await b.locator('[data-tour-action=confirm]').first().click()
    await a.locator('.nm-tour-confirmed-box').first().waitFor()
    await open();await a.click('[data-submit-tour]')
    await b.locator('[data-tour-action=decline]').first().click()
    await a.locator('.nm-tour-status-pill.declined').first().waitFor()
    await a.reload({waitUntil:'domcontentloaded'})
    await a.locator('.nm-tour-status-pill.declined').first().waitFor()
    await a.locator('.nm-tour-confirmed-box').first().waitFor()
  })
  await step('Message notification opens the correct thread and pages earlier messages', async () => {
   const chat = new URL(a.url()).searchParams.get('chat');
   await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore(), batch = sdk.writeBatch(db);
    for (let index = 0; index < 55; index++) {
     batch.set(sdk.doc(db, 'chatRooms', chat, 'messages', 'history-' + index), {
      senderId: 'f', content: 'Earlier fixture message ' + index, createdAt: sdk.Timestamp.fromMillis(1700000000000 + index),
     });
    }
    batch.set(sdk.doc(db, 'notifications', 'history-notification'), {
     userId: 'e', actorId: 'f', type: 'message', roomId: chat, title: 'Open the history fixture', read: false, createdAt: sdk.Timestamp.now(),
    });
    await batch.commit();
   });
   await a.goto('http://127.0.0.1:4186/notifications', { waitUntil: 'domcontentloaded' });
   await a.locator('.nt').filter({ hasText: 'Open the history fixture' }).click();
   await a.waitForURL(url => url.searchParams.get('chat') === chat);
   await a.locator('[data-inbox-box="chats"][aria-pressed="true"]').waitFor();
   await a.getByRole('button', { name: 'Load earlier messages' }).click();
   await a.locator('.ms').getByText('Earlier fixture message 0', { exact: true }).waitFor();
   const loaded = await a.locator('.ms .b2').evaluateAll(nodes => nodes.map(node =>
    [...node.childNodes].filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.textContent).join('').trim()
   ).filter(text => text.startsWith('Earlier fixture message ')));
   if (loaded.length !== 55 || new Set(loaded).size !== 55) throw Error('History contains a duplicate or gap');
  });
  await step('Apply is independent; owner receives the actual questionnaire response',async()=>{
   await a.goto('http://127.0.0.1:4186/explore?room=f-browser-place',{waitUntil:'domcontentloaded'});
   await a.locator('[data-apply-place="f-browser-place"]:visible').first().click();
   await a.locator('#answer-0').fill('Next week');await a.locator('[data-app-submit]').click();
   await a.getByText('Application submitted',{exact:false}).waitFor();
   await b.goto('http://127.0.0.1:4186/listings',{waitUntil:'domcontentloaded'});
   await b.locator('[data-la="apl"]').first().click();
   await b.evaluate(()=>{window.__workflowClicks=[];document.addEventListener('click',event=>window.__workflowClicks.push(event.target.closest('button')?.outerHTML),true)});
   await b.locator('[data-apst]').first().click();
   try{await b.locator('#tst').getByText(/shortlisted|Application updated/i).waitFor();}catch(error){
    const state=await b.evaluate(()=>({clicks:window.__workflowClicks,map:window.APC_MAP,toast:document.getElementById('tst')?.textContent}));throw Error(error.message+' Fixture diagnostics: '+JSON.stringify({...state,consoleErrors}));
   }
  });
  await step('A PG applicant can apply and the host can record a move-in and move-out', async () => {
   const id = 'f-browser-pg';
   await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await sdk.updateDoc(sdk.doc(db, 'users', 'f'), { isVerified: true });
    await sdk.setDoc(sdk.doc(db, 'listings', id), {
     title: 'Managed browser PG', description: 'A managed accommodation for the browser fixture.',
     ownerId: 'f', status: 'active', flatType: 'PG / Coliving', roomType: 'PG / Coliving', publicationVersion: 2,
     ownerVerified: true, contentApprovedVersion: 'browser-fixture', bedCapacity: 1, monthlyRent: 10000,
     priceUnit: 'bed', city: 'Pune', locality: 'Baner', createdAt: sdk.Timestamp.now(),
    });
   });
   await a.goto('http://127.0.0.1:4186/explore?room=' + id, { waitUntil: 'domcontentloaded' });
   await a.getByText(/1 bed available/).waitFor();
   await a.getByRole('button', { name: 'Apply for a bed', exact: true }).filter({ visible: true }).first().click();
   await a.getByRole('button', { name: 'Submit Application', exact: true }).click();
   await a.getByText('Application submitted', { exact: true }).waitFor();
   await b.goto('http://127.0.0.1:4186/listings', { waitUntil: 'domcontentloaded' });
   await b.locator('[data-la="apl"]').filter({ visible: true }).first().waitFor();
   await b.locator('article[data-listing-id="f-browser-pg"] [data-la="apl"]').filter({ visible: true }).first().click();
   await b.locator('[data-app-select]').filter({ visible: true }).first().click();
   await b.getByRole('button', { name: 'Record move-in', exact: true }).filter({ visible: true }).first().click();
   await b.locator('#cfo').getByRole('button', { name: 'Record move-in', exact: true }).click();
   await b.getByText('Move-in recorded.', { exact: true }).waitFor();
   await b.getByRole('button', { name: 'Record move-out', exact: true }).filter({ visible: true }).first().click();
   await b.locator('#cfo').getByRole('button', { name: 'Record move-out', exact: true }).click();
   await b.getByText('Move-out recorded.', { exact: true }).waitFor();
   await env.withSecurityRulesDisabled(async ctx => {
    await sdk.deleteDoc(sdk.doc(ctx.firestore(), 'listings', id));
   });
  });
  await step('Detail navigation preserves query state through browser Back and reload',async()=>{
   await a.goto('http://127.0.0.1:4186/explore?tab=rooms&q=Baner&max=20000',{waitUntil:'domcontentloaded'});
   const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'});
   await card.waitFor(); await card.locator('.t').first().click();
   await a.waitForURL(url=>url.searchParams.get('room')==='f-browser-place');
   await a.locator('.rd [data-msg]:visible, .rd [data-apply-place]:visible').first().waitFor();
   await a.goBack({waitUntil:'domcontentloaded'});
   await a.waitForURL(url=>!url.searchParams.has('room'));
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).waitFor();
   if(await a.locator('#q').inputValue()!=='Baner')throw Error('Back lost search query');
   if(new URL(a.url()).searchParams.get('max')!=='20000')throw Error('Back lost budget');
   await a.reload({waitUntil:'domcontentloaded'});
   await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).waitFor();
   if(await a.locator('#q').inputValue()!=='Baner')throw Error('Reload lost search query');
  });
  await step('Account export downloads private current-user records through the callable and worker',async()=>{
   await env.withSecurityRulesDisabled(async ctx=>{
    await sdk.updateDoc(sdk.doc(ctx.firestore(),'users','e'),{exportOwnMarker:'owned-export-fixture'});
    await sdk.updateDoc(sdk.doc(ctx.firestore(),'users','f'),{exportPrivateMarker:'peer-private-export-fixture'});
   });
   await a.goto('http://127.0.0.1:4186/profile?section=settings',{waitUntil:'domcontentloaded'});
   const [download]=await Promise.all([
    a.waitForEvent('download',{timeout:30000}), a.locator('[data-ex]').click()
   ]);
   const contents=require('node:zlib').gunzipSync(fs.readFileSync(await download.path())).toString('utf8');
   if(!contents.includes('owned-export-fixture')||contents.includes('peer-private-export-fixture'))throw Error('Export scope does not isolate private accounts');
   if(download.suggestedFilename()!=='nestmate-data.ndjson.gz')throw Error('Unexpected export download format');
  });
  await step('Privacy and announcement settings persist and enforce discovery opt-in',async()=>{
   await a.goto('http://127.0.0.1:4186/profile?section=settings',{waitUntil:'domcontentloaded'});
   await a.locator('[data-st="1"]').click();
   await a.locator('[data-vis="hidden"]').click();
   await a.locator('[data-vis="discoverable"]:not([disabled])').waitFor();
   await a.reload({waitUntil:'domcontentloaded'});
   await a.locator('[data-vis="discoverable"]').waitFor();
   const discoveryResponse=b.waitForResponse(response=>response.url().endsWith('/readDiscovery') && response.request().postDataJSON()?.data?.action==='people');
   await b.goto('http://127.0.0.1:4186/explore?tab=roommates',{waitUntil:'domcontentloaded'});
   const discovery=await (await discoveryResponse).json();
   if(!Array.isArray(discovery.result?.records)||discovery.result.records.some(record=>record.uid==='e'))throw Error('Gateway did not enforce saved discovery opt-out');
   await env.withSecurityRulesDisabled(async ctx=>{
    const own=await sdk.getDoc(sdk.doc(ctx.firestore(),'users','e'));
    if(own.data().roommateDiscoveryEnabled!==false)throw Error('Discovery setting was not saved');
   });
   await b.goto('http://127.0.0.1:4186/explore?tab=roommates',{waitUntil:'domcontentloaded'});
   await b.getByText(/0 people loaded|No Roommate Candidates Yet|No Other Roommates in This View Yet/i).or(b.locator('article .msgb').first()).waitFor();
   if(await b.locator('article').filter({hasText:'Browser Applicant'}).count())throw Error('A historical connection reinserted an opted-out member into discovery');
   await a.locator('[data-vis="discoverable"]').click();
   await a.locator('[data-vis-inline-submit=team_up]').click();
   await a.locator('[data-vis=hidden]:not([disabled])').waitFor();
   await a.locator('[data-st="2"]').click();
   await a.locator('[data-sw="broadcasts"]').click();
   await a.locator('[data-sw="broadcasts"][aria-checked="false"]:not([disabled])').waitFor();
   await a.reload({waitUntil:'domcontentloaded'});
   await a.locator('[data-sw="broadcasts"][aria-checked="false"]').waitFor();
   const emailMessages = a.getByRole('switch', { name: 'Messages email alerts' });
   await emailMessages.click();
   await a.locator('[data-sw="email-message"][aria-checked="false"]:not([disabled])').waitFor();
   await a.reload({ waitUntil: 'domcontentloaded' });
   await a.getByRole('switch', { name: 'Messages email alerts', checked: false }).waitFor();
   await env.withSecurityRulesDisabled(async ctx=>{
    const own=await sdk.getDoc(sdk.doc(ctx.firestore(),'users','e'));
    if(own.data().notificationPreferences?.broadcasts!==false)throw Error('Announcement preference was not saved');
    if(own.data().notificationPreferences?.emailCategories?.message!==false)throw Error('Message email preference was not saved');
   });
  });
  await step('Discarding a profile photo draft does not upload or publish the file', async () => {
   await a.goto('http://127.0.0.1:4186/profile?section=edit', { waitUntil: 'domcontentloaded' });
   let initialAvatar;
   await env.withSecurityRulesDisabled(async ctx => {
    initialAvatar = (await sdk.getDocFromServer(sdk.doc(ctx.firestore(), 'users', 'e'))).data().avatar;
   });
   let storageWrites = 0;
   const track = request => {
    if (new URL(request.url()).port === storagePort && ['POST', 'PUT'].includes(request.method())) storageWrites++;
   };
   a.on('request', track);
   try {
    await (await keyboardPicker(a, '#choose-profile-photo', 'efile')).setFiles({
     name: 'draft-photo.png', mimeType: 'image/png',
     buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kv1sAAAAASUVORK5CYII=', 'base64'),
    });
    await a.locator('img[src^="blob:"]').waitFor();
    await a.getByRole('button', { name: 'Discard', exact: true }).click();
    await a.locator('img[src^="blob:"]').waitFor({ state: 'detached' });
    let storedAvatar;
    await env.withSecurityRulesDisabled(async ctx => {
     storedAvatar = (await sdk.getDocFromServer(sdk.doc(ctx.firestore(), 'users', 'e'))).data().avatar;
    });
    if (storedAvatar !== initialAvatar || storageWrites !== 0) throw Error('Discarded photo was uploaded or published');
   } finally {
    a.off('request', track);
   }
  });
  await step('Help route stores a real support ticket and denies peer reads',async()=>{
   await a.goto('http://127.0.0.1:4186/help',{waitUntil:'domcontentloaded'});
   await a.getByRole('heading',{name:'Help, safety & platform guide',exact:true}).waitFor();
   await a.getByLabel('Topic',{exact:true}).selectOption('account');
   await a.getByLabel('Message',{exact:true}).fill('Isolated browser support fixture: account access concern.');
   await a.getByRole('button',{name:'Send request',exact:true}).click();
   const receipt=a.getByRole('status').filter({hasText:'Your support request was stored.'});
   await receipt.waitFor();
   const id=(await receipt.locator('strong').textContent()).trim();
   await env.withSecurityRulesDisabled(async ctx=>{
    const ticket=await sdk.getDoc(sdk.doc(ctx.firestore(),'supportTickets',id));
    if(!ticket.exists()||ticket.data().userId!=='e'||ticket.data().topic!=='account'||ticket.data().status!=='open'||ticket.data().message!=='Isolated browser support fixture: account access concern.')throw Error('Ticket receipt does not match stored request');
   });
   let denied=false;
   try { await sdk.getDoc(sdk.doc(env.authenticatedContext('f').firestore(),'supportTickets',id)); }
   catch(error) { if(error.code==='permission-denied')denied=true;else throw error; }
   if(!denied)throw Error('Peer could read a private support request');
   await env.withSecurityRulesDisabled(async ctx => {
    await sdk.setDoc(sdk.doc(ctx.firestore(), 'admins', 'f@workflow.test'), { role: 'moderator', active: true });
   });
   await b.goto('http://127.0.0.1:4186/admin', { waitUntil: 'domcontentloaded' });
   await b.getByRole('button', { name: 'Support tickets', exact: true }).click();
   const ticket = b.locator('article').filter({ hasText: id });
   await ticket.getByRole('button', { name: 'Update ticket' }).click();
   await ticket.getByLabel('New status').selectOption('resolved');
   await ticket.getByLabel('Internal handling note').fill('Verified account access with the member.');
   await ticket.getByRole('button', { name: 'Save ticket' }).click();
   await ticket.waitFor({ state: 'hidden' });
   await b.getByLabel('Ticket status').selectOption('resolved');
   await ticket.getByText('Previous note — Verified account access with the member.').waitFor();
   await a.reload({waitUntil:'domcontentloaded'});
   await a.getByRole('heading',{name:'Help, safety & platform guide',exact:true}).waitFor();
  });
  await step('Untrusted listing and profile text cannot create delegated action controls',async()=>{
   const payload='<button class="injected-action" data-gone="1" data-app-submit="1">Injected action</button>';
   await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await sdk.updateDoc(sdk.doc(db,'listings','f-browser-place'),{title:payload,ownerName:payload,description:payload,amenities:[payload],houseRules:[payload]});
    await sdk.updateDoc(sdk.doc(db,'users','f'),{name:payload,bio:payload,profession:payload});
   });
   await a.goto('http://127.0.0.1:4186/explore?room=f-browser-place',{waitUntil:'domcontentloaded'});
   await a.locator('.rd [data-msg]:visible, .rd [data-apply-place]:visible').first().waitFor();
   if(await a.locator('.injected-action').count())throw Error('Listing text created an actionable element');
   const title=await a.locator('.rd h2').first().textContent();if(title!==payload)throw Error('Listing title was not preserved as literal text');
   await a.goto('http://127.0.0.1:4186/explore?tab=roommates',{waitUntil:'domcontentloaded'});
   await a.locator('article.rm').filter({hasText:payload.slice(0,80)}).first().waitFor();
   if(await a.locator('.injected-action').count())throw Error('Profile text created an actionable element');
   await env.withSecurityRulesDisabled(async ctx=>{
    await sdk.setDoc(sdk.doc(ctx.firestore(),'notifications','hostile-text-fixture'),{userId:'e',actorId:'f',type:'system',title:payload,description:payload,read:false,createdAt:sdk.Timestamp.now()});
   });
   await a.goto('http://127.0.0.1:4186/notifications',{waitUntil:'domcontentloaded'});
   await a.locator('.nt').filter({hasText:'Injected action'}).first().waitFor();
   if(await a.locator('.injected-action').count())throw Error('Notification text created an actionable element');
   await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await sdk.updateDoc(sdk.doc(db,'listings','f-browser-place'),{title:'Browser Fixture Room',ownerName:'Browser Host',description:'',amenities:[],houseRules:[]});
    await sdk.updateDoc(sdk.doc(db,'users','f'),{name:'Browser Host',bio:'',profession:''});
   });
  });
  for(const width of [390,768,1440]){
   await a.setViewportSize({width,height:900});await a.goto('http://127.0.0.1:4186/explore?room=f-browser-place',{waitUntil:'domcontentloaded'});await a.locator('.rd [data-msg]:visible, .rd [data-apply-place]:visible').first().waitFor();
   const overflow=await a.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
   const clippedFactor=await a.locator('.bars b').evaluateAll(labels=>labels.some(label=>label.scrollWidth>label.clientWidth+1));
   await a.locator('.kf').getByText(/No deposit|Zero deposit/).waitFor();
   results.push({name:'Actual detail layout at '+width,status:overflow||clippedFactor?'FAIL':'PASS'});
   await a.screenshot({path:'docs/workflow-correction/browser-detail-'+width+'.png',fullPage:true});
  }
  await step('Newsletter opt-in persists and can be withdrawn with the keyboard', async () => {
   await a.goto('http://127.0.0.1:4186/newsletter', { waitUntil: 'domcontentloaded' });
   const subscribe = a.getByRole('button', { name: 'Subscribe', exact: true });
   await subscribe.focus();
   await a.keyboard.press('Enter');
   await a.getByText('You are subscribed.', { exact: true }).waitFor();
   await a.reload({ waitUntil: 'domcontentloaded' });
   await a.getByRole('button', { name: 'Unsubscribe', exact: true }).click();
   await a.getByText('You are unsubscribed.', { exact: true }).waitFor();
  });
  await step('Account deletion confirmation queues cleanup and preserves anonymized peer history', async () => {
   await a.goto('http://127.0.0.1:4186/account/delete', { waitUntil: 'domcontentloaded' });
   const confirm = a.getByRole('button', { name: 'Permanently delete account' });
   await confirm.waitFor();
   if (!await confirm.isDisabled()) throw Error('Delete is enabled without the confirmation phrase');
   await a.getByLabel('Type DELETE to confirm').fill('DELETE');
   await confirm.click();
   await a.getByRole('status').filter({ hasText: 'Your deletion request was submitted' }).waitFor();
   const deadline = Date.now() + 90000;
   let lastState;
   let completed = false;
   while (Date.now() < deadline) {
    await env.withSecurityRulesDisabled(async ctx => {
     const db = ctx.firestore();
     const job = await sdk.getDocFromServer(sdk.doc(db, 'accountDeletionJobs', 'e'));
     lastState = job.data();
     if (lastState?.status !== 'complete') return;
     const user = await sdk.getDoc(sdk.doc(db, 'users', 'e'));
     if (user.data()?.status !== 'deleted') throw Error('Deletion barrier was not finalized');
     const history = await sdk.getDocs(sdk.collection(db, 'chatRooms', 'e___f', 'messages'));
     const retained = history.docs.find(message => message.data().content === 'Browser message from listing consent');
     if (retained?.data().senderName !== 'Deleted member') throw Error('Shared message was removed or retained its original identity');
     completed = true;
    });
    if (completed) {
     await b.goto('http://127.0.0.1:4186/messages?chat=e___f', { waitUntil: 'domcontentloaded' });
     await b.locator('.hn').filter({ hasText: 'Deleted member' }).waitFor();
     await b.locator('.ms').getByText('Browser message from listing consent', { exact: false }).first().waitFor();
     await b.locator('[data-inbox-box="closed"][aria-pressed="true"]').waitFor();
     return;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
   }
   throw Error('Deletion job did not complete (' + (lastState?.status || 'missing') + ', ' + (lastState?.phase || 'unknown phase') + '). ' + workerDiagnostics.trim());
  });
 }catch(error){if(!results.some(r=>r.status==='FAIL'))results.push({name:'Browser setup or flow',status:'FAIL',error:error.message});
  if(browser)for(const [index,context] of browser.contexts().entries())for(const page of context.pages())await page.screenshot({path:'docs/workflow-correction/browser-failure-'+index+'.png',timeout:10000}).catch(()=>{});
 }
 finally{stopCallable();process.removeListener('exit',stopCallable);if(browser)await browser.close();server.kill();await deleteApp(admin);}
 if(process.argv.includes('--surface-only')) return {results,pageErrors:errors};
 fs.writeFileSync('docs/workflow-correction/browser-results.json',JSON.stringify({results,pageErrors:errors},null,2));
 return {results,pageErrors:errors};
};
