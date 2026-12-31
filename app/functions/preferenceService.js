const { publishedFor } = require('./listingEligibility');
const {validatePreferencePatch,preferenceAnswers,preferenceMirrors,preferenceCompleteness}=require('./sharedPreferenceSchema');
const PROFILE_FIELDS=['name','city','localities','bio','profession','gender','avatar','acceptRoomOffers','roommateDiscoveryEnabled'];
function createPreferenceService({getDb,fieldValue,HttpsError,now=Date.now}) {
 const fail=(code,message)=>{throw new HttpsError(code,message);};
 async function update(request){
  const uid=request.auth?.uid,data=request.data||{};if(!uid)fail('unauthenticated','Sign in to save preferences.');
  if(data.expectedUid!==undefined&&data.expectedUid!==uid)fail('failed-precondition','Account changed. Reopen your profile.');
  if(data.schemaVersion!==2||!Number.isInteger(data.expectedRevision)||data.expectedRevision<0)fail('failed-precondition','Refresh NestMate before saving.');
  const db=getDb();return db.runTransaction(async tx=>{
   const ref=db.doc('users/'+uid),snap=await tx.get(ref),p=snap.data();
   if(!p||(p.status||'active')!=='active')fail('permission-denied','An active account is required.');
   if((p.preferencesV2?.revision||0)!==data.expectedRevision)fail('failed-precondition','Your profile changed in another session. Discard to load the latest values, or copy your edits before refreshing.');
   let intents=p.housingPreferences?.activeIntents||[];
   if(data.intents!==undefined){if(!Array.isArray(data.intents)||data.intents.length>3||data.intents.some(i=>!['find_room','team_up','have_room'].includes(i)))fail('invalid-argument','Check your housing goals.');intents=[...new Set(data.intents)];}
   let patch;try{patch=validatePreferencePatch(data.patch||{},intents,now());}catch(e){fail('invalid-argument',e.message);}
   const answers={...preferenceAnswers(p),...patch};
   // Allow individual edits and privacy clears, but never mark a partial search complete.
   if (data.completeRoomSearch === true && intents.includes('find_room')) {
     const required = ['search.cities','search.budgetMax','search.roomTypes','search.occupancy'];
     if (required.some(key => answers[key]?.state !== 'answered')) {
       fail('failed-precondition','Choose a city, budget, place type and occupancy to complete your room search.');
     }
   }
   if(intents.some(i=>['find_room','team_up'].includes(i)))for(const [key,answer]of Object.entries(answers))if(key.startsWith('search.')&&answer.state==='not_applicable')answers[key]={state:'unanswered'};
   const mirrors=preferenceMirrors(answers,p),lo=answers['search.budgetMin'],hi=answers['search.budgetMax'];
   if(lo?.state==='answered'&&hi?.state==='answered'&&lo.value>hi.value)fail('invalid-argument','Minimum budget exceeds maximum budget.');
   const profile={};for(const [key,value]of Object.entries(data.profilePatch||{})){
    if(!PROFILE_FIELDS.includes(key))fail('invalid-argument','Unsupported profile field.');
    if(key==='localities'){if(!Array.isArray(value)||value.length>3||value.some(v=>typeof v!=='string'||!v.trim()||v.length>128))fail('invalid-argument','Check your localities.');profile[key]=value.map(v=>v.trim());}
    else if(key==='acceptRoomOffers'){if(typeof value!=='boolean')fail('invalid-argument','Check offer settings.');profile[key]=value;}
    else if(key==='roommateDiscoveryEnabled'){if(typeof value!=='boolean')fail('invalid-argument','Check profile visibility.');profile[key]=value;profile.roommateDiscoveryConsentVersion=1;}
    else {const max={name:80,city:64,bio:280,profession:64,gender:30,avatar:4096}[key];if(typeof value!=='string'||value.length>max)fail('invalid-argument','Check your '+key+'.');profile[key]=value.trim();}
   }
   const next={...p,...profile};
   const hadGoal=Array.isArray(p.housingPreferences?.activeIntents)&&p.housingPreferences.activeIntents.some(i=>['team_up','have_room'].includes(i));
   if(profile.roommateDiscoveryEnabled===false)profile.acceptRoomOffers=false;
   const isEnabling=profile.roommateDiscoveryEnabled===true;
   const isClearing=(profile.name!==undefined&&!profile.name.trim())||(profile.city!==undefined&&!profile.city.trim())||(profile.localities!==undefined&&!profile.localities.length)||(profile.bio!==undefined&&!profile.bio.trim());
   const isDroppingGoal=hadGoal&&data.intents!==undefined&&!intents.some(i=>['team_up','have_room'].includes(i));
   if((isEnabling||isClearing||isDroppingGoal)&&next.roommateDiscoveryConsentVersion===1&&next.roommateDiscoveryEnabled===true){
    const missing=[];
    if(!next.name?.trim())missing.push('your name');
    if(!next.city?.trim())missing.push('your city');
    if(!next.localities?.length)missing.push('a locality');
    if(!next.bio?.trim())missing.push('a short intro');
    if(!intents.some(i=>['team_up','have_room'].includes(i)))missing.push('a roommate goal');
    if(missing.length)fail('failed-precondition','Add '+missing.join(', ')+' before appearing in Roommates.');
   }
   if(data.searching!==undefined&&typeof data.searching!=='boolean')fail('invalid-argument','Check your search status.');
   const revision=data.expectedRevision+1;
   if (data.associatedListingId !== undefined) {
     const id = data.associatedListingId;
     if (!intents.includes('have_room') || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
       fail('invalid-argument', 'Choose a live-in listing.');
     }
     const listing = (await tx.get(db.doc('listings/' + id))).data();
     if (listing?.ownerId !== uid || listing.isLiveInRoom !== true || !publishedFor(listing, p, now()) || p.ownerType === 'landlord') {
       fail('failed-precondition', 'Choose one of your published, available live-in listings.');
     }
     mirrors.housingPreferences.associatedListingId = id;
   }
   if (!intents.includes('have_room')) delete mirrors.housingPreferences.associatedListingId;
   const outcome={};if(data.outcome!==undefined){if(!['housing_found','team_up_agreed','moved_in','still_looking'].includes(data.outcome))fail('invalid-argument','Choose a valid housing outcome.');outcome.housingOutcome={kind:data.outcome,source:'self_reported',declaredAt:fieldValue.serverTimestamp()};}
   tx.update(ref,{...(!p.preferencesV2?{legacyPreferenceSnapshot:Object.fromEntries(['housingPreferences','personalLifestyle','desiredRoommatePreferences','budget','budgetMin','moveInDate','preferredRoomTypes','occupancyPreference'].filter(k=>p[k]!==undefined).map(k=>[k,p[k]]))}:{}),...mirrors,...profile,...outcome,housingPreferences:{...mirrors.housingPreferences,activeIntents:intents,...(data.searching!==undefined?{isActivelySearching:data.searching}:{})},housingIntent:intents.length===1?intents[0]:'',preferencesV2:{schemaVersion:2,revision,answers,updatedAt:fieldValue.serverTimestamp()},updatedAt:fieldValue.serverTimestamp()});
   return {revision,answers,profile,completeness:preferenceCompleteness(answers,intents)};
  });
 }
 return {update};
}
module.exports={createPreferenceService};
