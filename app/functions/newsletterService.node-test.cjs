const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createNewsletterService} = require('./newsletterService');

function fixture(url='https://example.invalid/sync') {
  const docs = new Map([['users/member',{status:'active'}]]);
  const events = [];
  const db = {
    doc: key => key,
    runTransaction: fn => fn({
      get: key => { const value=docs.get(key); return {exists:docs.has(key), data:()=>value}; },
      set: (key, value) => docs.set(key,value),
      delete: key => docs.delete(key)
    })
  };
  const service = createNewsletterService({
    getDb:()=>db,fieldValue:{serverTimestamp:()=>1},
    HttpsError:class extends Error {constructor(code,message){super(message);this.code=code;}},
    logger:{},env:{NESTMATE_NEWSLETTER_WEBHOOK_URL:url},
    fetchImpl:async (_url,request)=>{assert.equal(request.redirect,'error');events.push(JSON.parse(request.body));return events.failure || {ok:true};}
  });
  const change=(subscribed,verified=true,email='owner@example.test')=>service.manage({
    auth:{uid:'member',token:{email_verified:verified,email}},data:{subscribed}
  });
  return {change,events,service};
}

test('unverified newsletter actions cannot suppress an unrelated address',async()=>{
  const {change,events}=fixture();
  await assert.rejects(change(true,false),{code:'failed-precondition'});
  await change(false,false);
  assert.equal(events.length,0);
});
test('opt-out uses saved consent, ignores a changed token address and is repeatable',async()=>{
  const {change,events}=fixture();
  await change(true);
  assert.equal((await change(undefined)).subscribed,true);
  await change(false,false,'different@example.test');
  await change(false);
  assert.equal((await change(undefined)).subscribed,false);
  assert.deepEqual(events.map(e=>[e.email,e.subscribed]),[['owner@example.test',true],['owner@example.test',false]]);
});

test('repeat opt-in is idempotent and changing a verified address suppresses its predecessor first',async()=>{
  const {change,events}=fixture();
  await change(true);
  await change(true);
  await change(true,true,'Second@example.test');
  assert.deepEqual(events.map(e=>[e.email,e.subscribed]),[
    ['owner@example.test',true],['owner@example.test',false],['second@example.test',true]
  ]);
});

test('a failed suppression survives opt-out and can be retried without subscribing again',async()=>{
  const {change,events,service}=fixture();
  await change(true);
  const failure = {ok:false,status:503};
  events.failure=failure;
  assert.deepEqual(await change(false),{subscribed:false,pending:true});
  assert.equal((await change(undefined)).pending,true);
  delete events.failure;
  const auth = {uid:'member'};
  await assert.rejects(service.manage({auth,data:{expectedUid:'different',action:'retry'}}),{code:'failed-precondition'});
  assert.deepEqual(await service.manage({auth,data:{action:'retry'}}),{subscribed:false,pending:false});
  assert.deepEqual(events.map(e=>e.subscribed),[true,false,false]);
});

test('unsafe newsletter URLs never receive addresses or credentials',async()=>{
  for (const url of ['http://example.test','https://user:pass@example.test']) {
    const {events,change}=fixture(url);
    assert.equal((await change(true)).pending,true);
    assert.equal(events.length,0);
  }
});
