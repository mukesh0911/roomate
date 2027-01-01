// Invoke through test-workflow-browser-only.cjs --surface-only --phase17.
const fs = require('node:fs');
const path = require('node:path');
const origin = 'http://127.0.0.1:4186';
module.exports = async ({a,b,env,sdk})=>{
  if(process.env.GCLOUD_PROJECT!=='demo-nestmate-workflows'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:18180') throw Error('Dedicated emulator required');
  const dir=path.resolve(process.env.NESTMATE_EVIDENCE_DIR || 'docs/assessment/review');
  const photos=path.resolve(require('node:os').tmpdir(),process.env.NESTMATE_EVIDENCE_DIR?'nestmate-qualification':'nestmate-phase17');
  for(const p of [dir,photos])fs.mkdirSync(p,{recursive:true});
  const extra=process.argv.includes('--follow-up');
  const recovery=process.argv.includes('--recovery');
  const edges=process.argv.includes('--edges');
  const samples=[],timings=[],errors=[];
  function write(){if(errors.length) process.exitCode=1;fs.writeFileSync(path.join(dir,edges?'edges.json':recovery?'recovery.json':extra?'follow-up.json':'browser.json'),JSON.stringify({timings,errors,samples},null,2)+'\n')}
  const nav=async (p,r)=>{
    await p.goto(origin+r,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.body.innerText.trim().length>50,undefined,{timeout:10000}).catch(()=>{});
    await p.waitForTimeout(850);
  };
  const snap=async(p,id)=>{
    await p.waitForTimeout(200);
    const name=id+'-'+p.viewportSize().width;
    await p.screenshot({path:path.join(photos,name+'.jpg'),type:'jpeg',quality:78,animations:'disabled',timeout:15000});
    samples.push(await p.evaluate(name=>{
      const nodes=[...document.querySelectorAll('button,a[href],input,select,textarea,[role=button]')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden');
      const selected = [...document.querySelectorAll('.acc button[aria-pressed=true], #cats button[aria-pressed=true]')].find(el => el.getClientRects().length);
      const bounds = selected?.getBoundingClientRect();
      const clippedTab = Boolean(bounds?.width && (bounds.left < -1 || bounds.right > innerWidth+1));
      const targets=nodes.flatMap(n=>{
        const r=n.getBoundingClientRect();
        if(r.width>=24&&r.height>=24||!n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return [];
        return [[n.tagName,n.id||n.className||n.getAttribute('aria-label')||n.innerText.slice(0,35),Math.round(r.width),Math.round(r.height)]];
      });
      return {name,clippedTab,targets,route:location.pathname+location.search,heading:document.querySelector('h1,h2,h3')?.innerText,
        controls:nodes.length,smallTargets:nodes.filter(n=>{const r=n.getBoundingClientRect();return r.width<24||r.height<24}).length,
        overflow:document.documentElement.scrollWidth-innerWidth};
    },name));write();
  };
  async function trial(id,p,fn){
    try{await fn()}catch(e){errors.push({id,reason:e.message.slice(0,400)});write();await snap(p,id+'-blocked')}
  }
  const requests=new Map();
  for(const p of [a,b]){
    p.setDefaultTimeout(9000);
    const list=[];requests.set(p,list);
    p.on('response',r=>{const u=new URL(r.url());if(u.port==='19501')list.push({name:u.pathname.split('/').pop(),ms:performance.now(),status:r.status()})});
  }
  async function time(p,action,button,feedback,confirm){
    await button.waitFor();
    await button.scrollIntoViewIfNeeded();
    await button.evaluate(el=>{
      window.measureAction?.stop();
      const measurement=window.measureAction={};
      const observer=new MutationObserver(()=>{
        observer.disconnect();
        requestAnimationFrame(()=>measurement.firstDomFrameMs=Math.round(performance.now()-measurement.click));
      });
      const start=event=>{
        if(!event.composedPath().includes(el))return;
        window.removeEventListener('click',start,true);
        measurement.click=performance.now();
        observer.observe(document.body,{attributes:true,childList:true,subtree:true,characterData:true});
      };
      measurement.stop=()=>{observer.disconnect();window.removeEventListener('click',start,true)};
      window.addEventListener('click',start,true);
    });
    const row={action};timings.push(row);
    const list=requests.get(p),index=list.length;
    const start=performance.now(),elapsed=()=>Math.round(performance.now()-start);
    try{
      await button.click();
      await Promise.allSettled([
        feedback().then(()=>row.feedbackMs=elapsed()).catch(()=>row.feedbackMs=null),
        confirm().then(()=>row.confirmedMs=elapsed()).catch(()=>row.confirmedMs=null)
      ]);
    }finally{
      row.calls=list.slice(index).map(x=>({...x,ms:Math.round(x.ms-start)}));
      row.firstDomFrameMs=await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
        window.measureAction?.stop();
        resolve(window.measureAction?.firstDomFrameMs??null);
      })))).catch(()=>null);
      write();
    }
  }
  async function persisted(col,fn){
    await env.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore(),deadline=Date.now()+9000;
      do{
        const items=(await sdk.getDocs(sdk.collection(db,col))).docs;
        if(items.some(d=>fn(d.data(),d.id)))return;
        await new Promise(r=>setTimeout(r,100));
      }while(Date.now()<deadline);
      throw Error('No confirmed write');
    });
  }
  const text=(p,re)=>p.getByText(re).first().waitFor();
  await a.setViewportSize({width:390,height:844});
  const publish = () => trial('publish',b,async()=>{
      const next=()=>b.locator('[data-p=nx]:visible').click();
      const option=(key,val)=>b.locator('[data-pk="'+key+'"][data-pv="'+val+'"]:visible').first().click();
      const send=async (edit)=>{
        const title=edit?'Updated Garden Suite':'Garden Suite';
        const submit=b.locator('[data-p=pub]:visible');
        await snap(b,edit?'edit-review':'create-review');
        await time(b,edit?'Edit listing':'Create listing',submit,
          ()=>b.locator('[data-p=pub]:disabled').waitFor({state:'attached'}),
          ()=>persisted('listingRevisions',d=>d.ownerId==='f'&&d.status==='pending'&&d.fields.title===title&&d.fields.occupancy==='single'&&d.fields.isLiveInRoom===true&&d.fields.householdLifestyle.answers.smoking==='never'&&d.fields.deposit===0&&d.fields.images.length===1));
        await text(b,/submitted for review/i);
        await snap(b,edit?'edited':'created');
        await nav(a,'/explore?tab=rooms');
        await a.locator('article.card').filter({hasText:'Browser Fixture Room'}).first().waitFor();
        if(await a.locator('article.card').filter({hasText:title}).count())throw Error('Unapproved listing reached another member');
      };
      await nav(b,'/explore?post=1');
      await b.locator('#pfile').setInputFiles(path.resolve('app/public/assets/nestmate/photos/01-hero-woman.webp'));
      await b.locator('[data-p=rm]').first().waitFor();
      await next();
      await option('type','Private room');await option('bhk','2 BHK');await option('occupancy','Single');
      await b.locator('#pcity').selectOption({label:'Pune'});
      await b.locator('#ploc').fill('Baner');
      await b.locator('#ptitle').fill('Garden Suite');
      await b.locator('#pdesc').fill('Quiet room next to a garden.');
      await next();
      await b.locator('#prent').fill('12000');await b.locator('#pdep').fill('0');
      await option('av','Now');await option('furn','Fully furnished');await next();
      await next();
      await text(b,/choose whether you live here/i);
      await b.locator('[data-set-livein="1"]').click();
      await next();
      await text(b,/complete all five living habits/i);
      for (const [key,value] of Object.entries({diet:'veg',smoking:'never',sleep:'early',guests:'rarely',cleanliness:'high'})) {
        await b.locator('[data-pf-hl="'+key+'"][data-pf-hlv="'+value+'"]').click();
      }
      await next();
      await send(false);
      await nav(b,'/listings');
      const created = b.locator('article[data-listing-id]').filter({hasText:'Garden Suite'});
      await created.locator('button[data-la=edit]:visible').click();
      await b.locator('[data-p=go][data-q="1"]:visible').first().click();
      if (await b.locator('#ptitle').inputValue() !== 'Garden Suite') throw Error('Wrong listing opened for edit');
      await b.locator('#ptitle').fill('Updated Garden Suite');
      await next();await next();await next();await send(true);
    });
  if(process.argv.includes('--owner-listing-row')){
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await sdk.updateDoc(sdk.doc(db,'listings','f-browser-place'),{
        isLiveInRoom:true,
        images:[origin+'/assets/nestmate/photos/02-private-room.webp'],
      });
    });
    const card = b.locator('.ml-compact-card').first();
    for (const width of [320,390,454,768,1440]) {
      await b.setViewportSize({width,height:900});
      await nav(b,'/listings');
      await card.locator('.ml-compact-actions [data-la="apl"]').waitFor({timeout:10000});
      const layout = await card.evaluate(node => {
        const bounds = selector => node.querySelector(selector).getBoundingClientRect();
        const thumb = bounds('.ml-compact-thumb');
        const info = bounds('.ml-compact-details');
        const actions = bounds('.ml-compact-actions');
        const box = node.getBoundingClientRect();
        return {
          detailsAlongsidePhoto:info.left >= thumb.right,
          actionsAlongsideDetails:actions.left >= info.right && actions.top < info.bottom && actions.bottom > info.top,
          withinCard:actions.right <= box.right + 1,
          compactAtNarrowWidth:innerWidth > 454 || box.height <= 76,
          pageFits:document.documentElement.scrollWidth <= innerWidth + 1,
        };
      });
      if (Object.values(layout).includes(false)) throw Error(width + ' listing layout ' + JSON.stringify(layout));
      if ([390,454,1440].includes(width)) await snap(b,'owner-listing-row');
      if (width === 320 || width === 454) {
        await card.getByRole('button',{name:/More options for/}).click();
        await card.getByRole('button',{name:'Edit listing',exact:true}).waitFor();
        await card.locator('.ml-menu-listing-details').getByText('Live-in Host (in Roommates)',{exact:true}).waitFor();
        if (width === 454) await snap(b,'owner-listing-more');
      }
    }
    await b.setViewportSize({width:1440,height:900});
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const original = (await sdk.getDoc(sdk.doc(db,'listings','f-browser-place'))).data();
      await sdk.setDoc(sdk.doc(db,'listings','f-row-second'),{...original,title:'Second fixture listing'});
    });
    await nav(b,'/listings');
    const rows = b.locator('.ml-cards-grid .ml-compact-card');
    await rows.nth(1).waitFor({timeout:10000});
    const [first, second] = await Promise.all([rows.nth(0).boundingBox(),rows.nth(1).boundingBox()]);
    if (Math.abs(first.x - second.x) > 1 || second.y < first.y + first.height) {
      throw Error('Multiple listings must stack one per row');
    }
    await snap(b,'owner-multiple-listings');
    write();
    return;
  }
  if(process.argv.includes('--explore-room-layout')){
    const context = await a.context().browser().newContext();
    const guest = await context.newPage();
    guest.setDefaultTimeout(10000);
    await env.withSecurityRulesDisabled(async ctx => {
      await sdk.updateDoc(sdk.doc(ctx.firestore(),'listings','f-browser-place'),{
        deposit:5000, partnersNeeded:2, occupancy:'single', availableFrom:'2027-02-01',
        images:[origin+'/assets/nestmate/photos/02-private-room.webp'],
      });
    });
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue() : route.abort());
    try {
      const card = guest.locator('article.card[data-i]').filter({hasText:'Browser Fixture Room'});
      for (const width of [1920,1440,1024,768,390,320]) {
        await guest.setViewportSize({width,height:950});
        await nav(guest,'/explore?tab=rooms');
        await card.locator('img').evaluate(img => img.decode());
        await card.locator('.room-card-match button').waitFor();
        const issues = await card.evaluate(node => {
          const bounds = selector => node.querySelector(selector).getBoundingClientRect();
          const photo = bounds('.ph');
          const image = bounds('img');
          const badge = bounds('.room-card-match .mp');
          const footer = bounds('.ft');
          const heightWithBadge = node.getBoundingClientRect().height;
          const overlay = node.querySelector('.room-card-match');
          overlay.hidden = true;
          overlay.style.display = 'none';
          const heightWithoutBadge = node.getBoundingClientRect().height;
          overlay.style.removeProperty('display');
          overlay.hidden = false;
          return {
            tinyPhoto:photo.height < 100 || photo.width < 64,
            incompletePhoto:Math.abs(photo.height-image.height) > 2 || Math.abs(photo.width-image.width) > 2,
            badgeOutsidePhoto:badge.left < photo.left || badge.right > photo.right ||
              badge.top < photo.top || badge.bottom > photo.bottom || photo.bottom - badge.bottom > 10,
            badgeAddsHeight:Math.abs(heightWithBadge - heightWithoutBadge) > 1,
            footerOverflow:footer.right > node.getBoundingClientRect().right || node.scrollWidth > node.clientWidth + 1,
            pageOverflow:document.documentElement.scrollWidth > innerWidth + 1,
          };
        });
        if (Object.values(issues).some(Boolean)) throw new Error(width + ' layout ' + JSON.stringify(issues));
        if ([1440,390].includes(width)) await snap(guest,'guest-rooms');
      }
      await guest.setViewportSize({width:1440,height:950});
      await guest.route('**/02-private-room.webp', route=>route.abort());
      await nav(guest,'/explore?tab=all');
      await card.locator('.room-cover-fallback:visible').waitFor();
      await snap(guest,'missing-room-photo');
      await guest.locator('[data-dismiss-guest-prefs]').click();
      await guest.locator('.guest-prompt').waitFor({state:'hidden'});
      await card.getByRole('button',{name:'Get match %'}).click();
      const dialog = guest.getByRole('dialog',{name:'Sign in to see your match'});
      await dialog.waitFor();
      await dialog.getByRole('button',{name:'Create account',exact:true}).click();
      await guest.getByRole('dialog',{name:'Create your account'}).waitFor();
      await snap(guest,'sign-up');
      await nav(a,'/explore?tab=rooms');
      const score = a.locator('article.card[data-i] .room-card-match button').filter({hasText:/\d+% match/}).first();
      await score.waitFor({timeout:10000});
      await snap(a,'signed-in-rooms');
      await a.setViewportSize({width:1440,height:950});
      await snap(a,'signed-in-rooms');
      await a.getByRole('button',{name:'List view',exact:true}).click();
      await a.locator('#g.list article.card[data-i] img').first().evaluate(img=>img.decode());
      await score.click();
      await a.locator('#nm-breakdown-ov #nm-modal-score:visible').waitFor({timeout:10000});

      let legacyResponses = 0;
      await a.route('**/readDiscovery', async route => {
        if (route.request().method() !== 'POST') return route.continue();
        const response = await route.fetch();
        const body = await response.json();
        const records = body.result?.records ?? body.data?.records;
        if (!Array.isArray(records)) return route.fulfill({response});
        for (const record of records) delete record.viewerCompatibility;
        legacyResponses++;
        await route.fulfill({response,json:body});
      });
      await nav(a,'/explore?tab=all');
      const estimate = a.locator('article.card[data-i] .ph .room-card-match button')
        .filter({hasText:/≈\s*\d+% match/}).first();
      await estimate.waitFor({timeout:10000});
      if (!legacyResponses) throw Error('Legacy response fixture did not run');
      await snap(a,'legacy-room-match');
      await estimate.click();
      await a.locator('#nm-breakdown-ov #nm-modal-score:visible').waitFor({timeout:10000});
      write();
    } finally {
      await context.close();
    }
    return;
  }
  if(process.argv.includes('--room-match')){
    await trial('search-preferences',a,async()=>{
      await env.withSecurityRulesDisabled(async ctx=>sdk.updateDoc(sdk.doc(ctx.firestore(),'users','e'),{
        city:'Chennai',localities:['Adyar'],budget:0,housingPreferences:{activeIntents:['find_room']},
      }));
      await nav(a,'/profile?section=prefs');
      const save=a.locator('[data-sv]:visible').first();
      const any=key=>a.locator('[data-k2="'+key+'"][data-v2="Any"]:visible');
      await save.click();
      await text(a,/choose a place type or any/i);
      await text(a,/choose single, shared or any/i);
      await a.locator('#pr-city').selectOption({label:'Pune'});
      await a.locator('[data-k2=areas][data-v2=Baner]').click();
      await a.locator('#pb1').fill('20000');
      await any('types').click();
      await any('occupancy').click();
      await save.click();
      await persisted('users',(d,id)=>id==='e' && d.city==='Chennai' && d.localities?.[0]==='Adyar' && d.housingPreferences?.preferredCities?.[0]==='Pune' && d.housingPreferences?.budgetMax===20000 && ['search.roomTypes','search.occupancy'].every(key=>d.preferencesV2?.answers?.[key]?.value==='any'));
      await nav(a,'/profile?section=prefs');
      for(const key of ['types','occupancy']){
        if(await any(key).getAttribute('aria-pressed')!=='true')throw Error('Lost '+key+' preference on reload');
      }
      await snap(a,'search-ready');
    });
    await publish();
    await trial('paged-notifications',a,async()=>{
      await env.withSecurityRulesDisabled(async ctx=>{
        const db=ctx.firestore(),batch=sdk.writeBatch(db);
        for(let i=0;i<402;i++){
          batch.set(sdk.doc(db,'notifications','bulk-'+i),{
            userId:i===401?'f':'e',type:'system',read:false,createdAt:sdk.serverTimestamp(),
            title:'Listing update',description:'Review your listing',
          });
        }
        await batch.commit();
      });
      await nav(a,'/notifications');
      await a.locator('[data-mar]:visible').click();
      await env.withSecurityRulesDisabled(async ctx=>{
        const db=ctx.firestore(), deadline=Date.now()+12000;
        do {
          const unread=await sdk.getDocs(sdk.query(sdk.collection(db,'notifications'),sdk.where('read','==',false)));
          const ids=unread.docs.map(d=>d.id).filter(id=>id.startsWith('bulk-'));
          if(ids.length===1 && ids[0]==='bulk-401')return;
          await a.waitForTimeout(250);
        }while(Date.now()<deadline);
        throw Error('Mark all must clear both pages and preserve the other account');
      });
      await snap(a,'all-read');
    });
    write();return;
  }
  if(edges){
    const audit=[];
    const stats=async(p,stage)=>{
      const metrics=await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(window.auditTiming)))));
      audit.push({stage,...metrics});
      fs.writeFileSync(path.join(dir,'latency.json'),JSON.stringify(audit,null,2)+'\n');
    };
    const begin=async button=>{
      await button.evaluate(el=>{
        const data=window.auditTiming={};
        el.addEventListener('click',()=>{
          const start=performance.now();
          const obs=new MutationObserver(()=>{
            obs.disconnect();
            requestAnimationFrame(()=>data.firstDomFrameMs=Math.round(performance.now()-start));
          });
          obs.observe(document.body,{attributes:true,childList:true,subtree:true,characterData:true});
        },{capture:true,once:true});
      });
      await button.click();
    };
    await trial('reply',a,async()=>{
      await nav(a,'/explore?tab=rooms');
      const card=a.locator('article.card').first();
      await card.locator('[data-msg]').first().click(); await begin(a.locator('#contact-send'));
      await card.getByText('Withdraw',{exact:true}).waitFor();await stats(a,'connect');
      await nav(b,'/connections');
      await begin(b.locator('[data-conn-chat="accepted"]').first());
      await b.getByText(/Connection.*accepted/i).waitFor();await stats(b,'accept');await nav(b,'/messages?chat=e___f');
      await nav(a,'/explore?tab=rooms');
      await begin(a.getByRole('button',{name:'Message the poster'}).first());await a.locator('#cin').waitFor();await stats(a,'message');
      await a.locator('#cin').fill('Can we visit this week?');await begin(a.locator('#csd'));
      await b.locator('.ms').getByText('Can we visit this week?',{exact:false}).first().waitFor();await stats(a,'send');
      await snap(b,'discussion');
    });
    await trial('visit',b,async()=>{
      await nav(b,'/messages?chat=e___f');
      // Digital agreements are not shipped. Do not advertise an unavailable action.
      if(await b.locator('[data-open-agreement]:visible').count()) throw Error('Unsupported agreement action');
      await b.locator('[data-open-tour-scheduler]:visible').first().click();
      await snap(b,'visit');
    });
    await trial('editor',a,async()=>{
      await nav(a,'/profile?section=edit');
      await a.locator('#ed-bio').fill('I prefer a calm household in Baner.');
      await begin(a.locator('[data-sv]:visible').first());await text(a,/profile saved/i);await stats(a,'profile');
      await nav(a,'/profile?section=prefs');
      await a.locator('#pb1').evaluate(el=>{el.value='25000';el.dispatchEvent(new Event('input',{bubbles:true}))});
      await begin(a.locator('[data-sv]:visible').first());await text(a,/preferences saved/i);await stats(a,'preferences');
    });
    await trial('owner',b,async()=>{
      await nav(b,'/listings');await b.locator('[data-la=menu]:visible').first().click();
      await begin(b.locator('[data-la=pz]:visible').first());await text(b,/listing paused/i);await stats(b,'pause');
    });
    await env.withSecurityRulesDisabled(async ctx=>sdk.setDoc(sdk.doc(ctx.firestore(),'admins','f@workflow.test'),{role:'admin',active:true}));
    await nav(b,'/admin');
    await trial('admin-settings',b,async()=>{
      await b.locator('.nv[data-n=settings]').click();await snap(b,'admin-settings');
      await b.setViewportSize({width:390,height:844});await snap(b,'admin-settings');
    });
    await b.setViewportSize({width:1440,height:950});
    await trial('verification-cycle',a,async()=>{
      // Deliberately use a one-pixel synthetic image in the isolated emulator.
      const upload=async attempt=>{
        await nav(a,'/profile?section=verify');
        await a.locator('#kyc-name').fill('Synthetic Applicant');
        await a.locator('#kyc-file').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lZkAAAAASUVORK5CYII=','base64')});
        await a.locator('#kyc-consent').check();
        await a.locator('[data-kyc=submit]').click();
        await persisted('verifications',(d,id)=>id==='e'&&d.status==='PENDING'&&d.resubmissionCount===attempt);
        await snap(a,'identity-pending-'+attempt);
        await nav(b,'/admin');await b.locator('.nv[data-n=verif]').click();
        await b.locator('[data-i="v:e"]').press('Enter');
      };
      await upload(0);
      await b.locator('[data-a=vrej][data-q=e]').click();
      await b.getByRole('button',{name:'Reject',exact:true}).last().click();
      await persisted('verifications',(d,id)=>id==='e'&&['REJECTED','RESUBMISSION_REQUIRED'].includes(d.status));
      await nav(a,'/profile?section=verify');await snap(a,'identity-returned');
      await upload(1);
      await b.locator('[data-a=vok][data-q=e]').click();
      await persisted('users',(d,id)=>id==='e'&&d.isVerified===true);
      await nav(a,'/profile?section=verify');await snap(a,'identity-approved');
    });
    await trial('moderation',b,async()=>{await nav(b,'/admin');
      await b.locator('.nv[data-n=users]').click();
      const user=b.locator('[data-i="u:e"]').first();
      await user.press('Enter');await snap(b,'inspect');
      await b.locator('[data-a=susp][data-q=e]').click();await snap(b,'suspend-confirm');
      await b.getByRole('button',{name:'Suspend',exact:true}).last().click();
      await persisted('users',(d,id)=>id==='e'&&d.status==='suspended');
      await nav(a,'/profile');await snap(a,'restricted');
      await nav(b,'/admin');await b.locator('.nv[data-n=users]').click();await user.press('Enter');
      await b.locator('[data-a=rein][data-q=e]').click();await persisted('users',(d,id)=>id==='e'&&d.status==='active');
      await snap(b,'reinstated');
    });
    await trial('logout',b,async()=>{
      await nav(b,'/profile');await b.locator('[data-so]:visible').first().click();
      await b.locator('#cfo').getByRole('button',{name:'Sign out',exact:true}).click();
      await b.waitForURL(origin+'/');await nav(b,'/messages');await snap(b,'signed-out');
    });
    write();return;
  }
  if(recovery){
    const observations=[];
    a.on('request',req=>{
      const u=new URL(req.url());
      if(u.port==='19501'&&req.method()==='POST')observations.push({op:u.pathname.split('/').pop(),action:req.postDataJSON()?.data?.action||'',at:Date.now()});
    });
    await trial('layouts',a,async()=>{
      await a.setViewportSize({width:1440,height:950});
      await nav(a,'/explore?tab=rooms');
      await a.getByRole('button',{name:'List view',exact:true}).first().click();
      await snap(a,'list-display');
      await a.getByRole('button',{name:'Grid view',exact:true}).first().click();
      await snap(a,'grid-display');
    });
    await a.setViewportSize({width:390,height:844});
    await trial('save-recovery',a,async()=>{
      await nav(a,'/profile?section=edit');
      await a.locator('#ed-bio').fill('Preserve this draft when the network fails');
      await a.route('**/updatePreferencesV2',async route=>{
        if(route.request().method()!=='POST')return route.continue();
        await new Promise(r=>setTimeout(r,2200));await route.abort('failed');
      });
      await a.locator('[data-sv]:visible').first().click();
      await snap(a,'unconfirmed');
      if(await a.getByText(/profile saved/i).count())throw Error('Premature save confirmation');
      await a.waitForTimeout(2600);await snap(a,'failed-save');
      observations.push({draftRetained:(await a.locator('#ed-bio').inputValue()).includes('Preserve this draft')});
      await a.unroute('**/updatePreferencesV2');
      if(!observations.at(-1).draftRetained)throw Error('Failed profile save lost the draft');
    });
    await trial('listen',a,async()=>{
      await nav(a,'/explore?tab=rooms');
      const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'}).first();
      await card.waitFor();await snap(a,'before-request');
      await card.locator('[data-msg]').first().click();await a.locator('#contact-send').click();
      await card.getByRole('button',{name:'Withdraw',exact:true}).waitFor();
      await nav(b,'/connections');await b.locator('[data-conn-chat="accepted"]').first().click();
      await card.getByRole('button',{name:'Message the poster'}).waitFor({timeout:12000});
      await snap(a,'peer-updated');
      await card.getByRole('button',{name:'Message the poster'}).click();
      await a.locator('#cin').fill('Delivery confirmation');
      await nav(b,'/messages');
      await time(a,'Delivery',a.locator('#csd'),()=>a.locator('.ms').getByText('Delivery confirmation',{exact:false}).first().waitFor(),()=>b.getByText(/Delivery confirmation/).first().waitFor());
      await snap(b,'peer-message');
      await b.getByRole('button',{name:/Unread/i}).first().click();await snap(b,'unread');
    });
    await trial('filter',a,async()=>{
      await nav(a,'/explore?tab=rooms');
      await a.getByRole('button',{name:/Filters/}).first().click();await snap(a,'filters');
    });
    fs.writeFileSync(path.join(dir,'requests.json'),JSON.stringify(observations,null,2)+'\n');
    write();return;
  }
  const guest=await a.context().browser().newContext({viewport:{width:390,height:844}});
  await guest.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
  const g=await guest.newPage();g.setDefaultTimeout(7000);
  if(extra){
    await trial('signup',g,async()=>{
      await nav(g,'/login');
      await g.getByRole('button',{name:'Create an account',exact:true}).click();
      await snap(g,'signup');
      await g.getByLabel('Full Name').fill('Audit Member');
      await g.getByLabel('Email',{exact:true}).fill('phase17@workflow.test');
      await g.getByLabel('Password',{exact:true}).fill('Fixture!One1748');
      await g.locator('form input[type=checkbox]').check();
      await g.getByRole('button',{name:'Create account',exact:true}).click();
      await g.waitForTimeout(2000);await snap(g,'signup-result');
    });
    await guest.close();
    const fresh=await a.context().browser().newContext({viewport:{width:390,height:844}});
    await fresh.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
    const visitor=await fresh.newPage();visitor.setDefaultTimeout(6000);
    await nav(visitor,'/explore?tab=rooms');await snap(visitor,'guest-rooms');
    await nav(visitor,'/messages');await snap(visitor,'guest-inbox');
    await fresh.close();
    await trial('hero',a,async()=>{
      await nav(a,'/');
      await a.getByLabel('City',{exact:true}).selectOption({label:'Pune'});
      const budget=a.getByLabel('Maximum monthly budget',{exact:true});
      await budget.selectOption({index:2});
      await a.getByRole('button',{name:'Search',exact:true}).click();
      await a.waitForURL(/explore.*city=Pune/);
      await a.getByText(/No Places Match These Filters/i).first().waitFor();
      await snap(a,'search-results');
    });
    await trial('room',a,async()=>{
      await nav(a,'/explore?room=f-browser-place');
      await a.getByRole('button',{name:'Share listing'}).first().click();await snap(a,'share');
    });
    await trial('bookmarks',a,async()=>{
      await nav(a,'/explore?tab=roommates');
      const heart=a.locator('article button').filter({hasNotText:/message|team up|connect/i}).first();
      await heart.click();await a.waitForTimeout(1300);
      await nav(a,'/saved?sub=1');await snap(a,'saved-person');
    });
    await trial('listing',b,async()=>{
      await nav(a,'/explore?tab=rooms');
      const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'}).first();
      await card.waitFor();
      const signal=async()=>env.withSecurityRulesDisabled(ctx=>sdk.setDoc(sdk.doc(ctx.firestore(),'discoverySignals','rooms_all'),{updatedAt:sdk.serverTimestamp()}));
      await nav(b,'/listings');
      await b.locator('[data-la=menu]:visible').first().click();await snap(b,'listing-menu');
      await time(b,'Pause',b.locator('[data-la=pz]:visible').first(),()=>text(b,/listing paused/i),()=>persisted('listings',(d,id)=>id==='f-browser-place'&&d.status==='paused'));
      await snap(b,'paused');
      // Local callable harness does not run deployed Firestore triggers.
      await signal();
      await card.waitFor({state:'detached'});
      await snap(a,'after-pause');
      await b.locator('[data-la=menu]:visible').first().click();
      await text(b,/approval required to resume/i);
      if(await b.locator('[data-la=pz]:visible').count())throw Error('Unapproved resume offered');
      await snap(b,'resume-blocked');
      await env.withSecurityRulesDisabled(async ctx=>sdk.updateDoc(sdk.doc(ctx.firestore(),'listings','f-browser-place'),{ownerVerified:true}));
      await nav(b,'/listings');await b.locator('[data-la=menu]:visible').first().click();
      await time(b,'Resume',b.locator('[data-la=pz]:visible').first(),()=>text(b,/listing resumed/i),()=>persisted('listings',(d,id)=>id==='f-browser-place'&&d.status==='active'));
      await signal();
      await card.waitFor();
      await snap(a,'after-resume');
      await b.locator('[data-la=menu]:visible').first().click();
      await b.locator('[data-la=edit]:visible').first().click();await snap(b,'edit-listing');
    });
    await publish();
    await trial('staff',b,async()=>{
      for(const role of ['moderator','admin']){
        await env.withSecurityRulesDisabled(async ctx=>sdk.setDoc(sdk.doc(ctx.firestore(),'admins','f@workflow.test'),{role,active:true}));
        await b.setViewportSize({width:1440,height:950});await nav(b,'/admin');
        await b.locator('.nv[data-n=support]').waitFor();
        const ids=await b.locator('.nv[data-n]').evaluateAll(nodes=>nodes.map(n=>n.dataset.n));
        for(const id of ids.filter(x=>['support','reports','dash','users','listings','verif','market','notif','team','admins'].includes(x))){
          await b.locator('.nv[data-n='+id+']').first().click();
          await b.waitForTimeout(400);await snap(b,role+'-'+id);
          await b.setViewportSize({width:390,height:844});await snap(b,role+'-'+id);
          await b.setViewportSize({width:1440,height:950});
        }
      }
    });
    await trial('signout',b,async()=>{
      await nav(b,'/profile');await b.locator('[data-so]:visible').first().click();await snap(b,'signout');
    });
    write();return;
  }
  await trial('guest',g,async()=>{
    await nav(g,'/login');await snap(g,'login');
    for(const [id,re] of [['reset',/forgot/i],['register',/sign up|create account/i]]){
      await nav(g,'/login');
      const link=g.getByRole('button',{name:id==='register'?'Create an account':re}).first();if(await link.isVisible()){await link.click();await snap(g,id)}
    }
    await nav(g,'/explore?tab=rooms');await snap(g,'guest-rooms');
    await nav(g,'/messages');await snap(g,'guest-inbox');
  });
  await guest.close();
  const card=a.locator('article.card').filter({hasText:'Browser Fixture Room'}).first();
  await trial('connect',a,async()=>{
    await nav(a,'/explore?tab=rooms');
    await card.getByRole('button',{name:'Message host'}).waitFor();
    await time(a,'Connect',card.locator('[data-msg]').first(),()=>text(a,/request sent|withdraw/i),()=>persisted('connections',d=>d.fromUserId==='e'&&d.status==='pending'));
    await snap(a,'pending');
    await nav(b,'/connections');await snap(b,'incoming');
    await time(b,'Accept',b.locator('[data-conn-chat="accepted"]').first(),()=>text(b,/Connection.*accepted/i),()=>persisted('connections',d=>d.fromUserId==='e'&&d.status==='accepted'));
    await snap(b,'accepted');
    await nav(a,'/explore?tab=roommates');
    await a.locator('article').filter({hasText:'Browser Host'}).first().locator('[data-conn]').waitFor();
    await snap(a,'personal-consent');
    await nav(a,'/explore?tab=rooms');
    const peer=a.locator('article').filter({hasText:'Browser Fixture Room'}).first();
    await peer.getByRole('button',{name:'Message the poster'}).waitFor();
    await time(a,'Message',peer.locator('[data-msg]').first(),()=>a.locator('.hn').filter({hasText:'Browser Host'}).waitFor(),()=>a.locator('#cin').waitFor());
    await a.locator('#cin').fill('Phase 17 handoff');
    await time(a,'Send',a.locator('#csd'),()=>a.locator('.ms').getByText('Phase 17 handoff',{exact:false}).first().waitFor(),()=>persisted('chatRooms',d=>d.lastMessage==='Phase 17 handoff'));
    await snap(a,'thread');
  });
  await trial('profile',a,async()=>{
    await nav(a,'/profile?section=edit');
    await a.locator('#ed-bio').fill('Looking for a room close to Baner this month.');
    await snap(a,'draft');
    await time(a,'Save profile',a.locator('[data-sv]:visible').first(),()=>text(a,/profile saved/i),()=>persisted('users',(d,id)=>id==='e'&&d.bio?.includes('close to Baner')));
    await snap(a,'saved-profile');
  });
  await trial('preferences',a,async()=>{
    await nav(a,'/profile?section=prefs');
    await a.locator('#pb1').evaluate(el=>{el.value='25000';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
    await time(a,'Preferences',a.locator('[data-sv]:visible').first(),()=>text(a,/preferences saved|please select|please enter|add a/i),()=>persisted('users',(d,id)=>id==='e'&&d.preferencesV2?.answers?.['search.budgetMax']?.value===25000));
    await snap(a,'preferences-submit');
  });
  await trial('application',a,async()=>{
    await nav(a,'/explore?room=f-browser-place');
    await a.locator('[data-apply-place]:visible').first().click();
    await snap(a,'screening');await a.locator('#answer-0').fill('Next month');
    await time(a,'Apply',a.locator('[data-app-submit]'),()=>a.locator('#answer-0').waitFor({state:'hidden'}),()=>persisted('applications',d=>d.listingId==='f-browser-place'));
    await nav(b,'/listings');await snap(b,'owner-listings');
    await b.locator('[data-la="apl"]').first().click();
    await b.locator('[data-apst]').first().waitFor();await snap(b,'applicants');
    await b.setViewportSize({width:390,height:844});await snap(b,'applicants');
    await b.locator('[data-apst]:visible').first().click();await snap(b,'applicant-action');
  });
  await trial('post',a,async()=>{
    await nav(a,'/explore?post=1');await snap(a,'post');
  });
  await env.withSecurityRulesDisabled(async ctx=>sdk.setDoc(sdk.doc(ctx.firestore(),'admins','f@workflow.test'),{role:'moderator',active:true}));
  await trial('staff',b,async()=>{
    await nav(b,'/admin');await b.locator('.mb[data-m="1"]').click();await b.getByRole('button',{name:'Support tickets',exact:true}).waitFor();
    await snap(b,'staff');
    await b.setViewportSize({width:1440,height:950});await snap(b,'staff');
    const labels=await b.locator('button').allTextContents();
    fs.writeFileSync(path.join(photos,'staff.json'),JSON.stringify(labels));
    for(const label of new Set(labels.map(x=>x.trim()).filter(x=>/^(overview|dashboard|reports|listings|users|support tickets|verifications|analytics|members|moderation|broadcasts|settings)$/i.test(x)))){
      const btn=b.getByRole('button',{name:label,exact:true}).first();
      if(await btn.isVisible()){await btn.click();await snap(b,'staff-'+label.replaceAll(' ','-'))}
    }
  });
  const routes=Object.keys(require('../../docs/assessment/controls.json')).filter(k=>k.endsWith(' 390')).map(k=>k.slice(0,-4));
  for(const [i,route] of routes.entries())await trial('route-'+i,a,async()=>{
    await a.setViewportSize({width:390,height:844});await nav(a,route);
    await snap(a,'route-'+i);
    if([0,6,16,18].includes(i)){await a.evaluate(()=>scrollTo(0,document.body.scrollHeight));await snap(a,'bottom-'+i);await a.evaluate(()=>scrollTo(0,0))}
    await a.setViewportSize({width:1440,height:950});await snap(a,'route-'+i);
  });
  write();
};
