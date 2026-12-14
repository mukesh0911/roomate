const crypto=require('node:crypto');
function createAbuseService({getDb,HttpsError,fieldValue,now=Date.now}) {
 const fail=(code,message)=>{throw new HttpsError(code,message);};
 const inflight=new Map();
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
  const stamp=now(),window=Math.floor(stamp/60000),subject=request.auth?.uid||crypto.createHash('sha256').update(String(Math.floor(stamp/86400000))+':'+String(request.rawRequest?.ip||'unknown')).digest('hex');
  const ref=getDb().doc('operationLimits/'+crypto.createHash('sha256').update(operation+':'+subject).digest('hex'));
  return runLocked(ref.path,async()=>{
   for(let attempt=0;;attempt++){
    try{
     await getDb().runTransaction(async tx=>{const s=await tx.get(ref),d=s.data(),count=d?.window===window?d.count:0;if(count>=limit)fail('resource-exhausted','Too many attempts. Please wait a minute and retry.');tx.set(ref,{window,count:count+1,expiresAt:new Date(stamp+2*86400000)});});
     return;
    }catch(err){
     const isContention=err&&err.code!=='resource-exhausted'&&(err.code===10||err.code==='aborted'||/ABORTED|contention|lock timeout/i.test(String(err.message||'')));
     if(!isContention||attempt>=4)throw err;
     await new Promise(r=>setTimeout(r,20*(attempt+1)+Math.floor(Math.random()*25)));
    }
   }
  });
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
