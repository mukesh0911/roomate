// Run from the repository root against the isolated local preview only.
const fs=require('node:fs'),path=require('node:path'),{chromium,expect}=require('@playwright/test');
const out='.artifacts/production-readiness-v2',base='http://127.0.0.1:3001',widths=[320,360,375,390,414,430,768,1024,1280,1440,1920];
const results=[],exceptions=[],requests=[];
async function main(){
 const browser=await chromium.launch({headless:true});
 try{
  const guest=await browser.newContext(),member=await browser.newContext(),host=await browser.newContext(),staff=await browser.newContext();
  for(const ctx of [guest,member,host,staff])ctx.setDefaultTimeout(10000); for(const ctx of [guest,member,host,staff])ctx.on('page',p=>{p.on('pageerror',e=>exceptions.push(e.message));p.on('response',r=>{if(r.status()>=400)requests.push({status:r.status(),url:r.url().replace(/\?.*$/,'')});});});
  async function login(ctx,email){const p=await ctx.newPage();await p.goto(base+'/profile');await p.getByRole('button',{name:'Sign in or create account',exact:true}).click();await p.getByLabel('Email',{exact:true}).fill(email);await p.getByLabel('Password',{exact:true}).fill('NestMateLocal123!');await p.getByRole('button',{name:'Sign in with email',exact:true}).click();await expect(p.getByRole('heading',{name:'Your profile & preferences',exact:true})).toBeVisible();return p;}
  const gp=await guest.newPage(),mp=await login(member,'seeker@nestmate.local'),hp=await login(host,'host@nestmate.local'),sp=await login(staff,'reviewer@nestmate.local');
  async function sample(page,name,route,width){
   await page.setViewportSize({width,height:900});await page.goto(base+route);await page.waitForTimeout(600);
   const layout=await page.evaluate(()=>{
    const w=innerWidth,visible=e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
    const names=e=>(e.getAttribute('aria-label')||e.textContent||e.getAttribute('placeholder')||e.tagName).replace(/\s+/g,' ').slice(0,100);
    const all=[...document.querySelectorAll('button,input,select,textarea,a,summary')].filter(visible);
    return {scrollWidth:document.documentElement.scrollWidth,viewport:w,overflow:document.documentElement.scrollWidth>w+1,smallTargets:all.filter(e=>{const r=e.getBoundingClientRect();return r.width<32||r.height<32;}).map(e=>({name:names(e),width:Math.round(e.getBoundingClientRect().width),height:Math.round(e.getBoundingClientRect().height)})).slice(0,35),outsideControls:all.filter(e=>{const r=e.getBoundingClientRect();return r.left< -1||r.right>w+1;}).map(names).slice(0,20),heading:document.querySelector('main h1,section h1,h1')?.textContent||'',status:[...document.querySelectorAll('[role=alert]')].filter(visible).map(names)};
   });
   results.push({name,route,width,...layout});
   if([320,390,768,1440].includes(width))await page.screenshot({path:path.resolve(out,`${name}-${width}.png`),fullPage:true});
   console.log('AUDIT '+name+' '+width+' overflow='+layout.overflow+' smallTargets='+layout.smallTargets.length);
  }
  const screens=[[gp,'landing','/'],[gp,'rooms','/explore?city=Pune'],[gp,'room-detail','/explore?room=preview-room'],[gp,'help','/help'],[mp,'profile','/profile'],[mp,'preferences','/profile?section=prefs'],[mp,'saved','/saved'],[mp,'inbox','/messages?box=requests'],[mp,'notifications','/notifications'],[hp,'hosting','/listings'],[sp,'staff','/admin']];
  for(const width of widths)for(const [page,name,route] of screens)await sample(page,name,route,width);
  // Exercise visual states beyond the default screens without sending requests or saving preferences.
  for(const width of [320,390,768,1440]){
   await mp.setViewportSize({width,height:900});await mp.goto(base+'/explore?city=Pune');await mp.getByRole('button',{name:'Filters',exact:true}).click();await mp.screenshot({path:path.resolve(out,`filters-${width}.png`),fullPage:true});await mp.getByRole('button',{name:'Close dialog',exact:true}).click();
   await hp.setViewportSize({width,height:900});await hp.goto(base+'/listings?new=1');await expect(hp.getByRole('dialog')).toBeVisible();await hp.screenshot({path:path.resolve(out,`listing-draft-${width}.png`),fullPage:true});await hp.getByRole('button',{name:'Close dialog',exact:true}).click();
  }
 }finally{await browser.close();fs.writeFileSync(out+'/browser-audit.json',JSON.stringify({generatedAt:new Date().toISOString(),boundary:'Headless Chromium desktop viewport simulation; local demo fixtures; no physical devices; no messages/requests/preference saves',widths,results,exceptions,requests},null,2));}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
