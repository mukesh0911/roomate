// Run from the repository root against the isolated local preview only.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const fr=createRequire(path.resolve('app/functions/package.json'));
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:18180';
const {initializeApp,deleteApp}=fr('firebase-admin/app'),{getFirestore,FieldValue,Timestamp}=fr('firebase-admin/firestore'),{HttpsError}=fr('firebase-functions/v2/https');
const {roomFit,teamUpFit}=require(path.resolve('app/functions/sharedCompatibilityV3'));
async function main(){const app=initializeApp({projectId:'demo-nestmate-workflows'},'audit-logic'),db=getFirestore(app),uid='audit_readiness_host',id='audit_readiness_draft';const results=[];
try{
 await db.doc('users/'+uid).set({name:'Audit Host',status:'active'});await db.doc('listings/'+id).set({ownerId:uid,status:'draft',publicationVersion:2,ownerVerified:false});
 const listing=require(path.resolve('app/functions/listingService')).createListingService({getDb:()=>db,fieldValue:FieldValue,HttpsError});
 try{await listing.manage({auth:{uid},data:{listingId:id,action:'save',expectedVersion:'',authority:true,fields:{title:'Partial draft'}}});results.push({id:'LOGIC-partial-draft',observed:'SAVED'});}catch(e){results.push({id:'LOGIC-partial-draft',observed:'REJECTED',code:e.code,message:e.message});}
 const fit=roomFit({city:'Pune',budget:20000,preferredRoomTypes:['Private room']},{city:'Pune',locality:'Baner',monthlyRent:12000,roomType:'Private room'});
 results.push({id:'LOGIC-partial-factor',observed:'COVERAGE_INCLUDES_UNKNOWN_OCCUPANCY',score:fit.score,coverage:fit.coverage,factor:fit.factors.find(f=>f.key==='preferences'),missingFactors:fit.missingFactors});
 const petFit=roomFit({personalLifestyle:{version:1,answers:{pets:'yes'}}},{houseRules:['No pets']});results.push({id:'LOGIC-pet-semantics',observed:'FRIENDLY_ANSWER_TREATED_AS_PET_OWNERSHIP',uiChoice:'Pet-friendly => yes',conflicts:petFit.conflicts,score:petFit.score});
 const a={city:'Pune',localities:['Baner'],budget:20000,preferredRoomTypes:['Private room'],occupancyPreference:'single'};
 const b={...a,budget:15000};const ab=teamUpFit(a,b),ba=teamUpFit(b,a);results.push({id:'LOGIC-symmetric-team-up',observed:ab.score===ba.score?'SYMMETRIC':'ASYMMETRIC',forward:ab.score,reverse:ba.score});
 results.push({id:'LOGIC-insufficient-data',observed:roomFit({},{}).score===null?'NULL':'SCORE'});
 const fields={title:'Audit date',description:'Description',city:'Pune',locality:'Baner',roomType:'Private room',flatType:'Room',furnishing:'Furnished',monthlyRent:12000,deposit:0,images:[],amenities:[],houseRules:[],screeningQuestions:[],isLiveInRoom:false,preferredGender:'Any',priceUnit:'room',availableFrom:'2026-02-31'};
 try{await listing.manage({auth:{uid},data:{listingId:id,action:'save',expectedVersion:'',authority:true,fields}});results.push({id:'LOGIC-calendar-date',observed:'INVALID_CALENDAR_DATE_SAVED',value:fields.availableFrom});}catch(e){results.push({id:'LOGIC-calendar-date',observed:'REJECTED',code:e.code});}
}finally{for(const p of ['users/'+uid,'listings/'+id,'listingRevisions/'+id])await db.doc(p).delete();await deleteApp(app);fs.writeFileSync('.artifacts/production-readiness-v2/logic-probes.json',JSON.stringify({generatedAt:new Date().toISOString(),boundary:'Shared pure engine and trusted listing handler against demo emulator; own synthetic fixtures cleaned up',results},null,2));}
console.log(JSON.stringify(results,null,2));}
main().catch(e=>{console.error(e.message);process.exitCode=1});
