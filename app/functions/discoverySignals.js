const CITY_ALIAS_CANON={bangalore:'bengaluru',madras:'chennai',bombay:'mumbai',calcutta:'kolkata',poona:'pune',cochin:'kochi',trivandrum:'thiruvananthapuram',gurgaon:'gurugram','new delhi':'delhi'};
const slug=v=>{const s=String(v||'').trim().toLowerCase();return (CITY_ALIAS_CANON[s]||s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');};
const USER_FIELDS=['preferencesV2','name','avatar','bio','profession','gender','city','localities','budget','housingPreferences','personalLifestyle','desiredRoommatePreferences','preferredRoomTypes','occupancyPreference','status','roommateDiscoveryConsentVersion','roommateDiscoveryEnabled','isVerified'];
function signalPaths(collection,id,before,after){
 const paths=new Set(),privateSignal=uid=>{if(typeof uid==='string'&&uid&&!uid.includes('/'))paths.add('privateDiscoverySignals/'+uid);};
 const relevant=!before||!after||USER_FIELDS.some(k=>JSON.stringify(before[k]??null)!==JSON.stringify(after[k]??null));
 if(collection==='users'){
  privateSignal(id);
  const old=new Set(before?.blockedUserIds||[]),next=new Set(after?.blockedUserIds||[]);
  for(const uid of old)if(!next.has(uid))privateSignal(uid);for(const uid of next)if(!old.has(uid))privateSignal(uid);
  if(relevant)for(const p of [before,after])if(p?.roommateDiscoveryEnabled===true&&(p.status||'active')==='active'){paths.add('discoverySignals/people_all');if(slug(p.city))paths.add('discoverySignals/people_'+slug(p.city));}
 }else if(collection==='listings'){
  for(const p of [before,after]){privateSignal(p?.ownerId);if(p?.status==='active'&&p.isDeleted!==true&&p.ownerVerified!==false&&(p.publicationVersion!==2||p.contentApprovedVersion)){paths.add('discoverySignals/rooms_all');if(slug(p.city))paths.add('discoverySignals/rooms_'+slug(p.city));}}
 }else for(const p of [before,after])for(const key of ['fromUserId','toUserId','ownerId','applicantId'])privateSignal(p?.[key]);
 return [...paths];
}
function createDiscoverySignals({getDb,fieldValue}){
 return async(collection,id,before,after)=>{const paths=signalPaths(collection,id,before,after);for(let offset=0;offset<paths.length;offset+=100){const db=getDb(),batch=db.batch();for(const path of paths.slice(offset,offset+100))batch.set(db.doc(path),{updatedAt:fieldValue.serverTimestamp()});await batch.commit();}};
}
module.exports={createDiscoverySignals,signalPaths};
