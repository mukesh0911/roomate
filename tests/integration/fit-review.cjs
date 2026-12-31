// Verify the Phase 17 cases against the approved requirements filter.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {roomFit,teamUpFit}=require('../../app/functions/sharedCompatibilityV3');
const {canonicalSeekerFingerprint,resolveCanonicalRoomCompatibility}=require('../../app/functions/sharedMatching');
const habits={diet:'veg',smoking:'never',sleep:'early',cleanliness:'high',guests:'rarely'};
const member={city:'Pune',localities:['Baner'],gender:'female',budget:12000,
  preferredRoomTypes:['Private room'],occupancyPreference:'single',personalLifestyle:{version:1,answers:habits}};
const room={city:'Pune',locality:'Baner',monthlyRent:12000,preferredGender:'any',roomType:'Private room',
  occupancy:'single',isLiveInRoom:true,householdLifestyle:{answers:habits}};
const cases=[];
function review(kind,name,expectation,changes={},property={}){
  const a={...member,...changes},b=kind==='room'?{...room,...property}:member;
  const fit=kind==='room'?roomFit(a,b):teamUpFit(a,b);
  if(kind==='team')assert.equal(fit.score,teamUpFit(b,a).score,name);
  const projected=kind==='room'?resolveCanonicalRoomCompatibility(a,{...b,viewerCompatibility:{...fit,seekerFingerprint:canonicalSeekerFingerprint(a)}}):null;
  if (kind === 'room' && expectation === 'avoid') assert.ok((fit.score ?? fit.partialScore ?? 0) < 70,name);
  if (expectation === 'incomplete') assert.equal(fit.score,null,name);
  if (['avoid','incomplete'].includes(expectation) || name === 'Conflicting preferences') assert.equal(fit.meetsRequirements,false,name);
  if (expectation === 'include') assert.equal(fit.meetsRequirements,true,name);
  if (kind === 'room') assert.equal(projected.calibrated ? projected.score : null,fit.score,name);
  if (kind === 'team') assert.equal(fit.meetsRequirements,teamUpFit(b,a).meetsRequirements,name);
  cases.push({kind,name,expectation,meetsRequirements:fit.meetsRequirements,score:fit.score,missing:fit.missingFactors,conflicts:fit.conflicts,
    card:projected?.calibrated?projected.score:null,weights:fit.factors.map(f=>[f.key,f.weight,f.points])});
}
for(const kind of ['team','room']){
  review(kind,'All relevant inputs aligned','include');
  review(kind,'Missing budget','incomplete',{budget:0});
  review(kind,'Missing city','incomplete',{city:''});
  review(kind,'Missing occupancy','incomplete',{occupancyPreference:''});
  review(kind,'Missing room type','incomplete',{preferredRoomTypes:[]});
  review(kind,'Four comparisons','incomplete',{personalLifestyle:{version:1,answers:{...habits,guests:''}}});
  review(kind,'No comparisons','incomplete',{personalLifestyle:null});
  review(kind,'Different cities','avoid',{city:'Delhi',localities:['Dwarka']});
  review(kind,'Different localities','review',{localities:['Kothrud']});
  review(kind,'Conflicting preferences','review',{preferredRoomTypes:['Shared room'],occupancyPreference:'double'});
  review(kind,'Five lifestyle disagreements','review',{personalLifestyle:{version:1,answers:{diet:'non_veg',smoking:'regular',sleep:'late',cleanliness:'relaxed',guests:'often'}}});
  for(const budget of [6000,8999,9000,10199,10200,11999,12001])review(kind,'Budget '+budget,kind==='room'&&budget<12000?'avoid':'review',{budget});
}
review('room','Listing restriction conflict','avoid',{}, {preferredGender:'male'});
review('room','Explicit smoke-free conflict','avoid',{personalLifestyle:{version:1,answers:{...habits,smoking:'regular'}}},{houseRules:['no smoking']});
review('room','Nonresident without lifestyle','include',{personalLifestyle:null},{isLiveInRoom:false,householdLifestyle:null});
review('room','Nonresident with one satisfied rule','review',{}, {isLiveInRoom:false,householdLifestyle:null,houseRules:['no smoking']});
review('room','Unknown pet ownership, no pets rule','incomplete',{}, {houseRules:['no pets']});
review('room','Missing host preferences','incomplete',{preferredRoomTypes:[],occupancyPreference:'',preferencesComplete:true},{preferredGender:'',isLiveInRoom:true,householdLifestyle:null});
const thresholds=[60,70,75,80,85,90,95,100].map(min=>{
  const group=label=>cases.filter(c=>c.expectation===label&&c.score!==null&&c.score>=min).length;
  return {min,incomplete:group('incomplete'),avoid:group('avoid'),include:group('include'),review:group('review')};
});
fs.mkdirSync('docs/verification',{recursive:true});
fs.writeFileSync('docs/verification/fit.json',JSON.stringify({thresholds,cases},null,2)+'\n');
console.table(thresholds);
console.table(cases.map(({kind,name,score,card})=>({kind,name,score,card})));
