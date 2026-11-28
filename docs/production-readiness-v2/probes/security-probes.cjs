// Run from the repository root against the isolated local preview only.
const fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');const appRequire=createRequire(path.resolve('app/package.json'));
const {initializeTestEnvironment}=appRequire('@firebase/rules-unit-testing');
const f=appRequire('firebase/firestore'),s=appRequire('firebase/storage');
const results=[];const record=(id,observed,details)=>{results.push({id,observed,details});console.log(id+': '+observed)};
async function main(){
 const env=await initializeTestEnvironment({projectId:'demo-nestmate-workflows',firestore:{host:'127.0.0.1',port:18180},storage:{host:'127.0.0.1',port:19180}});
 const prefix='audit_readiness_';
 try{
  await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.firestore();for(const uid of ['attacker','victim','administrator'])await f.setDoc(f.doc(d,'users',prefix+uid),{name:uid,status:'active',city:'Pune',localities:['Baner'],onboardingComplete:true,isVerified:false,connectsUsed:0});await f.setDoc(f.doc(d,'listings',prefix+'room'),{ownerId:prefix+'victim',title:'Audit draft',status:'draft',ownerVerified:false,publicationVersion:2});await f.setDoc(f.doc(d,'admins','audit.admin@nestmate.local'),{role:'admin',active:true});});
  const peer=env.authenticatedContext(prefix+'attacker'),admin=env.authenticatedContext(prefix+'administrator',{email:'audit.admin@nestmate.local',email_verified:true}),anon=env.unauthenticatedContext();
  try{await f.getDoc(f.doc(peer.firestore(),'users',prefix+'victim'));record('SEC-private-peer','ALLOWED','Unexpected private peer source read');}catch(e){record('SEC-private-peer','DENIED',e.code);}
  try{await f.updateDoc(f.doc(peer.firestore(),'users',prefix+'attacker'),{isVerified:true});record('SEC-trust','ALLOWED','Unexpected self verification');}catch(e){record('SEC-trust','DENIED',e.code);}
  try{await f.updateDoc(f.doc(peer.firestore(),'users',prefix+'attacker'),{personalLifestyle:{version:1,answers:{smoking:'invalid-enum',diet:123}},housingPreferences:{budgetMax:-10,preferredCities:'not-an-array'}});record('SEC-preferences','ALLOWED','Own invalid enum, numeric habit and malformed search preferences persisted');}catch(e){record('SEC-preferences','DENIED',e.code);}
  const object=s.ref(peer.storage(),'listings/'+prefix+'room/'+prefix+'foreign.png');
  try{await s.uploadBytes(object,new Uint8Array([137,80,78,71]),{contentType:'image/png',customMetadata:{ownerId:prefix+'attacker'}});record('SEC-listing-object','ALLOWED','Non-owner created a public object under another listing prefix using own metadata');}catch(e){record('SEC-listing-object','DENIED',e.code);}
  try{await f.updateDoc(f.doc(admin.firestore(),'listings',prefix+'room'),{status:'active',ownerVerified:true,contentApprovedVersion:'forged-without-revision'});record('SEC-admin-publication','ALLOWED','Admin browser wrote publication approval without listingRevisions/audit command');}catch(e){record('SEC-admin-publication','DENIED',e.code);}
  try{await f.setDoc(f.doc(anon.firestore(),'supportTickets',prefix+'anonymous'),{userId:'anonymous',userName:'Guest',topic:'other',message:'Local audit anonymous submission',status:'open'});record('SEC-anonymous-support','ALLOWED','Unauthenticated ticket created without server timestamp or per-user rate gate');}catch(e){record('SEC-anonymous-support','DENIED',e.code);}
 }finally{
  await env.withSecurityRulesDisabled(async ctx=>{for(const p of ['users/'+prefix+'attacker','users/'+prefix+'victim','users/'+prefix+'administrator','listings/'+prefix+'room','admins/audit.admin@nestmate.local','supportTickets/'+prefix+'anonymous'])await f.deleteDoc(f.doc(ctx.firestore(),p));try{await s.deleteObject(s.ref(ctx.storage(),'listings/'+prefix+'room/'+prefix+'foreign.png'));}catch{}});
  await env.cleanup();
  fs.writeFileSync('.artifacts/production-readiness-v2/security-probes.json',JSON.stringify({generatedAt:new Date().toISOString(),project:'demo-nestmate-workflows',boundary:'Loaded local emulator rules; synthetic audit principals; own fixtures cleaned up; production untouched',results},null,2));
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
