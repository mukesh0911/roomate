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
      await db.doc('users/conflict').create(member);
      await db.doc('chatRooms/conflict___host').create({participants:['host','other']});
      await assert.rejects(accept((await send('conflict')).connectionId),{code:'failed-precondition'});
      assert.deepEqual((await db.doc('chatRooms/conflict___host').get()).data().participants,['host','other']);
    }
    const report={concurrentSeekers:ids.length,priorChats:100,serviceMs:stats,failures};
    console.log(JSON.stringify(report));
    fs.writeFileSync('docs/verification/market-'+(process.argv.includes('--baseline')?'before':'after')+'.json',JSON.stringify(report,null,2)+'\n');
    assert.deepEqual(failures,[]);
  } finally {await deleteApp(app)}
}
run().catch(e=>{console.error(e);process.exitCode=1});
