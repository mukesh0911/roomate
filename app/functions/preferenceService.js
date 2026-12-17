const {validatePreferencePatch,preferenceAnswers,preferenceMirrors,preferenceCompleteness}=require('./sharedPreferenceSchema');
const PROFILE_FIELDS=['name','city','localities','bio','profession','gender','avatar','roommateDiscoveryEnabled'];
function createPreferenceService({getDb,fieldValue,HttpsError,now=Date.now}) {
 const fail=(code,message)=>{throw new HttpsError(code,message);};
 async function update(request){
  const uid=request.auth?.uid,data=request.data||{};if(!uid)fail('unauthenticated','Sign in to save preferences.');
  if(data.schemaVersion!==2||!Number.isInteger(data.expectedRevision)||data.expectedRevision<0)fail('failed-precondition','Refresh NestMate before saving.');
  const db=getDb();return db.runTransaction(async tx=>{
   const ref=db.doc('users/'+uid),snap=await tx.get(ref),p=snap.data();
   if(!p||(p.status||'active')!=='active')fail('permission-denied','An active account is required.');
   if((p.preferencesV2?.revision||0)!==data.expectedRevision)fail('failed-precondition','Your profile changed in another session. Discard to load the latest values, or copy your edits before refreshing.');
   let intents=p.housingPreferences?.activeIntents||[];
   if(data.intents!==undefined){if(!Array.isArray(data.intents)||data.intents.length>3||data.intents.some(i=>!['find_room','team_up','have_room'].includes(i)))fail('invalid-argument','Check your housing goals.');intents=[...new Set(data.intents)];}
   let patch;try{patch=validatePreferencePatch(data.patch||{},intents,now());}catch(e){fail('invalid-argument',e.message);}
   const answers={...preferenceAnswers(p),...patch};
   if(intents.some(i=>['find_room','team_up'].includes(i)))for(const [key,answer]of Object.entries(answers))if(key.startsWith('search.')&&answer.state==='not_applicable')answers[key]={state:'unanswered'};
   const mirrors=preferenceMirrors(answers,p),lo=answers['search.budgetMin'],hi=answers['search.budgetMax'];
   if(lo?.state==='answered'&&hi?.state==='answered'&&lo.value>hi.value)fail('invalid-argument','Minimum budget exceeds maximum budget.');
   const profile={};for(const [key,value]of Object.entries(data.profilePatch||{})){
    if(!PROFILE_FIELDS.includes(key))fail('invalid-argument','Unsupported profile field.');
    if(key==='localities'){if(!Array.isArray(value)||value.length>3||value.some(v=>typeof v!=='string'||!v.trim()||v.length>128))fail('invalid-argument','Check your localities.');profile[key]=value.map(v=>v.trim());}
    else if(key==='roommateDiscoveryEnabled'){if(typeof value!=='boolean')fail('invalid-argument','Check profile visibility.');profile[key]=value;profile.roommateDiscoveryConsentVersion=1;}
    else {const max={name:80,city:64,bio:280,profession:64,gender:30,avatar:4096}[key];if(typeof value!=='string'||value.length>max)fail('invalid-argument','Check your '+key+'.');profile[key]=value.trim();}
   }
   const next={...p,...profile};if(next.roommateDiscoveryConsentVersion===1&&next.roommateDiscoveryEnabled===true&&(!next.name?.trim()||!next.city?.trim()||!next.localities?.length||!next.bio?.trim()||!intents.some(i=>['team_up','have_room'].includes(i))))fail('failed-precondition','Add your introduction and a roommate goal before publishing.');
   if(data.searching!==undefined&&typeof data.searching!=='boolean')fail('invalid-argument','Check your search status.');
   const revision=data.expectedRevision+1;
   const outcome={};if(data.outcome!==undefined){if(!['housing_found','team_up_agreed','moved_in','still_looking'].includes(data.outcome))fail('invalid-argument','Choose a valid housing outcome.');outcome.housingOutcome={kind:data.outcome,source:'self_reported',declaredAt:fieldValue.serverTimestamp()};}
   tx.update(ref,{...(!p.preferencesV2?{legacyPreferenceSnapshot:Object.fromEntries(['housingPreferences','personalLifestyle','desiredRoommatePreferences','budget','budgetMin','moveInDate','preferredRoomTypes','occupancyPreference'].filter(k=>p[k]!==undefined).map(k=>[k,p[k]]))}:{}),...mirrors,...profile,...outcome,housingPreferences:{...mirrors.housingPreferences,activeIntents:intents,...(data.searching!==undefined?{isActivelySearching:data.searching}:{})},housingIntent:intents.length===1?intents[0]:'',preferencesV2:{schemaVersion:2,revision,answers,updatedAt:fieldValue.serverTimestamp()},updatedAt:fieldValue.serverTimestamp()});
   return {revision,answers,profile,completeness:preferenceCompleteness(answers,intents)};
  });
 }
 return {update};
}
module.exports={createPreferenceService};
