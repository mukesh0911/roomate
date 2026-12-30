const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createDiscoveryGateway,projectPlace}=require('./discoveryGateway');
class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
test('statistics report actual aggregate counts including zero',async()=>{
 const gateway=createDiscoveryGateway({getDb:()=>({collection:name=>({where:()=>({count:()=>({get:async()=>({data:()=>({count:name==='users'?0:7})})})})})}),HttpsError});
 assert.deepEqual(await gateway.read({data:{action:'stats'}}),{usersCount:0,listingsCount:7});
});
test('statistics query failures never fabricate community counts',async()=>{
 const gateway=createDiscoveryGateway({getDb:()=>({collection:()=>({where:()=>({count:()=>({get:async()=>{throw Error('aggregate unavailable');}})})})}),HttpsError});
 await assert.rejects(gateway.read({data:{action:'stats'}}),{code:'unavailable'});
});
function harness(extra={}) {
 const reads={}, batches=[], queries=[];
 const member={city:'Pune',localities:['Baner'],name:'Member',status:'active',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,housingPreferences:{activeIntents:['team_up']}};
 const records={'users/a':{...member},'users/b':{...member,email:'private',quiz:{secret:'private'},unknown:{private:true}},'listings/room':{ownerId:'b',title:'Room',status:'active',monthlyRent:12000,ownerName:'legacy identity',contact:'private',unknown:'private'},...extra};
 const snap=path=>({ref:{parent:{id:path.split('/')[0]}},id:path.split('/').at(-1),exists:!!records[path],data:()=>records[path]});
 const query=(collection,filters=[],after=null,cap=null)=>({where:(key,op,value)=>query(collection,[...filters,[key,op,value]],after,cap),orderBy:()=>query(collection,filters,after,cap),startAfter:(cursor)=>query(collection,filters,cursor.id,cap),limit:(n)=>query(collection,filters,after,n),get:async()=>{let keys=Object.keys(records).filter(path=>path.startsWith(collection+'/')&&filters.every(([key,op,value])=>op==='in'&&Array.isArray(value)?value.includes(records[path][key]):records[path][key]===value));if(after){const idx=keys.indexOf(collection+'/'+after);keys=idx>=0?keys.slice(idx+1):keys;}if(cap!=null)keys=keys.slice(0,cap);const docs=keys.map(snap);return{docs,empty:!docs.length,size:docs.length};}});
 return {records,reads,batches,queries,...createDiscoveryGateway({getDb:()=>({getAll: (...refs)=>{batches.push(refs.map(r=>r.path));return Promise.all(refs.map(r=>r.get()));},doc:path=>({path,get:async()=>{reads[path]=(reads[path]||0)+1;return snap(path);}}),collection:name=>{queries.push(name);return query(name);}}),HttpsError})};
}
test('legacy discovery hides marked demo owners and inventory without deleting records',async()=>{
 for(const flag of ['isDemo','isMock']) {
  const h=harness();h.records['users/b'][flag]=true;
  assert.deepEqual((await h.read({data:{action:'places'}})).records,[]);
  await assert.rejects(h.read({data:{action:'place',id:'room'}}),{code:'not-found'});
  await assert.rejects(h.read({auth:{uid:'a'},data:{action:'person',id:'b'}}),{code:'permission-denied'});
  assert.equal(h.records['listings/room'].title,'Room');
  delete h.records['users/b'][flag];h.records['listings/room'][flag]=true;
  assert.deepEqual((await h.read({data:{action:'places'}})).records,[]);
 }
});
test('V2 deep links reject demo/mock inventory and publishers while preserving live records',async()=>{
 const {createDiscoveryV2}=require('./discoveryV2'),now=Date.now();
 const records={'discoveryConfig/v2':{ready:true},'users/b':{name:'Real member',status:'active'},'listings/room':{ownerId:'b',title:'Live room',status:'active',monthlyRent:12345,lastConfirmedAt:{toMillis:()=>now}}};
 const service=createDiscoveryV2({getDb:()=>({doc:path=>({get:async()=>({exists:!!records[path],data:()=>records[path]})})}),HttpsError,now:()=>now});
 assert.equal((await service.read({data:{action:'place',id:'room'}})).record.title,'Live room');
 for(const flag of ['isDemo','isMock']) {
  records['listings/room'][flag]=true;
  await assert.rejects(service.read({data:{action:'place',id:'room'}}),{code:'not-found'});
  delete records['listings/room'][flag];records['users/b'][flag]=true;
  await assert.rejects(service.read({data:{action:'place',id:'room'}}),{code:'not-found'});
  delete records['users/b'][flag];
 }
 records['listings/mock_room']={...records['listings/room']};
 await assert.rejects(service.read({data:{action:'place',id:'mock_room'}}),{code:'not-found'});
 assert.equal(records['listings/room'].monthlyRent,12345);
});
test('physical projection excludes identity anonymously and all unknown private fields',()=>{
 const projected=projectPlace('room',{ownerId:'b',ownerName:'Secret',email:'secret',address:'exact',monthlyRent:12000,nested:{secret:true}},false);
 assert.equal(projected.monthlyRent,12000);
 for(const key of ['ownerId','ownerName','email','address','nested'])assert.equal(projected[key],undefined);
});
test('anonymous people and restricted members are denied while active incomplete members can browse read-only',async()=>{
 const h=harness({'users/c':{status:'active',onboardingComplete:false},'users/s':{status:'suspended',onboardingComplete:false}});
 await assert.rejects(h.read({data:{action:'people'}}),{code:'unauthenticated'});
 await assert.rejects(h.read({auth:{uid:'s'},data:{action:'people'}}),{code:'permission-denied'});
 const readOnly=await h.read({auth:{uid:'c'},data:{action:'people'}});
 assert.deepEqual(readOnly.records.map(r=>r.uid),['a','b']);
 assert.equal((await h.interaction({auth:{uid:'c'},data:{targetUid:'b',listingId:'room'}})).accepted,false);
});
test('public person response exposes neither raw quiz nor future private fields',async()=>{
 const h=harness();const {record}=await h.read({auth:{uid:'a'},data:{action:'person',id:'b'}});
 assert.equal(record.uid,'b');assert.equal(record.name,'Member');
 for(const key of ['email','quiz','unknown','blockedUserIds'])assert.equal(record[key],undefined);
 assert.equal(record.serverResolvedIntent.rawSources,undefined);
});
test('either-direction block removes discovery and prevents new identity lookup',async()=>{
 const h=harness();h.records['users/b'].blockedUserIds=['a'];
 assert.deepEqual((await h.read({auth:{uid:'a'},data:{action:'people'}})).records,[]);
 await assert.rejects(h.read({auth:{uid:'a'},data:{action:'person',id:'b'}}),{code:'permission-denied'});
});
test('opt-out and restricted accounts disappear; owner restriction hides physical inventory',async()=>{
 const h=harness();h.records['users/b'].roommateDiscoveryEnabled=false;
 assert.deepEqual((await h.read({auth:{uid:'a'},data:{action:'people'}})).records,[]);
 h.records['users/b'].status='deleting';
 await assert.rejects(h.read({data:{action:'place',id:'room'}}),{code:'not-found'});
 await assert.rejects(h.read({auth:{uid:'b'},data:{action:'people'}}),{code:'permission-denied'});
});
test('listing context exposes safe identity only to a complete active viewer',async()=>{
 const h=harness();h.records['users/b'].roommateDiscoveryEnabled=false;
 const {record}=await h.read({auth:{uid:'a'},data:{action:'place',id:'room'}});
 assert.equal(record.ownerId,'b');assert.equal(record.ownerName,'Member');assert.equal(record.contact,undefined);
 const context=await h.interaction({auth:{uid:'a'},data:{targetUid:'b',listingId:'room'}});
 assert.equal(context.accepted,false);assert.deepEqual(context.identity,{uid:'b',name:'Member',avatar:'',isVerified:false});
 const anon=await h.read({data:{action:'place',id:'room'}});assert.equal(anon.record.ownerId,undefined);
});


test('a page shares repeated owner/viewer reads only within that request and preserves order',async()=>{
 const h=harness({'listings/second':{ownerId:'b',title:'Second',status:'active',monthlyRent:15000}});
 const page=await h.read({auth:{uid:'a'},data:{action:'places'}});
 assert.deepEqual(page.records.map(row=>row.id),['room','second']);
 assert.deepEqual(h.batches,[['users/b','users/a']]);
 assert.equal(h.reads['users/a'],1);assert.equal(h.reads['users/b'],1);
 h.records['users/b'].status='suspended';
 assert.deepEqual((await h.read({auth:{uid:'a'},data:{action:'places'}})).records,[]);
 assert.equal(h.reads['users/b'],2,'permissions must be read fresh on the next request');
});


test('inline raster images remain complete across discovery and peer projections',async()=>{
 const avatar='data:image/avif;base64,'+Buffer.alloc(6000,1).toString('base64');
 const h=harness({'users/b':{name:'Member',city:'Pune',localities:['Baner'],status:'active',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,housingPreferences:{activeIntents:['team_up']},avatar}});
 assert.equal((await h.read({auth:{uid:'a'},data:{action:'person',id:'b'}})).record.avatar,avatar);
 assert.equal((await h.read({auth:{uid:'a'},data:{action:'place',id:'room'}})).record.ownerAvatar,avatar);
 assert.equal((await h.interaction({auth:{uid:'a'},data:{targetUid:'b',listingId:'room'}})).identity.avatar,avatar);
 assert.deepEqual(projectPlace('room',{images:[avatar,avatar.slice(0,4096),'data:image/svg+xml;base64,PHN2Zz4=']},false).images,[avatar]);
});

test('historical room members resolve opted-out peers without gaining send permission',async()=>{
 const h=harness({'chatRooms/legacy':{participants:['a','b']}});h.records['users/b'].roommateDiscoveryEnabled=false;
 await assert.rejects(h.interaction({auth:{uid:'a'},data:{targetUid:'b'}}),{code:'permission-denied'});
 const context=await h.interaction({auth:{uid:'a'},data:{targetUid:'b',roomId:'legacy'}});
 assert.equal(context.identity.uid,'b');assert.equal(context.accepted,false);
});

test('room membership skips redundant application queries and batches grant lookup',async()=>{
 const h=harness({'chatRooms/room':{participants:['a','b']}});
 await h.interaction({auth:{uid:'a'},data:{targetUid:'b',roomId:'room'}});
 assert.deepEqual(h.queries,['connections','connections']);
 assert.deepEqual(h.batches,[['acceptedPairs/a_b','acceptedPairs/b_a','listingPairs/a_b','listingPairs/b_a']]);
});
test('foreign, mismatched and fabricated rooms never disclose private peer identity',async()=>{
 const h=harness({'chatRooms/foreign':{participants:['b','c']},'chatRooms/mismatch':{participants:['a','c']},'chatRooms/group':{participants:['a','b','c']}});h.records['users/b'].roommateDiscoveryEnabled=false;
 for(const roomId of ['foreign','mismatch','group','absent'])await assert.rejects(h.interaction({auth:{uid:'a'},data:{targetUid:'b',roomId}}),{code:'permission-denied'});
});

test('people discovery includes active accounts that omit status and excludes suspended accounts across cursor pages',async()=>{
 const h=harness({
  'users/a':{name:'Viewer',status:'active',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala']},
  'users/b':{name:'Neha',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala'],housingPreferences:{activeIntents:['team_up']}},
  'users/c':{name:'Rohan',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala'],housingPreferences:{activeIntents:['team_up']}},
  'users/d':{name:'Blocked',status:'suspended',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala'],housingPreferences:{activeIntents:['team_up']}},
 });
 const page1=await h.read({auth:{uid:'a'},data:{action:'people',city:'Bengaluru',localities:['Koramangala'],limit:2}});
 assert.deepEqual(page1.records.map(r=>r.uid),['b']);
 assert.equal(page1.cursor,'b');
 const page2=await h.read({auth:{uid:'a'},data:{action:'people',city:'Bengaluru',localities:['Koramangala'],cursor:page1.cursor,limit:5}});
 assert.deepEqual(page2.records.map(r=>r.uid),['c']);

 // Boundary regression: if an inactive/suspended discoverable account sits at the exact page boundary,
 // page 2 must advance cleanly past that cursor instead of throwing failed-precondition.
 const hBoundary=harness({
  'users/a':{name:'Viewer',status:'active',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala']},
  'users/b':{name:'First Active',status:'active',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala'],housingPreferences:{activeIntents:['team_up']}},
  'users/c':{name:'Suspended Boundary',status:'suspended',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala'],housingPreferences:{activeIntents:['team_up']}},
  'users/d':{name:'Active After Suspended',status:'active',onboardingComplete:true,roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,city:'Bengaluru',localities:['Koramangala'],housingPreferences:{activeIntents:['team_up']}},
 });
 const bPage1=await hBoundary.read({auth:{uid:'a'},data:{action:'people',city:'Bengaluru',limit:3}});
 assert.deepEqual(bPage1.records.map(r=>r.uid),['b']);
 assert.equal(bPage1.cursor,'c');
 const bPage2=await hBoundary.read({auth:{uid:'a'},data:{action:'people',city:'Bengaluru',cursor:bPage1.cursor,limit:2}});
 assert.deepEqual(bPage2.records.map(r=>r.uid),['d']);
});

test('application-backed listingPairs unlock interaction when selected and respect revocation',async()=>{
 const h=harness({
  'applications/app1':{listingId:'room',applicantId:'a',ownerId:'b',status:'selected',updatedAt:{toMillis:()=>5000}},
  'listingPairs/a_b':{user1:'a',user2:'b',listingId:'room',applicationId:'app1'},
 });
 const ok=await h.interaction({auth:{uid:'a'},data:{targetUid:'b',listingId:'room'}});
 assert.equal(ok.accepted,true);
 h.records['applications/app1'].status='shortlisted';
 const locked=await h.interaction({auth:{uid:'a'},data:{targetUid:'b',listingId:'room'}});
 assert.equal(locked.accepted,false);
 h.records['applications/app1'].status='selected';
 h.records['users/b'].communicationRevokedAt={a:{toMillis:()=>9000}};
 const revoked=await h.interaction({auth:{uid:'a'},data:{targetUid:'b',listingId:'room'}});
 assert.equal(revoked.accepted,false);
});

test('legacy callable cannot expose a V2 listing or resident identity while publisher review is invalid', async () => {
  for (const verified of [false, undefined]) {
    const h = harness(); h.records['users/b'].isVerified = verified; h.records['users/b'].housingPreferences = { activeIntents: ['have_room'], associatedListingId: 'room' };
    Object.assign(h.records['listings/room'], { publicationVersion: 2, contentApprovedVersion: 'approved', ownerVerified: true, isLiveInRoom: true, lastConfirmedAt: { seconds: Math.floor(Date.now()/1000) } });
    await assert.rejects(h.read({ data: { action: 'place', id: 'room' } }), { code: 'not-found' });
    await assert.rejects(h.interaction({ auth: { uid: 'a' }, data: { targetUid: 'b', listingId: 'room' } }), { code: 'permission-denied' });
    h.records['users/b'].isVerified = true; delete h.records['listings/room'].contentApprovedVersion;
    await assert.rejects(h.read({ data: { action: 'place', id: 'room' } }), { code: 'not-found' });
  }
  const legacy = harness(); assert.equal((await legacy.read({ data: { action: 'place', id: 'room' } })).record.id, 'room');
});

test('verified live-in hosts with active spare-room listings remain hidden without confirmed consent while the listing stays visible', async () => {
  const h = harness({
    'users/a': { name: 'Seeker Viewer', status: 'active', onboardingComplete: true, city: 'Chennai', localities: ['Anna Nagar'], housingPreferences: { activeIntents: ['find_room'] } },
    'users/b': { name: 'Live Host', status: 'active', isVerified: true, city: 'Chennai', localities: ['Anna Nagar'], roommateDiscoveryEnabled: false, housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'room' } },
    'users/landlord1': { name: 'Nonresident Landlord', role: 'owner', ownerType: 'landlord', status: 'active', isVerified: true, city: 'Chennai', localities: ['Adyar'], housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'landlordRoom' } },
    'listings/room': {
      ownerId: 'b', title: 'Spare Room', city: 'Chennai', locality: 'Anna Nagar', status: 'active', monthlyRent: 10000,
      isLiveInRoom: true, publicationVersion: 2, ownerVerified: true, contentApprovedVersion: 'v1', lastConfirmedAt: { toMillis: () => Date.now() }
    },
    'listings/landlordRoom': {
      ownerId: 'landlord1', title: 'Full Flat', city: 'Chennai', locality: 'Adyar', status: 'active', monthlyRent: 25000,
      isLiveInRoom: false, publicationVersion: 2, ownerVerified: true, contentApprovedVersion: 'v1', lastConfirmedAt: { toMillis: () => Date.now() }
    },
  });
  const res = await h.read({ auth: { uid: 'a' }, data: { action: 'people', city: 'Chennai', limit: 12 } });
  assert.deepEqual(res.records, []);
  assert.equal((await h.read({data:{action:'place',id:'room'}})).record.id,'room');
});

test('a legacy true flag cannot publish a profile without evidence', async () => {
  const h = harness({'users/b':{status:'active',name:'Former resident',city:'Pune',localities:['Baner'],roommateDiscoveryEnabled:true,housingPreferences:{activeIntents:['team_up']}}});
  const result = await h.read({auth:{uid:'a'},data:{action:'people'}});
  assert.deepEqual(result.records,[]);
});

test('eligiblePerson recognizes housingPreferences preferredCities and preferredLocalities when top-level fields omit them', async () => {
  const h = harness({
    'users/a': { name: 'Seeker Viewer', status: 'active', onboardingComplete: true, city: 'Chennai', localities: ['Velachery'], housingPreferences: { activeIntents: ['team_up'] } },
    'users/b': { name: 'Pref Only Seeker', status: 'active', onboardingComplete: true, roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true, housingPreferences: { activeIntents: ['team_up'], preferredCities: ['Chennai'], preferredLocalities: ['Velachery'] } },
  });
  const res = await h.read({ auth: { uid: 'a' }, data: { action: 'people', limit: 12 } });
  assert.deepEqual(res.records.map(r => r.uid), ['b']);
});

test('V2 obeys room and PG freshness boundaries and reuses owner reads within a page', async () => {
  const { createDiscoveryV2, normalizePlace, normalizePerson } = require('./discoveryV2');
  const now = Date.UTC(2026, 11, 21);
  const records = { 'discoveryConfig/v2': { ready: true }, 'users/owner': { status: 'active' } };
  const docs = [];
  for (const [id, age, roomType] of [['a', 10, 'Room'], ['b', 14, 'Room'], ['c', 20, 'PG'], ['d', 25, 'PG'], ['e', 30, 'PG']]) {
    const place = { ownerId: 'owner', status: 'active', roomType, title: id, lastConfirmedAt: { toMillis: () => now - age * 86400000 } };
    records['listings/' + id] = place;
    docs.push({ id, data: () => normalizePlace(place) });
  }
  let ownerReads = 0;
  const query = { where() { return this; }, orderBy() { return this; }, limit() { return this; }, get: async () => ({ docs, size: docs.length }) };
  const db = { collection: () => query, doc: path => ({ get: async () => {
    if (path === 'users/owner') ownerReads++;
    return { exists: !!records[path], data: () => records[path] };
  } }) };
  const service = createDiscoveryV2({ getDb: () => db, HttpsError, now: () => now });
  const page = await service.read({ data: { action: 'places' } });
  assert.deepEqual(page.records.map(r => [r.title, r.availability]), [['a', 'needs_confirmation'], ['c', 'available'], ['d', 'needs_confirmation']]);
  assert.equal(ownerReads, 1);
  assert.equal(page.hasMore, false);
  await assert.rejects(service.read({ data: { action: 'place', id: 'b' } }), { code: 'not-found' });
  assert.deepEqual(normalizePerson({ localities: 'Baner' }).localityIds, []);
  const preferred = normalizePerson({ housingPreferences: { preferredCities: [' Bangalore '], preferredLocalities: [null, ' HSR Layout '] } });
  assert.equal(preferred.cityId, 'bengaluru');
  assert.deepEqual(preferred.localityIds, ['hsr-layout']);
  docs.splice(1);
  assert.equal((await service.read({ data: { limit: 1 } })).hasMore, false);
});

test('people city filter matches preferredCities and live-in listing city even when top-level city differs or is empty', async () => {
  const now = Date.now();
  const h = harness({
    'users/a': { name: 'Seeker Viewer', status: 'active', onboardingComplete: true, city: 'Chennai', localities: ['Adyar'], housingPreferences: { activeIntents: ['find_room'] } },
    'users/host': {
      name: 'Moonfall Host', status: 'active', isVerified: true, onboardingComplete: true,
      city: '', localities: ['Anna Nagar'], bio: 'Quiet engineer.',
      roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1,
      housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'moonfall' },
    },
    'users/pref_only': {
      name: 'Pref Only', status: 'active', onboardingComplete: true,
      city: 'Bengaluru', localities: ['Velachery'], bio: 'Relocating to Chennai.',
      roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1,
      housingPreferences: { activeIntents: ['team_up'], preferredCities: ['Chennai'], preferredLocalities: ['Velachery'] },
    },
    'listings/moonfall': {
      ownerId: 'host', title: 'Moonfall', city: 'Chennai', locality: 'Anna Nagar', status: 'active', monthlyRent: 10000,
      isLiveInRoom: true, publicationVersion: 2, ownerVerified: true, contentApprovedVersion: 'v1', lastConfirmedAt: { toMillis: () => now },
    },
  });
  const res = await h.read({ auth: { uid: 'a' }, data: { action: 'people', city: 'Chennai', limit: 12 } });
  assert.deepEqual(res.records.map(r => r.uid).sort(), ['host', 'pref_only']);
  const hostRecord = res.records.find(r => r.uid === 'host');
  assert.equal(hostRecord.listingRent, 10000);
  assert.equal(hostRecord.listingCity, 'Chennai');
  assert.equal(hostRecord.listingLocality, 'Anna Nagar');
});

test('V2 people filter keeps live-in hosts matching rent range and tolerates sequential write sourceRevision drift', async () => {
  const { createDiscoveryV2, normalizePerson } = require('./discoveryV2');
  const now = Date.now();
  const hostProfile = {
    name: 'Live Host', status: 'active', isVerified: true,
    city: 'Chennai', localities: ['Anna Nagar'], bio: 'Working pro.',
    roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1,
    housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'moonfall' },
    updatedAt: { toMillis: () => now + 5000 }, // drifted ahead of index snapshot
  };
  const staleIndex = normalizePerson({ ...hostProfile, updatedAt: { toMillis: () => now } });
  const records = {
    'discoveryConfig/v2': { ready: true },
    'users/viewer': { status: 'active', city: 'Chennai', localities: ['Anna Nagar'] },
    'users/host': hostProfile,
  };
  const listing = {
    ownerId: 'host', title: 'Moonfall', city: 'Chennai', locality: 'Anna Nagar', status: 'active',
    monthlyRent: 10000, partnerShare: 10000, isLiveInRoom: true,
    publicationVersion: 2, ownerVerified: true, contentApprovedVersion: 'v1', lastConfirmedAt: { toMillis: () => now },
  };
  records["listings/moonfall"] = listing;
  const db = {
    doc: path => ({ get: async () => ({ id: path.split("/").at(-1), exists: !!records[path], data: () => records[path] }) }),
    collection: name => {
      if (name === 'listings') {
        return { where() { return this; }, limit() { return this; }, get: async () => ({ docs: [{ id: 'moonfall', data: () => listing }], size: 1 }) };
      }
      return { where() { return this; }, orderBy() { return this; }, limit() { return this; }, get: async () => ({ docs: [{ id: 'host', data: () => staleIndex }], size: 1 }) };
    },
  };
  const service = createDiscoveryV2({ getDb: () => db, HttpsError, now: () => now });
  const res = await service.read({ auth: { uid: 'viewer' }, data: { action: 'people', filters: { city: 'Chennai', min: 8000, max: 15000 }, limit: 12 } });
  assert.deepEqual(res.records.map(r => r.uid), ['host']);
  assert.equal(res.records[0].residentListingRent, 10000);
});

test('host card and compatibility use the same explicitly selected active home', async () => {
  const listing = { ownerId: 'host', city: 'Chennai', status: 'active', isLiveInRoom: true, publicationVersion: 2,
    ownerVerified: true, contentApprovedVersion: 'v1', lastConfirmedAt: { toMillis: () => Date.now() } };
  const h = harness({
    'users/a': { name: 'Viewer', status: 'active', onboardingComplete: true, city: 'Chennai', localities: ['Adyar'], housingPreferences: { activeIntents: ['find_room'] } },
    'users/host': { name: 'Host', status: 'active', isVerified: true, onboardingComplete: true, city: 'Chennai', localities: ['Adyar'], bio: 'Quiet engineer.',
      roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1, housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'second' } },
    'listings/first': { ...listing, title: 'First', locality: 'Adyar', monthlyRent: 12345 },
    'listings/second': { ...listing, title: 'Second', locality: 'Velachery', monthlyRent: 15000, availableFrom: 'Now' },
  });
  const res = await h.read({ auth: { uid: 'a' }, data: { action: 'people', city: 'Chennai', limit: 12 } });
  const host = res.records.find(r => r.uid === 'host');
  assert.equal(host.listingId, 'second');
  assert.equal(host.compatibilityListingId, 'second');
  assert.equal(host.listingRent, 15000);
  assert.equal(host.moveInDate, 'Now');
  assert.deepEqual(host.localities, ['Velachery']);
});

test('selected home uses a single owned document and never substitutes an unrelated property', async () => {
  const { residentListings } = require('./listingEligibility');
  const reads = [];
  const db = { doc(path) {
    reads.push(path);
    return { get: async () => ({ exists: true, id: 'selected', data: () => ({ownerId:'host', isLiveInRoom:true}) }) };
  } };
  const profile = { housingPreferences: { associatedListingId:'selected' } };
  assert.equal((await residentListings(db, 'host', profile))[0].id, 'selected');
  assert.deepEqual(reads, ['listings/selected']);
  assert.deepEqual(await residentListings(db, 'another', profile), []);
  assert.deepEqual(await residentListings(db, 'host', {associatedListingId:'invalid/id'}), []);
  assert.equal(reads.length, 2);
});

test('either block direction hides listings in the feed, by ID and from Saved',async()=>{
  for (const [uid,blocked] of [['a','b'],['b','a']]) {
    const h=harness();
    h.records['users/'+uid].blockedUserIds=[blocked];
    const read=data=>h.read({auth:{uid:'a'},data});
    assert.deepEqual((await read({action:'places'})).records,[]);
    await assert.rejects(read({action:'place',id:'room'}),{code:'not-found'});
    assert.equal((await read({action:'place',id:'room',allowUnavailable:true})).unavailable,true);
  }
});

test('canonical team up discovery needs no extra inventory queries for seekers',async()=>{
  const h=harness();
  const result=await h.read({auth:{uid:'a'},data:{action:'people'}});
  assert.equal(result.records.length,1);
  assert.deepEqual(h.queries,['users']);
});

test('a personal or unrelated connection never grants access to listing-specific fit',async()=>{
  const h=harness();
  const fit=()=>h.read({auth:{uid:'b'},data:{action:'listingCompatibility',listingId:'room',applicantId:'a'}});
  const people=async()=> (await h.read({auth:{uid:'b'},data:{action:'listingApplicantsCompatibility',listingId:'room'}})).applicants;
  const conn={fromUserId:'a',toUserId:'b',status:'accepted'};
  h.records['connections/inquiry']=conn;
  await assert.rejects(fit(),{code:'permission-denied'});
  conn.listingId='other';
  await assert.rejects(fit(),{code:'permission-denied'});
  conn.listingId='room';
  assert.equal((await fit()).applicantId,'a');
  conn.status='expired';
  await assert.rejects(fit(),{code:'permission-denied'});
  assert.deepEqual(await people(),{});
  conn.status='accepted';
  h.records['users/a'].status='deleting';
  await assert.rejects(fit(),{code:'permission-denied'});
  assert.deepEqual(await people(),{});
});

test('Connect uses transactional selection beyond 30 homes and fails closed on ambiguous inventory', async () => {
  const { residentListings } = require('./listingEligibility');
  const docs = Array.from({length:31}, (_, i) => ({
    id: 'home' + (i + 1), exists:true,
    data: () => ({ownerId:'host',isLiveInRoom:true,status:'active'}),
  }));
  const query = {where: () => query, limit: n => ({docs:docs.slice(0,n)})};
  const db = {collection: () => query, doc: path => docs.find(d => path === 'listings/' + d.id)};
  const tx = {get: async ref => ref};
  const profile = {housingPreferences:{activeIntents:['have_room']}};
  assert.deepEqual(await residentListings(db, 'host', profile, tx), []);
  profile.housingPreferences.associatedListingId = 'home31';
  const selected = await residentListings(db, 'host', profile, tx);
  assert.deepEqual(selected.map(home => home.id), ['home31']);
  assert.deepEqual(await residentListings(db, 'other', profile, tx), []);
});
