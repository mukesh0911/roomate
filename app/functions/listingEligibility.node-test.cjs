const test = require('node:test');
const assert = require('node:assert/strict');
const { publishedFor } = require('./listingEligibility');
const now = 1800000000000;
const approved = { status: 'active', publicationVersion: 2, contentApprovedVersion: 'one' };
const owner = { isVerified: true };
const day = 86400000;
for (const [name, change, expected] of [
  ['approved', {}, true],
  ['deleted', {isDeleted:true}, false],
  ['paused', {status:'paused'}, false],
  ['withdrawn approval', {ownerVerified:false}, false],
  ['waiting for review', {contentApprovedVersion:null}, false],
  ['expires now', {expiresAt:{seconds:now/1000}}, false],
  ['expires later', {expiresAt:{toMillis:()=>now+1}}, true],
  ['14 days since confirmation (room), newer edit', {lastConfirmedAt:{seconds:(now-14*day)/1000},updatedAt:{seconds:now/1000}}, false],
  ['13 days since creation (room)', {createdAt:{seconds:(now-13*day)/1000}}, true],
  ['26 days since confirmation (PG)', {roomType:'PG / Coliving',lastConfirmedAt:{seconds:(now-26*day)/1000}}, true],
  ['30 days since confirmation (PG)', {roomType:'PG / Coliving',lastConfirmedAt:{seconds:(now-30*day)/1000}}, false],
  ['full PG', {roomType:'PG / Coliving',bedCapacity:1,pgOccupants:['member']}, false]
]) test('Inventory gate - '+name,()=>assert.equal(publishedFor({...approved,...change},owner,now),expected));
test('Legacy inventory can lack review metadata while current publications require identity',()=>{
  assert.equal(publishedFor({status:'active'}, {}, now),true);
  assert.equal(publishedFor(approved, {}, now),false);
});

test('date, millisecond and malformed expiration deadlines cannot be bypassed',()=>{
  for (const expiresAt of [new Date(now),now,0,'bad']) {
    assert.equal(publishedFor({...approved,expiresAt},owner,now),false);
  }
  assert.equal(publishedFor({...approved,lastConfirmedAt:now-14*day},owner,now),false);
});

test('PG move-ins, reactivation and confirmation respect current publication and deadlines',async()=>{
  const listing = {...approved,ownerVerified:true,ownerId:'host',roomType:'PG',bedCapacity:2};
  const host = {...owner};
  const records = {'listings/home':listing,'users/host':host,'users/guest':{},
    'applications/app':{ownerId:'host',applicantId:'guest',listingId:'home',status:'selected'}};
  const db = {doc:path=>path,runTransaction:fn=>fn({
    get:ref=>({ref,data:()=>records[ref]}),update:(ref,changes)=>Object.assign(records[ref],changes)
  })};
  const {manage}=require('./listingService').createListingService({
    getDb:()=>db,fieldValue:{serverTimestamp:()=>Date.now()},
    HttpsError:class extends Error {constructor(code,msg){super(msg);this.code=code;}}
  });
  const run=action=>manage({auth:{uid:'host'},data:{action,listingId:'home',applicationId:'app',status:'active'}});
  for (const action of ['allocateBed','reconfirm','status']) {
    listing.expiresAt = new Date(1);
    await assert.rejects(run(action),{code:'failed-precondition'});
    delete listing.expiresAt;
    host.isVerified=false;
    await assert.rejects(run(action),{code:'failed-precondition'});
    host.isVerified=true;
  }
  listing.lastConfirmedAt=Date.now()-31*day;
  await assert.rejects(run('allocateBed'),{code:'failed-precondition'});
  await run('reconfirm');
  assert.equal((await run('allocateBed')).occupied,1);
  listing.status='paused';
  assert.equal((await run('releaseBed')).occupied,0);
  listing.pausedReason='stale_unconfirmed';
  await run('status');
  assert.equal(listing.pausedReason,null);
});
