const {spawn,execFileSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
// Resolve the installed CLI on each machine; never depend on a developer's home.
let cli;
try { cli=require.resolve('firebase-tools/lib/bin/firebase.js'); }
catch {
 const globalRoot=execFileSync(process.platform==='win32'?'npm.cmd':'npm',['root','-g'],{encoding:'utf8',shell:process.platform==='win32',windowsHide:true}).trim();
 cli=path.join(globalRoot,'firebase-tools','lib','bin','firebase.js');
}
if(!fs.existsSync(cli))throw Error('Install Firebase CLI 15.15.0 before running isolated workflow tests.');
const started=Date.now();
const regressions=process.argv.includes('--regressions');
const backendOnly=process.argv.includes('--backend-only');
const browserSecurity=process.argv.includes('--browser-security-only');
const browserOnly=process.argv.includes('--browser-only')||browserSecurity;
const command=regressions?'node scripts/test-workflow-rule-regressions.cjs':browserOnly?'node scripts/test-workflow-browser-only.cjs'+(browserSecurity?' --security-only':''):'node scripts/test-workflow-emulator.cjs'+(backendOnly?' --backend-only':'');
const child=spawn(process.execPath,['--require',require.resolve('./storage-runtime-lines.cjs'),cli,'emulators:exec','--config','app/firebase.workflow.json','--only','auth,firestore,storage','--project','demo-nestmate-workflows',command],{env:{...process.env,DEBUG:'',FIREBASE_DEBUG:'',CI:'true'},windowsHide:true,stdio:['ignore','pipe','pipe']});
// Firebase debug output can include process environment: never forward it.
let diagnostic='';
const unsafeLine=line=>/environment|FIRE_?BASE_TOKEN|GOOGLE_APPLICATION_CREDENTIALS|SECRET|PASSWORD|API_KEY/i.test(line);
for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{
 for(const line of String(chunk).split('\n')){
  const trimmed=line.trim();
  if(!trimmed||unsafeLine(trimmed))continue;
  if(/^(Error:|FAIL |PASS |.*rules.*[Ee]rror|.*[Ee]mulator.*(error|failed|exited)|.*(SyntaxError|ReferenceError|TypeError|AssertionError|TimeoutError|ENOENT|ECONNREFUSED|EADDRINUSE|ERR_)|.*Timeout \d+ms|.*browserType\.|.*locator\.)/.test(trimmed))diagnostic+=trimmed+'\n';
 }
});
child.on('exit',code=>{
 const f='docs/workflow-correction/'+(regressions?'rules-results.json':backendOnly?'backend-only-results.json':browserSecurity?'browser-security-results.json':browserOnly?'browser-only-results.json':'emulator-results.json');
 const readFresh=rel=>fs.existsSync(rel)&&fs.statSync(rel).mtimeMs>=started?JSON.parse(fs.readFileSync(rel,'utf8')):null;
 const report=readFresh(f);
 if(report){
  console.log(regressions?JSON.stringify({tests:report.numTotalTests,passed:report.numPassedTests,failed:report.numFailedTests,failures:report.testResults?.flatMap(s=>s.assertionResults.filter(t=>t.status==='failed').map(t=>({name:t.fullName,error:t.failureMessages})))},null,2):JSON.stringify(report,null,2));
 }else{
  console.log('No fresh result artifact: run did not complete the workflow script.');
 }
 const runProgress=readFresh('docs/workflow-correction/run-progress.json');
 const browserProgress=readFresh('docs/workflow-correction/browser-progress.json');
 if(code){
  if(!report&&runProgress)console.log('run-progress:',JSON.stringify(runProgress,null,2));
  if(browserProgress)console.log('browser-progress:',JSON.stringify(browserProgress,null,2));
  if(diagnostic)console.log(diagnostic.slice(-7000));
  if(process.env.GITHUB_ACTIONS==='true'){
   const failed=(report?.results||[]).filter(r=>r.status==='FAIL').concat((browserProgress?.results||[]).filter(r=>r.status==='FAIL')).concat((runProgress?.results||[]).filter(r=>r.status==='FAIL'));
   const summary={exitCode:code,browserPhase:browserProgress?.phase||null,runPhase:runProgress?.phase||null,failed,diagTail:diagnostic.split('\n').filter(Boolean).slice(-12).join(' | ')};
   console.log('::error title=Workflow Emulator Failure::'+JSON.stringify(summary).replace(/[\r\n]+/g,' ').slice(0,2500));
  }
 }
 console.log('Emulator process exit:',code);
 process.exitCode=code||0;
});
