const test = require('node:test');
const assert = require('node:assert/strict');
const {createDiscoveryV2,normalizePlace} = require('./discoveryV2');

function fixture() {
  const now = Date.now();
  const records = {
    'discoveryConfig/v2': {ready:true}, 'users/owner': {status:'active'},
    'users/member': {status:'active',onboardingComplete:true},
  };
  let active = 0, peak = 0, reads = 0, owners = 0;
  const docs = Array.from({length:12},(_,i)=>{
    const id = 'home'+i;
    const row = {title:id,status:'active',ownerId:'owner',monthlyRent:10000,city:'Chennai',
      locality:'Adyar',createdAt:now-i,updatedAt:now-i,roomType:'Private room'};
    records['listings/'+id]=row;
    const index = normalizePlace(row);
    return {id,data:()=>index};
  });
  const db = {
    doc:key=>({get:async()=>{
      if (key==='users/owner') owners++;
      if (key.startsWith('listings/')) {
        active++; peak=Math.max(active,peak); reads++;
        await new Promise(resolve=>setTimeout(resolve,key==='listings/home0'?12:1));
        active--;
      }
      return {exists:!!records[key],data:()=>records[key]};
    }}),
    collection:()=>{
      let offset=0;
      return {where(){return this;},orderBy(){return this;},limit(){return this;},
        startAfter(_order,id){offset=docs.findIndex(row=>row.id===id)+1;return this;},
        get:async()=>({size:docs.length-offset,docs:docs.slice(offset)})};
    },
  };
  const service=createDiscoveryV2({getDb:()=>db,HttpsError:class extends Error {
    constructor(code,msg){super(msg);this.code=code;}
  }});
  return {records,counts:()=>({peak,reads,owners}),read:data=>service.read({auth:{uid:'member'},data:{action:'places',...data}})};
}

test('page reads overlap with a six-read ceiling, no surplus source reads or duplicate owner fetches',async()=>{
  const f=fixture();
  const page=await f.read({limit:8});
  assert.deepEqual(f.counts(),{peak:6,reads:8,owners:1});
  assert.deepEqual(page.records.map(row=>row.title),Array.from({length:8},(_,i)=>'home'+i));
  const next=await f.read({limit:8,cursor:page.cursor});
  assert.deepEqual(next.records.map(row=>row.title),['home8','home9','home10','home11']);
  assert.equal(next.hasMore,false);
  await assert.rejects(f.read({filters:{city:'Mumbai'},cursor:page.cursor}),{code:'failed-precondition'});
});

test('current rent and city override stale index values even when timestamps match',async()=>{
  const f=fixture();
  f.records['listings/home0'].monthlyRent=20000;
  f.records['listings/home1'].city='Mumbai';
  const page=await f.read({limit:2,filters:{city:'Chennai',max:12000}});
  assert.deepEqual(page.records.map(row=>row.title),['home2','home3']);
  assert.equal(page.scanned,4);
});

test('blocked members and incomplete profile restrictions apply to direct v2 reads',async()=>{
  const f=fixture();
  const direct=()=>f.read({action:'place',id:'home1'});
  f.records['users/member'].onboardingComplete=false;
  assert.equal((await direct()).record.ownerId,undefined);
  f.records['users/owner'].blockedUserIds=['member'];
  await assert.rejects(direct(),{code:'not-found'});
  f.records['users/owner'].blockedUserIds=[];
  f.records['users/member'].blockedUserIds=['owner'];
  await assert.rejects(direct(),{code:'not-found'});
});

test('malformed or oversized continuation tokens never read a results page', async () => {
  const f = fixture();
  const {cursor} = await f.read({limit:1});
  const token = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  const extra = Buffer.from(JSON.stringify([...token, 'extra'])).toString('base64url');
  const before = f.counts();
  for (const bad of [false, 0, {}, [cursor], cursor+'!', extra, 'x'.repeat(1025)]) {
    await assert.rejects(f.read({cursor:bad}), {code:'failed-precondition'});
  }
  assert.deepEqual(f.counts(),before);
});
