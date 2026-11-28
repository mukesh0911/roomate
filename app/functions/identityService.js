const crypto=require('node:crypto');
function createIdentityService({getDb,fieldValue,HttpsError}) {
 const fail=(code,message)=>{throw new HttpsError(code,message);};
 async function review(request){
  const uid=request.auth?.uid,t=request.auth?.token||{},d=request.data||{};
  if(!uid||!t.email||t.email_verified!==true)fail('permission-denied','Verified identity reviewer required.');
  if(typeof d.userId!=='string'||!/^[^/\s]{1,128}$/.test(d.userId)||typeof d.documentPath!=='string'||!d.documentPath.startsWith('verificationDocs/'+d.userId+'/'))fail('invalid-argument','Open the current private submission.');
  if(typeof d.approve!=='boolean'||typeof d.note!=='string'||d.note.length>2000||!d.approve&&!d.note.trim())fail('invalid-argument','Record a valid review decision and note.');
  const db=getDb(),reviewId=crypto.randomUUID();
  await db.runTransaction(async tx=>{
   const source=db.doc('verifications/'+d.userId),owner=db.doc('users/'+d.userId);
   const [staff,snap,person]=await Promise.all([tx.get(db.doc('admins/'+t.email.toLowerCase())),tx.get(source),tx.get(owner)]),g=staff.data(),v=snap.data();
   if(!g||g.active===false||g.enabled===false||!['admin','superadmin'].includes(g.role||'admin'))fail('permission-denied','Identity review capability required.');
   if(!v||v.status!=='PENDING'||v.documentPath!==d.documentPath||!person.exists)fail('failed-precondition','This submission changed. Reopen it before reviewing.');
   const status=d.approve?'APPROVED':'REJECTED',review={status,reviewedBy:t.email,reviewedAt:fieldValue.serverTimestamp(),reviewNote:d.note.trim(),reviewId,updatedAt:fieldValue.serverTimestamp()};
   tx.update(source,review);tx.set(db.doc('ownerVerifications/'+d.userId),review,{merge:true});
   tx.update(owner,{isVerified:d.approve,verificationLevel:d.approve?2:0,updatedAt:fieldValue.serverTimestamp()});
   tx.set(db.doc('identityReviewAudit/'+reviewId),{...review,userId:d.userId,actorId:uid,documentPath:d.documentPath});
   tx.set(db.doc('identityReviewJobs/'+d.userId),{reviewId,approved:d.approve,status:'queued',cursor:null});
   tx.set(db.doc('notifications/identity_'+reviewId),{userId:d.userId,actorId:uid,type:'verification',title:d.approve?'Identity review approved':'Identity review rejected',description:d.note.trim(),read:false,createdAt:fieldValue.serverTimestamp()});
  });
  // The decision is committed. Its durable job owns propagation and retries;
  // a transient worker failure must not report the completed review as failed.
  return {reviewId};
 }
 async function process(uid){
  const db=getDb(),ref=db.doc('identityReviewJobs/'+uid);
  // Each event advances one bounded transaction. The next write triggers the
  // continuation; stale/retried events reread current review + checkpoint.
  return db.runTransaction(async tx=>{
   const [job,identity]=await Promise.all([tx.get(ref),tx.get(db.doc('verifications/'+uid))]);const j=job.data();
   if(!j||j.status==='complete')return;
   if(identity.data()?.reviewId!==j.reviewId){tx.update(ref,{status:'complete'});return;}
   let q=db.collection('listings').where('ownerId','==',uid).orderBy('__name__').limit(100);if(j.cursor)q=q.startAfter(j.cursor);
   const rows=await tx.get(q);
   for(const row of rows.docs){const p=row.data();tx.update(row.ref,{ownerVerified:j.approved,isOwnerVerified:j.approved,lastConfirmedAt:p.lastConfirmedAt||p.updatedAt||p.createdAt||fieldValue.serverTimestamp(),updatedAt:fieldValue.serverTimestamp()});}
   tx.update(ref,{cursor:rows.docs.at(-1)?.id||j.cursor,status:rows.size<100?'complete':'queued'});
  });
 }
 return {review,process};
}
module.exports={createIdentityService};
