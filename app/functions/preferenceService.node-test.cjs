const {test}=require('node:test'),assert=require('node:assert/strict');
const {createPreferenceService}=require('./preferenceService');
const {createAbuseService}=require('./abuseService');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function harness(initial={}){
 const store=new Map(Object.entries(initial)),db={doc:path=>({path})};
 db.runTransaction=async fn=>{const writes=[];const result=await fn({get:async ref=>({exists:store.has(ref.path),data:()=>store.get(ref.path)}),update:(ref,data)=>writes.push([ref.path,{...store.get(ref.path),...data}]),set:(ref,data)=>writes.push([ref.path,data])});for(const [key,value]of writes)store.set(key,value);return result;};
 return {store,db,getDb:()=>db,HttpsError,fieldValue:{serverTimestamp:()=>123},now:()=>1700000000000};
}
test('optional preference updates need no contact essentials, preserve legacy originals and reject stale editors',async()=>{
 const h=harness({'users/a':{status:'active',city:'',name:'',quizAnswers:{smoking:'legacy'},personalLifestyle:{version:1,answers:{pets:'yes'}},housingPreferences:{activeIntents:[]}}});const service=createPreferenceService(h);
 const request={auth:{uid:'a'},data:{schemaVersion:2,expectedRevision:0,patch:{'personal.diet':{state:'answered',value:'veg'}}}};
 assert.equal((await service.update(request)).revision,1);const p=h.store.get('users/a');assert.equal(p.city,'');assert.equal(p.personalLifestyle.answers.diet,'veg');assert.equal(p.legacyPreferenceSnapshot.personalLifestyle.answers.pets,'yes');assert.deepEqual(p.quizAnswers,{smoking:'legacy'});assert.equal(p.roommateDiscoveryEnabled,undefined);
 await assert.rejects(service.update(request),{code:'failed-precondition'});assert.equal(h.store.get('users/a').preferencesV2.revision,1);
});
test('invalid enum and budget range roll back the complete preference command',async()=>{
 const h=harness({'users/a':{status:'active'}}),service=createPreferenceService(h);
 for(const patch of [{'personal.smoking':{state:'answered',value:'invalid'}},{'search.budgetMin':{state:'answered',value:20000},'search.budgetMax':{state:'answered',value:10000}}])await assert.rejects(service.update({auth:{uid:'a'},data:{schemaVersion:2,expectedRevision:0,patch}}),{code:'invalid-argument'});
 assert.equal(h.store.get('users/a').preferencesV2,undefined);
});
test('restricted accounts and unapproved profile fields cannot use the command',async()=>{
 const h=harness({'users/a':{status:'restricted'},'users/b':{status:'active'}}),service=createPreferenceService(h);
 await assert.rejects(service.update({data:{}}),{code:'unauthenticated'});
 await assert.rejects(service.update({auth:{uid:'a'},data:{schemaVersion:2,expectedRevision:0}}),{code:'permission-denied'});
 await assert.rejects(service.update({auth:{uid:'b'},data:{schemaVersion:2,expectedRevision:0,profilePatch:{isVerified:true}}}),{code:'invalid-argument'});
});
test('minute budgets throttle abuse independently of monthly requests and do not persist raw IP',async()=>{
 const h=harness(),service=createAbuseService(h),request={rawRequest:{ip:'192.0.2.44'}};
 await service.consume(request,'discovery',2);await service.consume(request,'discovery',2);await assert.rejects(service.consume(request,'discovery',2),{code:'resource-exhausted'});
 assert.equal(JSON.stringify([...h.store]).includes('192.0.2.44'),false);
});
test('support intake is authenticated, allowlisted and retry-idempotent',async()=>{
 const h=harness({'users/a':{name:'A',status:'active'}}),service=createAbuseService(h),request={auth:{uid:'a'},data:{requestId:'stable',topic:'account',message:'Help please'}};
 await assert.rejects(service.support({data:request.data}),{code:'unauthenticated'});
 const first=await service.support(request),second=await service.support(request);assert.deepEqual(first,second);assert.equal([...h.store.keys()].filter(k=>k.startsWith('supportTickets/')).length,1);
 await assert.rejects(service.support({...request,data:{...request.data,message:'Different'}}),{code:'already-exists'});
});
