const {test}=require('node:test'),assert=require('node:assert/strict');
const {createPreferenceService}=require('./preferenceService');
const {createAbuseService}=require('./abuseService');
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
function harness(initial={}){
 const store=new Map(Object.entries(initial)),db={doc:path=>({
  path,
  async get(){ const value=store.get(path);return {exists:store.has(path),data:()=>value,updateTime:value}; },
  async create(value){if(store.has(path))throw {code:6};store.set(path,value);},
  async update(value,{lastUpdateTime}){if(store.get(path)!==lastUpdateTime)throw {code:9};store.set(path,value);},
 })};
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

test('a profile can link only its own active live-in listing and unlinks when leaving the host role', async () => {
  const h = harness({
    'users/a': { status: 'active' },
    'listings/expired': { ownerId: 'a', status: 'active', isLiveInRoom: true, expiresAt: {seconds: 1700000000} },
    'listings/deleted': { ownerId: 'a', status: 'active', isLiveInRoom: true, isDeleted: true },
    'listings/unverified': { ownerId: 'a', status: 'active', isLiveInRoom: true, publicationVersion: 2, contentApprovedVersion: 1 },
    'listings/mine': { ownerId: 'a', status: 'active', isLiveInRoom: true },
    'listings/other': { ownerId: 'b', status: 'active', isLiveInRoom: true },
    'listings/paused': { ownerId: 'a', status: 'paused', isLiveInRoom: true },
    'listings/rental': { ownerId: 'a', status: 'active', isLiveInRoom: false }
  });
  const service = createPreferenceService(h);
  const save = (data) => service.update({ auth: { uid: 'a' }, data: { schemaVersion: 2, expectedRevision: 0, intents: ['have_room'], ...data } });
  for (const associatedListingId of ['other','paused','rental','missing','expired','deleted','unverified']) {
    await assert.rejects(save({ associatedListingId }), { code: 'failed-precondition' });
  }
  await save({ associatedListingId: 'mine' });
  assert.equal(h.store.get('users/a').housingPreferences.associatedListingId, 'mine');
  await save({ expectedRevision: 1, intents: ['team_up'] });
  assert.equal(h.store.get('users/a').housingPreferences.associatedListingId, undefined);
});

test('a queued edit cannot follow an account switch', async () => {
  const h = harness({'users/b':{status:'active',name:'Member B'}});
  await assert.rejects(createPreferenceService(h).update({
    auth:{uid:'b'},data:{expectedUid:'a',schemaVersion:2,expectedRevision:0,profilePatch:{name:'Member A'}}
  }),{code:'failed-precondition'});
  assert.equal(h.store.get('users/b').name,'Member B');
});

test('concurrent instances respect the last quota slot and reset next minute', async () => {
 const h = harness();
 const request = {auth:{uid:'a'}};
 const consume = () => createAbuseService(h).consume(request, 'discovery', 2);
 const responses = await Promise.allSettled([consume(), consume(), consume(), consume()]);
 assert.equal(responses.filter(r => r.status === 'fulfilled').length, 2);
 assert.deepEqual(responses.filter(r => r.status === 'rejected').map(r => r.reason.code),
  ['resource-exhausted','resource-exhausted']);
 assert.equal([...h.store.values()][0].count, 2);
 h.now = () => 1700000060000;
 await consume();
 assert.equal([...h.store.values()][0].count, 1);
});

test('concurrent requests share a quota write without sharing an allowance', async () => {
 const h = harness(), service = createAbuseService(h);
 const call = uid => service.consume({auth:{uid}}, 'discovery', 3);
 const results = await Promise.allSettled([call('a'),call('a'),call('b'),call('a'),call('a')]);
 assert.deepEqual(results.map(r => r.reason?.code || 'ok'), ['ok','ok','ok','ok','resource-exhausted']);
 assert.deepEqual([...h.store.values()].map(row=>row.count).sort(),[1,3]);
 await assert.rejects(call('a'),{code:'resource-exhausted'});
 await call('b');
});

test('contested discovery reserves exactly one budget across workers, batches and minute changes', async () => {
 const h=harness();
 let time=1700000000000;
 const worker=()=>createAbuseService({...h,now:()=>time});
 const request={auth:{uid:'contested'}};
 const send=svc=>svc.consume(request,'discovery',120);
 // Race two independent instances to force a version conflict on creation.
 await Promise.all([send(worker()),send(worker())]);
 const [parent]=h.store.keys();
 assert.equal(h.store.get(parent).pool.remaining,118);
 const burst=worker();
 const results=await Promise.allSettled(Array.from({length:122},()=>send(burst)));
 assert.equal(results.filter(x=>x.status==='fulfilled').length,118);
 assert.deepEqual(results.slice(118).map(x=>x.reason.code),Array(4).fill('resource-exhausted'));
 assert.equal(h.store.size,9);
 assert.equal(h.store.get(parent).pool,null);
 await assert.rejects(send(worker()),{code:'resource-exhausted'});
 time+=60000;
 await send(worker());
 assert.equal(h.store.get(parent).count,1);
 await Promise.all([send(worker()),send(worker())]);
 assert.equal(h.store.get(parent).pool.remaining,117);
 const next=worker();
 await Promise.all(Array.from({length:117},()=>send(next)));
 await assert.rejects(send(worker()),{code:'resource-exhausted'});
 assert.equal(h.store.size,17);
 for(const value of h.store.values())assert.ok(value.expiresAt instanceof Date);
});

test('non-discovery operations keep one counter even after a write conflict', async () => {
 const h=harness();
 const send=()=>createAbuseService(h).consume({auth:{uid:'a'}},'listing_manage',30);
 await Promise.all([send(),send()]);
 assert.equal(h.store.size,1);
 assert.equal([...h.store.values()][0].count,2);
});
