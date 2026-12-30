const crypto=require('node:crypto');
function createAbuseService({getDb,HttpsError,fieldValue,now=Date.now}) {
 const fail=(code,message)=>{throw new HttpsError(code,message);};
 const inflight=new Map();
 const waiting=new Map();
 const runLocked=(key,task)=>{
  const prev=inflight.get(key)||Promise.resolve();
  const next=prev.catch(()=>{}).then(task);
  const tail=next.catch(()=>{});
  inflight.set(key,tail);
  tail.then(()=>{if(inflight.get(key)===tail)inflight.delete(key);});
  return next;
 };
 async function consume(request,operation,limit=60){
  // IP is never persisted or logged. Anonymous buckets use a daily rotating
  // digest; authenticated budgets are separate from the monthly pair quota.
  const stamp=now(),subject=request.auth?.uid||crypto.createHash('sha256').update(String(Math.floor(stamp/86400000))+':'+String(request.rawRequest?.ip||'unknown')).digest('hex');
  const ref=getDb().doc('operationLimits/'+crypto.createHash('sha256').update(operation+':'+subject).digest('hex'));
  // Coalesce arrivals for one subject while the worker waits for the counter.
  // Each call keeps its own position and must fit in the committed allowance.
  const key=ref.path+':'+limit;
  let group=waiting.get(key);
  if(!group){
   group={size:0};
   waiting.set(key,group);
   group.commit=runLocked(ref.path,async()=>{
    try {
     return await reserve(ref,limit,group,key);
    } finally {
     if(waiting.get(key)===group)waiting.delete(key);
    }
   });
  }
  const position=++group.size;
  const allowed=await group.commit;
  if(position>allowed)fail('resource-exhausted','Too many attempts. Please wait a minute and retry.');
 }
 async function reserve(ref,limit,group,key){
   // A version precondition keeps the quota atomic across instances without
   // holding a Firestore read lock while concurrent requests try to write.
   for (let attempt = 0; attempt < 6; attempt++) {
    const snapshot = await ref.get();
    if(waiting.get(key)===group)waiting.delete(key);
    const data = snapshot.data();
    const time = now();
    const window = Math.floor(time / 60000);
    const count = data?.window === window ? data.count : 0;
    if (!Number.isSafeInteger(count) || count < 0 || count >= limit || data?.window > window) {
     fail('resource-exhausted','Too many attempts. Please wait a minute and retry.');
    }
    const allowed=Math.min(group.size,limit-count);
    const next = {window, count:count + allowed, expiresAt:new Date(time + 2 * 86400000)};
    try {
     if (snapshot.exists) await ref.update(next, {lastUpdateTime:snapshot.updateTime});
     else await ref.create(next);
     return allowed;
    } catch (err) {
     // Concurrent creation, deletion, update or transaction contention.
     if (![5, 6, 9, 10].includes(err?.code)) throw err;
     if (attempt === 5) fail('unavailable','Please retry in a moment.');
     await new Promise(resolve => setTimeout(resolve, 5 + Math.random() * (10 << attempt)));
    }
   }
 }
 async function support(request){
  const uid=request.auth?.uid,d=request.data||{};if(!uid)fail('unauthenticated','Sign in to send a support request.');
  if(typeof d.requestId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(d.requestId)||!['account','verification','safety','listing','other'].includes(d.topic)||typeof d.message!=='string'||!d.message.trim()||d.message.length>4000)fail('invalid-argument','Check the support topic and message.');
  await consume(request,'support',5);const db=getDb(),id=uid+'_'+d.requestId;
  await db.runTransaction(async tx=>{const ref=db.doc('supportTickets/'+id),[old,user]=await Promise.all([tx.get(ref),tx.get(db.doc('users/'+uid))]);if((user.data()?.status||'active')!=='active')fail('permission-denied','Contact support using an active account.');if(old.exists){if(old.data().message!==d.message.trim()||old.data().topic!==d.topic)fail('already-exists','This retry identifier was already used.');return;}tx.set(ref,{userId:uid,userName:String(user.data()?.name||'').slice(0,120),topic:d.topic,message:d.message.trim(),status:'open',createdAt:fieldValue.serverTimestamp()});});return {ticketId:id};
 }
 return {consume,support};
}
module.exports={createAbuseService};
