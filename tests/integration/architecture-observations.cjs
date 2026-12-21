// Isolated acceptance checks for consent, scoped inquiries and usage.
const assert = require('node:assert/strict');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { createConnectionService } = require('../../app/functions/connectionService');
const { createDiscoveryGateway } = require('../../app/functions/discoveryGateway');
const { roomFit, teamUpFit } = require('../../app/functions/sharedCompatibilityV3');
const functionsRequire = require('node:module').createRequire(require.resolve('../../app/functions/package.json'));
const { HttpsError } = functionsRequire('firebase-functions/v2/https');
const fs = require('node:fs');
const projectId = 'demo-nestmate-audit';
async function run() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18180' ||
      process.env.GCLOUD_PROJECT !== projectId) throw Error('Requires isolated audit emulator');
  const app = initializeApp({projectId});
  try {
    const db = getFirestore(app);
    if (!(await db.collection('users').limit(1).get()).empty) throw Error('Expected fresh emulator');
    const service = createConnectionService({getDb: () => db, fieldValue: FieldValue, HttpsError});
    const member = {city:'Pune', localities:['Baner'], status:'active', isVerified:true};
    const listing = {ownerId:'host', ownerVerified:true, status:'active', city:'Pune',
      preferredGender:'any', rentAmount:10000, roomType:'Private room', isLiveInRoom:false};
    for (const name of ['seeker','host']) await db.doc('users/'+name).create({...member,name});
    for (const id of ['A','B']) await db.doc('listings/'+id).create({...listing,createdAt:FieldValue.serverTimestamp()});
    const auth = {uid:'seeker'};
    await db.doc('users/seeker').update({onboardingComplete:true,housingPreferences:{activeIntents:['find_room']}});
    await db.doc('users/host').update({roommateDiscoveryEnabled:false,housingPreferences:{activeIntents:['have_room'],associatedListingId:'A'}});
    await db.doc('listings/A').update({title:'Spare room',locality:'Baner',isLiveInRoom:true,publicationVersion:2,contentApprovedVersion:'v1'});
    const gateway = createDiscoveryGateway({getDb:()=>db,HttpsError});
    const visible = async () => {
      const page = await gateway.read({auth,data:{action:'people',limit:10}});
      const detail = await gateway.read({auth,data:{action:'person',id:'host'}}).catch(e=>{
        if (['not-found','permission-denied'].includes(e.code)) return {};
        throw e;
      });
      return {people:page.records.filter(p=>p.uid==='host').length,detail:detail.record?.uid==='host'};
    };
    const optedOut = await visible();
    await db.doc('users/host').update({roommateDiscoveryEnabled:true});
    const legacy = await visible();
    assert.deepEqual(legacy,{people:0,detail:false});
    assert.deepEqual(optedOut,legacy);
    await db.doc('users/host').update({roommateDiscoveryConsentVersion:1});
    const optedIn = await visible();
    assert.deepEqual(optedIn,{people:1,detail:true});
    const matrix = ['intents,listing,visibility,inPeople,detailReturned'];
    for (const state of ['resident','nonresident','paused']) {
      await db.doc('listings/A').update({isLiveInRoom:state!=='nonresident',status:state==='paused'?'paused':'active'});
      for (let mask=0;mask<8;mask++) {
        const activeIntents = ['find_room','have_room','team_up'].filter((_,i)=>mask & (1<<i));
        for (const flag of [true,false,'missing']) {
          await db.doc('users/host').update({
            roommateDiscoveryEnabled:flag==='missing'?FieldValue.delete():flag,
            housingPreferences:{activeIntents,associatedListingId:'A'}
          });
          const {people,detail} = await visible();
          assert.equal(people, Number(detail));
          if(flag !== true)assert.equal(people,0);
          if(flag === true && activeIntents.includes('team_up')) assert.equal(people,1);
          matrix.push([activeIntents.join('+')||'none',state,flag,people,detail].join(','));
        }
      }
    }
    fs.writeFileSync('docs/verification/visibility.csv',matrix.join('\n')+'\n');
    await db.doc('listings/A').update({status:'active'});
    await db.doc('users/host').update({roommateDiscoveryEnabled:true,housingPreferences:{activeIntents:['have_room'],associatedListingId:'A'}});
    const send = listingId => service.sendConnectionRequest({auth,data:{toUserId:'host',listingId,note:'Interested in '+listingId}});
    const a = await send('A');
    const duplicate = await send('A');
    const b = await send('B');
    await service.decideConnectionRequest({auth:{uid:'host'},data:{connectionId:a.connectionId,status:'accepted'}});
    const again = await send('B');
    const requests = (await db.collection('connections').get()).docs.map(s=>s.data().listingId).sort();
    const seeker = {...member,preferredRoomTypes:['Private room']};
    const describe = ({score,coverage,missingFactors}) => ({score,coverage,missingFactors});
    const result = {
      optedOut, legacy, optedIn,
      sameContextReused:duplicate.connectionId===a.connectionId,
      otherListingWhilePending:{status:b.status,sameId:b.connectionId===a.connectionId},
      otherListingAfterAcceptance:{status:again.status,sameId:again.connectionId===a.connectionId},
      requests,used:(await service.getRequestAllowance({auth})).used,
      roomWithoutBudget:describe(roomFit(seeker,listing)),
      teamWithoutLifestyle:describe(teamUpFit({...seeker,budget:11000},{...seeker,budget:12000}))
    };
    assert.equal(result.used,1);
    assert.deepEqual(requests,['A','B']);
    assert.equal(result.sameContextReused,true);
    assert.equal(again.connectionId,b.connectionId);
    assert.equal(again.status,'pending');
    assert.equal(result.roomWithoutBudget.score,null);
    assert.equal(result.teamWithoutLifestyle.score,null);
    const interaction = listingId => gateway.interaction({auth,data:{targetUid:'host',listingId}});
    assert.equal((await interaction('A')).accepted,true);
    assert.equal((await interaction('B')).accepted,false);
    assert.equal((await interaction()).accepted,false);
    await db.doc('listings/A').update({status:'filled'});
    await db.doc('listings/B').update({status:'closed'});
    assert.equal((await send('A')).status,'accepted');
    await assert.rejects(send('B'),{code:'failed-precondition'});
    await assert.rejects(service.decideConnectionRequest({auth:{uid:'host'},data:{connectionId:b.connectionId,status:'accepted'}}),{code:'failed-precondition'});
    fs.writeFileSync('docs/verification/observations.json',JSON.stringify(result,null,2)+'\n');
    console.log(result);
  } finally { await deleteApp(app); }
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
