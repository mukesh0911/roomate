// Route probes are only one deployed gate. They never create a readiness marker.
const fs=require('node:fs');
async function main(){
 const project=process.env.FIREBASE_PROJECT_ID;
 if(project!=='nestmate-staging-20261126')throw Error('Only the isolated staging project may run this probe.');
 const results=[];
 for(const [name,data,expected]of [['readDiscoveryV2',{action:'places',limit:1},'FAILED_PRECONDITION'],['updatePreferencesV2',{schemaVersion:2,expectedRevision:0},'UNAUTHENTICATED'],['reviewPublisherIdentityV2',{},'PERMISSION_DENIED'],['submitSupportTicketV2',{},'UNAUTHENTICATED']]){
  const start=performance.now();
  try{const response=await fetch(`https://us-central1-${project}.cloudfunctions.net/${name}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({data}),signal:AbortSignal.timeout(30000)}),payload=await response.json();
   const pass=payload.error?.status===expected||name==='readDiscoveryV2'&&payload.result&&Array.isArray(payload.result.records);
   results.push({name,status:pass?'Pass':'Fail',httpStatus:response.status,code:payload.error?.status||'OK',elapsedMs:Math.round(performance.now()-start)});
  }catch{results.push({name,status:'Fail',reason:'Callable route unavailable or returned a non-callable response'});}
 }
 fs.mkdirSync('.artifacts',{recursive:true});fs.writeFileSync('.artifacts/staging-smoke.json',JSON.stringify({project,revision:process.env.GITHUB_SHA||null,measuredAt:new Date().toISOString(),results,fullDeployedAcceptance:'Not verified',boundary:'Unauthenticated routing and guards only; OAuth, email, Storage, jobs, user journeys, indexes and load require separate acceptance.'},null,2));
 if(results.some(r=>r.status==='Fail'))throw Error('Deployed callable probes failed. Review the artifact.');
 console.log('Callable route guards passed. Full deployed acceptance remains required.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
