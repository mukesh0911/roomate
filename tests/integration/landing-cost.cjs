// Load built assets from disk in a fresh context. All other requests are blocked.
const {chromium}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const assert=require('node:assert/strict');
const before=process.argv.includes('--baseline');
const root=before ? fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nestmate-before-')) : path.resolve('app/dist');
async function run(){
 if(before){
   // Rebuild the checkpoint using the same installed dependencies and environment.
   const {execFileSync}=require('node:child_process');
   const app=path.resolve('app');
   const vite=await import(require('node:url').pathToFileURL(path.join(app,'node_modules/vite/dist/node/index.js')).href);
   const changed=execFileSync('git',['diff','--name-only','acc344d','--','app/src'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean);
   const prior=new Map(changed.filter(name=>!name.includes('.test.')).map(name=>[path.resolve(name),execFileSync('git',['show','acc344d:'+name],{encoding:'utf8',maxBuffer:4000000})]));
   const previous=process.cwd();
   process.chdir(app);
   try {await vite.build({root:app,logLevel:'error',build:{outDir:root,emptyOutDir:false},
     plugins:[{name:'baseline-source',enforce:'pre',load(id){return prior.get(path.resolve(id.split('?')[0]))}}]});}
   finally{process.chdir(previous)}
 }
 const browser=await chromium.launch();
 const output=[];
 try{
  for(const width of [390,1440]){
   const p=await browser.newPage({viewport:{width,height:844},serviceWorkers:'block'});
   const files=new Set();
   await p.route('**/*',r=>{
     const u=new URL(r.request().url());
     const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
     if(u.origin!=='http://127.0.0.1:4186'||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
     if(f.endsWith('.js'))files.add(f);
     return r.fulfill({path:f});
   });
   await p.goto('http://127.0.0.1:4186/');
   await p.locator('.nm-home').waitFor({timeout:10000});
   await p.waitForTimeout(1200);
   const sizes=()=>[...files].map(file=>{
    const body=fs.readFileSync(file);
    return {file:path.basename(file),bytes:body.length,gzip:zlib.gzipSync(body).length};
   });
   const initial=sizes();
   // Scroll to the actual preview. A jump to the footer can skip it entirely.
   if(before) await p.evaluate(()=>window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
   else await p.locator('.nm-home main > div[aria-hidden="true"]').last().evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
   await p.waitForTimeout(1200);
   const afterScroll=sizes();
   output.push({width,initial,afterScroll});
   const backend=list=>list.some(x=>x.file.startsWith('nestmateBackend-'));
   console.log(width,initial.map(v=>v.file),initial.reduce((s,v)=>s+v.gzip,0),backend(afterScroll));
   assert.equal(backend(initial),before);
   assert.ok(backend(afterScroll));
   await p.close();
  }
 }finally{await browser.close()}
 fs.writeFileSync('docs/verification/landing-'+(before?'before':'after')+'.json',JSON.stringify(output,null,2)+'\n');
}
run().catch(e=>{console.error(e);process.exitCode=1});
