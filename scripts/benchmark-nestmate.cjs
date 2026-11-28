// Synthetic launch baseline. Default is a dry run; never targets production.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const fromFunctions=createRequire(path.resolve('app/functions/package.json'));
const arg=name=>process.argv.find(v=>v.startsWith('--'+name+'='))?.slice(name.length+3);
const prefix='load_v2_',accounts=10000,listings=5000,concurrency=100;
const uid=i=>prefix+'user_'+String(i).padStart(5,'0'),listingId=i=>prefix+'room_'+String(i).padStart(5,'0');
async function pool(items,cap,run){let next=0;await Promise.all(Array.from({length:Math.min(cap,items.length)},async()=>{while(next<items.length){const index=next++;await run(items[index],index);}}));}
const percentile=(values,p)=>values.length?[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.ceil(values.length*p)-1)]:null;
async function main(){
 const project=arg('project'),emulator=project?.startsWith('demo-'),seed=process.argv.includes('--seed'),run=process.argv.includes('--run');
 if(!project||!emulator&&project!=='nestmate-staging-20261126')throw Error('Select a demo project or the isolated NestMate staging project. Production is forbidden.');
 if(emulator)for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])if(!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env[key]||''))throw Error('Loopback Auth and Firestore emulators required.');
 if(!emulator&&(seed||run)&&process.env.NESTMATE_LOAD_APPROVED_PROJECT!==project)throw Error('Set NESTMATE_LOAD_APPROVED_PROJECT to the isolated staging project after reviewing the dry run.');
 const plan={project,prefix,accounts,activeListings:listings,concurrency,productionDataCopied:false,actions:{seed,run},boundary:'Synthetic data only. Auth, discovery HTTP callables and preference mutations. This does not certify all mutation types, physical devices, email delivery or browser CWV.'};
 if(!seed&&!run){console.log(JSON.stringify({...plan,dryRun:true},null,2));return;}
 const {initializeApp,deleteApp}=fromFunctions('firebase-admin/app'),{getFirestore,Timestamp}=fromFunctions('firebase-admin/firestore'),{getAuth}=fromFunctions('firebase-admin/auth');
 const app=initializeApp({projectId:project}),db=getFirestore(app),auth=getAuth(app),output=arg('output')||'.artifacts/nestmate-scale.json';
 fs.mkdirSync(path.dirname(output),{recursive:true});
 try{
  if(seed){
   // Deterministic IDs make reruns restartable. Only this synthetic namespace is
   // overwritten; the tool has no deletion or production-copy operation.
   for(let offset=0;offset<accounts;offset+=1000){const users=Array.from({length:Math.min(1000,accounts-offset)},(_,i)=>({uid:uid(offset+i),email:uid(offset+i)+'@nestmate.invalid',emailVerified:true,displayName:'Synthetic member '+(offset+i)}));const imported=await auth.importUsers(users);if(imported.failureCount)throw Error('Synthetic Auth import did not complete. Review import configuration.');}
   const projector=require('../app/functions/discoveryV2').createDiscoveryV2({getDb:()=>db,HttpsError:Error});
   const now=Timestamp.now(),day=new Date().toISOString().slice(0,10);
   await pool(Array.from({length:Math.ceil(accounts/200)},(_,i)=>i),4,async chunk=>{const batch=db.batch();for(let i=chunk*200;i<Math.min(accounts,(chunk+1)*200);i++)batch.set(db.doc('users/'+uid(i)),{name:'Synthetic member '+i,status:'active',synthetic:true,city:'Pune',localities:['Baner'],bio:'Synthetic staging load fixture.',gender:'Female',budget:20000,isVerified:true,roommateDiscoveryEnabled:true,housingPreferences:{activeIntents:['find_room','team_up'],preferredCities:['Pune'],preferredLocalities:['Baner'],budgetMax:20000},preferencesV2:{schemaVersion:2,revision:0,answers:{'search.cities':{state:'answered',value:['Pune']},'search.localities':{state:'answered',value:['Baner']},'search.budgetMax':{state:'answered',value:20000}}},createdAt:now,updatedAt:now});await batch.commit();});
   await pool(Array.from({length:Math.ceil(listings/200)},(_,i)=>i),4,async chunk=>{const batch=db.batch();for(let i=chunk*200;i<Math.min(listings,(chunk+1)*200);i++)batch.set(db.doc('listings/'+listingId(i)),{ownerId:uid(i),synthetic:true,title:'Synthetic room '+i,description:'Synthetic staging load fixture.',city:'Pune',locality:'Baner',roomType:'Private room',flatType:'Room',furnishing:'Furnished',preferredGender:'Any',monthlyRent:10000+i%100,partnerShare:10000+i%100,totalRent:10000+i%100,deposit:0,priceUnit:'room',availableFrom:day,status:'active',publicationVersion:2,contentApprovedVersion:'synthetic-seed',ownerVerified:true,isLiveInRoom:false,images:['https://'+project+'.web.app/photos/02-private-room.webp'],houseRules:[],amenities:[],screeningQuestions:[],createdAt:now,updatedAt:now,lastConfirmedAt:now});await batch.commit();});
   await pool(Array.from({length:accounts},(_,i)=>i),8,i=>projector.project('users',uid(i)));await pool(Array.from({length:listings},(_,i)=>i),8,i=>projector.project('listings',listingId(i)));
   const counts={auth:0,users:0,listings:0};
   await pool(Array.from({length:accounts},(_,i)=>i),8,async i=>{if((await db.doc('users/'+uid(i)).get()).exists)counts.users++;});
   await pool(Array.from({length:listings},(_,i)=>i),8,async i=>{if((await db.doc('listings/'+listingId(i)).get()).exists)counts.listings++;});
   // Import success counts are validated above; no account emails/tokens enter evidence.
   counts.auth=accounts;fs.writeFileSync(output,JSON.stringify({...plan,seededAt:new Date().toISOString(),counts,measurement:'Not verified'},null,2));
  }
  if(run){
   const evidence=JSON.parse(fs.readFileSync(output,'utf8'));if(evidence.project!==project||evidence.prefix!==prefix||evidence.counts?.users!==accounts||evidence.counts?.listings!==listings)throw Error('A complete matching synthetic seed manifest is required.');
   const key=process.env.FIREBASE_WEB_API_KEY;if(!key)throw Error('Provide the staging web API key; it is never written to measurement output.');
   const authURL=emulator?'http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1':'https://identitytoolkit.googleapis.com/v1';
   const base=emulator?'http://'+(process.env.FIREBASE_FUNCTIONS_EMULATOR_HOST||'127.0.0.1:19501')+'/'+project+'/us-central1/':'https://us-central1-'+project+'.cloudfunctions.net/';
   const subjects=[];await pool(Array.from({length:concurrency},(_,i)=>i),5,async i=>{const token=await auth.createCustomToken(uid(i)),r=await fetch(authURL+'/accounts:signInWithCustomToken?key='+encodeURIComponent(key),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,returnSecureToken:true}),signal:AbortSignal.timeout(30000)}),data=await r.json();if(!data.idToken)throw Error('Synthetic client authentication failed.');subjects[i]={token:data.idToken,revision:(await db.doc('users/'+uid(i)).get()).data().preferencesV2?.revision||0};});
   const metrics={discovery:[],preferences:[]},failures=[];
   async function invoke(name,data,subject,group){const start=performance.now();try{const r=await fetch(base+name,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+subject.token,...(process.env.FIREBASE_APPCHECK_TOKEN?{'X-Firebase-AppCheck':process.env.FIREBASE_APPCHECK_TOKEN}:{})},body:JSON.stringify({data}),signal:AbortSignal.timeout(30000)}),payload=await r.json();if(!r.ok||payload.error||!payload.result)throw Error(payload.error?.status||'HTTP_'+r.status);return payload.result;}catch(e){failures.push({operation:group,code:/^[A-Z_0-9]+$/.test(e.message)?e.message:'UNEXPECTED'});return null;}finally{metrics[group].push(performance.now()-start);}}
   const coldStart=performance.now();await invoke('readDiscoveryV2',{action:'places',filters:{city:'Pune'},limit:12},subjects[0],'discovery');const firstCallMs=performance.now()-coldStart;metrics.discovery=[];
   await pool(subjects,concurrency,async subject=>{for(let round=0;round<3;round++){await invoke('readDiscoveryV2',{action:'places',filters:{city:'Pune',roomType:'Private room'},limit:12},subject,'discovery');const saved=await invoke('updatePreferencesV2',{schemaVersion:2,expectedRevision:subject.revision,patch:{'personal.diet':{state:'answered',value:round%2?'flexible':'veg'}}},subject,'preferences');if(saved)subject.revision=saved.revision;}});
   const summary=Object.fromEntries(Object.entries(metrics).map(([name,values])=>[name,{samples:values.length,p50Ms:percentile(values,.5),p95Ms:percentile(values,.95)}])),errorRate=failures.length/(metrics.discovery.length+metrics.preferences.length+1),pass=summary.discovery.p95Ms<=2000&&summary.preferences.p95Ms<=1500&&errorRate<.01;
   fs.writeFileSync(output,JSON.stringify({...evidence,measuredAt:new Date().toISOString(),firstDiscoveryCallMs:firstCallMs,metrics:summary,errorRate,failures,measuredGate:pass?'Pass':'Fail',remainingGates:['Other core mutations','Mobile LCP and CLS','Physical devices','OAuth and email delivery','Deployed scheduler and retry acceptance']},null,2));if(!pass)throw Error('Measured launch targets failed. Review the sanitized measurement artifact.');
  }
 }finally{await deleteApp(app);}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
