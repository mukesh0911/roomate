// Observe the member fixture's initial views. This is a census, not functional acceptance.
const fs = require('node:fs');
const routes = [
  '/', '/login', '/explore', '/explore?tab=rooms', '/explore?tab=roommates', '/explore?tab=pg',
  '/explore?room=f-browser-place', '/explore?person=f', '/saved', '/saved?sub=1',
  '/messages', '/messages?box=requests', '/messages?box=closed', '/connections',
  '/notifications', '/listings', '/profile', '/profile?section=edit', '/profile?section=prefs',
  '/profile?section=verify', '/profile?section=settings', '/profile?section=settings&settingsTab=1',
  '/profile?section=settings&settingsTab=2','/account/delete','/newsletter','/admin','/help',
  '/about','/safety','/trust','/how-it-works','/privacy','/terms','/unmatched-audit-path'
];
module.exports=async page=>{
  if(process.env.GCLOUD_PROJECT!=='demo-nestmate-workflows') throw Error('Workflow fixture only');
  const rows=['requested\tresolved\twidth\toverflowPx\tvisibleControls\tdisabled\tdialogs\tfirstHeading'];
  const controls={};
  for(const route of routes){
    await page.goto('http://127.0.0.1:4186'+route,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.body.innerText.trim().length>40,undefined,{timeout:12000}).catch(()=>{});
    await page.waitForTimeout(650);
    for(const width of [320,360,390,430,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
      const info=await page.evaluate(()=>{
        const visible=e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden';
        const clean=s=>(s||'').replace(/\s+/g,' ').trim().slice(0,90);
        const controls=Array.from(document.querySelectorAll('a[href],button,input,select,textarea,[role=button],[role=tab],[role=switch]')).filter(visible);
        return {
          url:location.pathname+location.search,
          overflow:document.documentElement.scrollWidth-innerWidth,
          disabled:controls.filter(e=>e.matches(':disabled,[aria-disabled=true]')).length,
          dialogs:Array.from(document.querySelectorAll('dialog,[role=dialog]')).filter(visible).length,
          title:clean(Array.from(document.querySelectorAll('h1,h2,h3,[role=heading]')).find(visible)?.innerText),
          items:controls.map(e=>e.localName+' '+clean(e.getAttribute('aria-label')||e.title||e.innerText||e.placeholder||e.name||e.id||e.type))
        };
      });
      rows.push([route,info.url,width,info.overflow,info.items.length,info.disabled,info.dialogs,info.title].join('\t'));
      if([390,1440].includes(width)) controls[route+' '+width]=info.items;
    }
    fs.writeFileSync('docs/assessment/surfaces.tsv',rows.join('\n')+'\n');
    fs.writeFileSync('docs/assessment/controls.json',JSON.stringify(controls,null,2)+'\n');
  }
};
