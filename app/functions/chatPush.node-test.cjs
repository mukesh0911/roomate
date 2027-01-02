const test = require('node:test');
const assert = require('node:assert/strict');
const { createChatPush } = require('./chatPush');
const { PRIVATE_ROOTS } = require('./accountDeletion');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const event = { userId:'member', actorId:'peer', read:false, type:'message', description:'private' };
function fixture(enabled=true, send, now=()=>1000) {
  const docs = new Map([['users/member', { status:'active' }], ['notifications/n',event]]);
  const tx = {
    get: async key => ({exists: docs.has(key), data:()=>{
      const stored = docs.get(key);
      const data = structuredClone(stored);
      if (data?.createdAtMs) data.createdAt = {toMillis:()=>data.createdAtMs};
      return data;
    }}),
    update: (key,patch) => docs.set(key,{...docs.get(key), ...patch}),
    set: (key,value) => docs.set(key,value), delete: key => docs.delete(key),
  };
  const sent = [];
  const service = createChatPush({
    getDb: () => ({doc:key=>key,runTransaction:fn=>fn(tx)}), enabled, HttpsError, now, sleep:async()=>{},
    getMessaging:()=>({sendEachForMulticast:async payload=>{
      sent.push(payload);
      if(send) return send(payload,sent.length);
      return {responses:payload.tokens.map(()=>({success:true})), failureCount:0};
    }}),
  });
  const add = token=>service.configure({ auth:{uid:'member'},data:{subscribe:true,token} });
  return { docs, sent, service, add };
}

test('chat push is gated and rejects malformed or inactive registrations', async () => {
  await assert.rejects(fixture(false).add('a'.repeat(64)),{code:'failed-precondition'});
  const { docs, add, service } = fixture();
  await assert.rejects(service.configure({}),{code:'unauthenticated'});
  await assert.rejects(add('bad'),{code:'invalid-argument'});
  docs.set('users/member',{status:'deleting'});
  await assert.rejects(add('a'.repeat(64)),{code:'permission-denied'});
  assert.ok(PRIVATE_ROOTS.includes('pushSubscriptions'));
});

test('limits device fanout, never includes chat text and suppresses duplicate delivery',async()=>{
  const { add, service, sent } = fixture();
  for (let i=0;i<7;i++) await add(String(i).repeat(64));
  await service.deliver('n',event);
  await service.deliver('n',event);
  assert.equal(sent.length,1);
  assert.equal(sent[0].tokens.length,5);
  assert.ok(sent[0].tokens.includes('6'.repeat(64)));
  assert.deepEqual(sent[0].data,{type:'message'});
});

test('rechecks current block, read and device state',async()=>{
  const { add, service, sent, docs }=fixture();
  const { id }=await add('b'.repeat(64));
  docs.set('users/member',{blockedUserIds:['peer']});
  await service.deliver('n',event);
  docs.set('users/member',{status:'active'});
  docs.set('notifications/n',{...event,read:true});
  await service.deliver('n',event);
  docs.set('notifications/n',event);
  await service.configure({auth:{uid:'member'},data:{subscribe:false,id}});
  await service.deliver('n',event);
  assert.equal(sent.length,0);
});

test('retries only the temporarily unavailable device and removes invalid registrations',async()=>{
  const {add,sent,service,docs}=fixture(true,(_,attempt)=>({responses:attempt===1?
    [{success:true},{error:{code:'messaging/server-unavailable'}},{error:{code:'messaging/registration-token-not-registered'}}]:
    [{success:true}]}));
  for(const prefix of ['a','b','c']) await add(prefix.repeat(64));
  await service.deliver('n',event);
  await service.deliver('n',event);
  assert.equal(sent.length,2);
  assert.deepEqual(sent[1].tokens,[sent[0].tokens[1]]);
  assert.equal(Object.keys(docs.get('pushSubscriptions/member').devices).length,2);
});

test('token rotation retires old token and reading a message cancels a retry',async()=>{
  const {add,sent,service,docs}=fixture(true,()=>{
    docs.set('notifications/n',{...event,read:true});
    return {responses:[{error:{code:'messaging/internal-error'}}]};
  });
  const {id}=await add('a'.repeat(64));
  await service.configure({auth:{uid:'member'},data:{subscribe:true,previousId:id,token:'b'.repeat(64)}});
  await service.deliver('n',event);
  assert.equal(sent.length,1);
  assert.deepEqual(sent[0].tokens,['b'.repeat(64)]);
});

test('caps retries and does not replay an ambiguous transport failure',async()=>{
  for(const transport of [true,false]){
    const {add,sent,service}=fixture(true,()=>{
      if(transport) throw new Error('unknown delivery status');
      return {responses:[{error:{code:'messaging/server-unavailable'}}]};
    });
    await add('a'.repeat(64));
    await assert.rejects(service.deliver('n',event),/unknown delivery status|provider failed/);
    await service.deliver('n',event);
    assert.equal(sent.length,transport?1:3);
  }
});


test('refreshing the same device preserves a queued alert and extends device activity', async () => {
  let time = 1000;
  const { add, docs, service, sent } = fixture(true, undefined, () => time);
  const token = 'a'.repeat(64);
  const { id } = await add(token);
  time = 1200;
  await service.configure({ auth:{uid:'member'}, data:{subscribe:true,token,previousId:id} });
  const device = docs.get('pushSubscriptions/member').devices[id];
  assert.equal(device.registeredAt, 1000);
  assert.equal(device.lastSeenAt, 1200);
  docs.set('notifications/n', {...event, createdAtMs:1100});
  await service.deliver('n', event);
  assert.equal(sent.length, 1);
});
