// Local service + Firestore workload. No callable transport or hosted credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore,FieldValue,Timestamp}=require('firebase-admin/firestore');
const {HttpsError}=require('node:module').createRequire(require.resolve('../../app/functions/package.json'))('firebase-functions/v2/https');
const {createConnectionService}=require('../../app/functions/connectionService');
const {createListingService}=require('../../app/functions/listingService');
const {createDiscoveryGateway}=require('../../app/functions/discoveryGateway');
const projectId='demo-nestmate-audit';
async function run(){
  assert.equal(process.env.GCLOUD_PROJECT,projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:18180');
  const app=initializeApp({projectId});
  try {
    const db=getFirestore(app);
    assert.ok((await db.collection('users').limit(1).get()).empty);
    const args={getDb:()=>db,fieldValue:FieldValue,HttpsError};
    const listings=createListingService(args), connections=createConnectionService(args), gateway=createDiscoveryGateway(args);
    const member={status:'active',city:'Pune',localities:['Baner'],name:'Local member',isVerified:true};
    const batch=db.batch();
    const ids=Array.from({length:12},(_,i)=>'seeker'+i);
    for(const uid of [...ids,'host'])batch.create(db.doc('users/'+uid),member);
    for(let i=0;i<100;i++)batch.create(db.doc('chatRooms/old'+i),{participants:['host','old'+i]});
    batch.create(db.doc('admins/staff@example.test'),{role:'moderator'});
    batch.create(db.doc('verifications/host'),{status:'APPROVED'});
    batch.create(db.doc('discoveryConfig/v2'),{ready:true});
    await batch.commit();
    const stats={}, failures=[];
    const timed=async(key,fn)=>{
      const start=performance.now(),value=await fn();
      (stats[key]??=[]).push(Math.round(performance.now()-start));
      return value;
    };
    const fields={title:'Garden room',description:'Balcony',city:'Pune',locality:'Baner',roomType:'Private room',
      preferredGender:'Any',monthlyRent:11000,deposit:0,availableFrom:'2027-02-01',isLiveInRoom:true,
      images:['https://example.test/synthetic.jpg'],priceUnit:'room',furnishing:'Furnished'};
    const manage=(action,other={})=>listings.manage({auth:{uid:'host'},data:{listingId:'garden',action,authority:true,fields,...other}});
    const staff={uid:'staff',token:{email_verified:true,email:'staff@example.test'}};
    const review=version=>listings.review({auth:staff,data:{listingId:'garden',version,approve:true}});
    const place=async()=>{
      try{return (await gateway.read({auth:{uid:ids[0]},data:{action:'place',id:'garden'}})).record}
      catch(e){if(e.code==='not-found')return null;throw e}
    };
    const draft=await timed('create',()=>manage('create'));
    await assert.rejects(manage('submit',{expectedVersion:draft.version}),/occupancy/);
    fields.occupancy='single';
    await assert.rejects(manage('submit',{expectedVersion:draft.version}),/household habits/);
    fields.householdLifestyle={answers:{diet:'veg',smoking:'never',sleep:'early',cleanliness:'high',guests:'rarely'}};
    const submit=await timed('submit',()=>manage('submit',{expectedVersion:draft.version}));
    assert.ok(!await place());
    await review(submit.version);
    assert.equal((await place()).title,fields.title);
    const edits=await Promise.allSettled(['East','West'].map(title=>timed('edit',()=>manage('submit',{fields:{...fields,title},expectedVersion:submit.version}))));
    assert.equal(edits.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(edits.find(x=>x.reason).reason.code,'failed-precondition');
    assert.equal((await place()).title,fields.title);
    await assert.rejects(review(submit.version),{code:'failed-precondition'});
    await review(edits.find(x=>x.value).value.version);
    assert.match((await place()).title,/^(East|West)$/);
    const send=uid=>connections.sendConnectionRequest({auth:{uid},data:{listingId:'garden',toUserId:'host',note:'Interested in room'}});
    const accept=connectionId=>connections.decideConnectionRequest({auth:{uid:'host'},data:{connectionId,status:'accepted'}});
    const reqs=await Promise.all(ids.map(uid=>timed('connect',()=>send(uid))));
    await db.doc('users/'+ids[0]).update({acceptRoomOffers:true,roommateDiscoveryEnabled:true,roommateDiscoveryConsentVersion:1,onboardingComplete:true,housingPreferences:{activeIntents:['find_room']}});
    const incoming=await connections.sendConnectionRequest({auth:{uid:'host'},data:{listingId:'garden',toUserId:ids[0],purpose:'room_offer',note:'Visit our room'}});
    assert.equal(incoming.connectionId,reqs[0].connectionId);
    assert.equal(incoming.incoming,true);
    assert.equal(incoming.status,'pending');
    assert.equal(incoming.purpose,'listing_question');
    const retries=await Promise.all(Array.from({length:4},()=>send(ids[0])));
    assert.ok(retries.every(x=>x.reused&&x.connectionId===reqs[0].connectionId));
    assert.equal((await db.collection('connections').get()).size,12);
    await Promise.all(reqs.map(r=>timed('accept',()=>accept(r.connectionId))));
    await Promise.all(reqs.map(r=>timed('acceptReplay',()=>accept(r.connectionId))));
    assert.equal((await db.collection('chatRooms').get()).size,112);
    assert.equal((await db.collection('notifications').where('type','==','connect').get()).size,24);
    const ref=db.doc('listings/garden');
    await ref.update({lastConfirmedAt:Timestamp.fromMillis(Date.now()-46*86400000)});
    if(await place())failures.push('stale room discoverable');
    await manage('reconfirm');
    for(let i=0;i<2;i++){
      await timed('pause',()=>manage('status',{status:'paused'}));
      assert.ok(!await place());
      try{await timed('resume',()=>manage('status',{status:'active'}))}
      catch(e){failures.push(e.message);break}
      assert.ok(await place());
    }
    if(!process.argv.includes('--baseline')){
      for(const [uid,order] of [['olderA',true],['olderB',false]]){
        await db.doc('users/'+uid).create(member);
        const key='original'+uid;
        await db.doc('chatRooms/'+key).create({participants:order?[uid,'host']:['host',uid]});
        assert.equal((await accept((await send(uid)).connectionId)).roomId,key);
      }
      await db.doc('users/race').create(member);
      const race = await Promise.all([send('race'),send('race')]);
      assert.equal(race[0].connectionId,race[1].connectionId);
      assert.equal(race.filter(r => r.reused).length,1);
      await db.doc('users/conflict').create(member);
      await db.doc('chatRooms/conflict___host').create({participants:['host','other']});
      await assert.rejects(accept((await send('conflict')).connectionId),{code:'failed-precondition'});
      assert.deepEqual((await db.doc('chatRooms/conflict___host').get()).data().participants,['host','other']);
    }
    // Keep mixed traffic running with a fixed concurrency and paced rounds.
    const durationSeconds = Number(process.env.NESTMATE_LOAD_SECONDS || 0);
    if (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 1800) {
      throw new Error('NESTMATE_LOAD_SECONDS must be an integer from 0 to 1800.');
    }
    const loaded = {};
    if (durationSeconds) {
      const started = performance.now();
      const deadline = started + durationSeconds * 1000;
      const measure = async (key, fn) => {
        const start = performance.now();
        const value = await fn();
        (loaded[key] ??= []).push(performance.now() - start);
        return value;
      };
      let sequence = 0;
      const editTicker = async () => {
        let expectedVersion = edits.find(result => result.value).value.version;
        while (performance.now() < deadline) {
          sequence++;
          const attempts = await Promise.allSettled(['North', 'South'].map(side =>
            measure('listingEdit', () => manage('submit', {
              expectedVersion, fields:{...fields,title:side + ' room ' + sequence},
            }))));
          const completed = attempts.filter(result => result.status === 'fulfilled');
          const rejected = attempts.filter(result => result.status === 'rejected');
          assert.equal(completed.length, 1);
          assert.match(rejected[0].reason.message, /changed/i);
          assert.equal(rejected[0].reason.code, 'failed-precondition');
          expectedVersion = completed[0].value.version;
          await measure('listingReview', () => review(expectedVersion));
          await new Promise(resolve => setTimeout(resolve, Math.min(8000, Math.max(0, deadline - performance.now()))));
        }
      };
      const workers = ids.map(async (uid, index) => {
        let iteration = index;
        while (performance.now() < deadline) {
          if (iteration++ % 4 === 0) {
            const result = await measure('connectionReplay', () => send(uid));
            assert.equal(result.connectionId, reqs[index].connectionId);
            assert.equal(result.status, 'accepted');
          } else {
            const result = await measure('listingRead', () => gateway.read({
              auth:{uid}, data:{action:'place',id:'garden'},
            }));
            assert.ok(result.record.title);
          }
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      });
      const outcomes = await Promise.allSettled([...workers, editTicker()]);
      for (const result of outcomes) if (result.status === 'rejected') failures.push(result.reason.message);
      loaded.races = sequence;
      loaded.elapsedMs = Math.round(performance.now() - started);
      assert.equal((await db.collection('notifications').where('type','==','connect').get()).size, process.argv.includes('--baseline') ? 24 : 30);
    }
    const metrics = Object.fromEntries(Object.entries(loaded).map(([key, points]) => {
      if (!Array.isArray(points)) return [key, points];
      const sorted = points.sort((a, b) => a - b);
      const percentile = q => Math.round(sorted[Math.ceil(q * sorted.length) - 1]);
      return [key, { count:sorted.length, p50Ms:percentile(0.5), p95Ms:percentile(0.95),
        p99Ms:percentile(0.99), maxMs:percentile(1) }];
    }));
    const switches = db.doc('discoveryConfig/v2');
    const visibleBefore = await place();
    await switches.update({operations:{listings:false, requests:false, contentReview:false}});
    try {
      for (const operation of [
        () => manage('status',{status:'paused'}),
        () => send(ids[0]),
        () => review(submit.version),
      ]) {
        await assert.rejects(operation(), error =>
          error.code === 'failed-precondition' && /temporarily unavailable/.test(error.message));
      }
      assert.equal((await place()).title, visibleBefore.title);
    } finally {
      await switches.update({operations:FieldValue.delete()});
    }
    assert.equal((await send(ids[0])).connectionId, reqs[0].connectionId);
    assert.ok(await manage('reconfirm'));
    assert.equal((await place()).title, visibleBefore.title);
    const currentRevision = (await db.doc('listingRevisions/garden').get()).data();
    const edited = await timed('uncontendedEdit', () => manage('submit',{
      expectedVersion:currentRevision.version,
      fields:{...fields,title:'Garden room updated'},
    }));
    assert.equal((await place()).title, visibleBefore.title);
    await review(edited.version);
    assert.equal((await place()).title, 'Garden room updated');
    const report={concurrentSeekers:ids.length,priorChats:100,serviceMs:stats,sustained:metrics,operationSwitches:'passed',failures};
    console.log(JSON.stringify(report));
    fs.writeFileSync('docs/verification/market-'+(process.argv.includes('--baseline')?'before':'after')+'.json',JSON.stringify(report,null,2)+'\n');
    assert.deepEqual(failures,[]);
  } finally {await deleteApp(app)}
}
run().catch(e=>{console.error(e);process.exitCode=1});
