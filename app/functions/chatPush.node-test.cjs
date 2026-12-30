const test = require('node:test');
const assert = require('node:assert/strict');
const { createChatPush } = require('./chatPush');
const { PRIVATE_ROOTS } = require('./accountDeletion');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const event = { userId:'member', actorId:'peer', read:false, type:'message', description:'private' };
function fixture(enabled=true) {
  const docs = new Map([['users/member', { status:'active' }], ['notifications/n',event]]);
  const tx = {
    get: async key => ({exists: docs.has(key), data:()=>structuredClone(docs.get(key))}),
    update: (key,patch) => docs.set(key,{...docs.get(key), ...patch}),
    set: (key,value) => docs.set(key,value), delete: key => docs.delete(key),
  };
  const sent = [];
  const service = createChatPush({
    getDb: () => ({doc:key=>key,runTransaction:fn=>fn(tx)}), enabled, HttpsError, now:()=>1000,
    getMessaging:()=>({sendEachForMulticast:async payload=>{
      sent.push(payload);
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
