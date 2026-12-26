import { cities } from './staticData';

export type PreferenceAnswer<T = unknown> = { state: 'unanswered' } | { state: 'answered'; value: T } | { state: 'skipped'; skippedAt?: number } | { state: 'not_applicable' };
export type PreferenceDomain = 'search' | 'personal' | 'desired';
export type PreferenceField = { key: string; label: string; domain: PreferenceDomain; type: 'choice' | 'choices' | 'money' | 'date' | 'locations' | 'months'; options?: string[]; any?: boolean };
export const PREFERENCE_VERSION = 2;
export const preferenceFields: PreferenceField[] = [
  { key: 'search.cities', label: 'Search cities', domain: 'search', type: 'choices', options: [...cities] },
  { key: 'search.localities', label: 'Search localities', domain: 'search', type: 'locations' },
  { key: 'search.budgetMin', label: 'Minimum monthly budget', domain: 'search', type: 'money' },
  { key: 'search.budgetMax', label: 'Maximum monthly budget', domain: 'search', type: 'money' },
  { key: 'search.moveIn', label: 'Move-in date', domain: 'search', type: 'date' },
  { key: 'search.roomTypes', label: 'Room preferences', domain: 'search', type: 'choices', options: ['Private room', 'Shared room', 'Entire flat', 'PG / Coliving'], any: true },
  { key: 'search.occupancy', label: 'Preferred occupancy', domain: 'search', type: 'choice', options: ['single', 'shared'], any: true },
  { key: 'search.furnishing', label: 'Furnishing preferences', domain: 'search', type: 'choices', options: ['Furnished', 'Semi-furnished', 'Unfurnished'], any: true },
  { key: 'search.amenities', label: 'Desired amenities', domain: 'search', type: 'locations', any: true },
  { key: 'search.leaseMonths', label: 'Preferred lease length in months', domain: 'search', type: 'months', any: true },
  ...(['diet','smoking','drinking','sleep','cleanliness','privacy','guests','workFromHome','petsOwnership','noise'] as const).map(key => ({ key: 'personal.' + key, label: ({ diet:'Diet',smoking:'Smoking',drinking:'Drinking',sleep:'Sleep',cleanliness:'Cleanliness',privacy:'Privacy',guests:'Guests',workFromHome:'Work from home',petsOwnership:'Pet ownership',noise:'Noise tolerance' })[key], domain: 'personal' as const, type:'choice' as const, options: ({ diet:['veg','non_veg','egg','flexible'],smoking:['never','outside','regular'],drinking:['never','occasionally','regularly'],sleep:['early','late','flexible'],cleanliness:['high','regular','relaxed'],privacy:['low','moderate','high'],guests:['often','sometimes','rarely'],workFromHome:['never','hybrid','daily'],petsOwnership:['none','has_pets'],noise:['low','moderate','high'] })[key] })),
  ...(['diet','smoking','drinking','sleep','cleanliness','privacy','guests','workFromHome','pets','noise'] as const).map(key => ({ key: 'desired.' + key, label: 'Roommate ' + key.replace(/([A-Z])/g,' $1').toLowerCase(), domain:'desired' as const, type:'choice' as const, any:true, options: ({ diet:['veg','non_veg','egg','flexible'],smoking:['never','outside','regular'],drinking:['never','occasionally','regularly'],sleep:['early','late','flexible'],cleanliness:['high','regular','relaxed'],privacy:['low','moderate','high'],guests:['often','sometimes','rarely'],workFromHome:['never','hybrid','daily'],pets:['accepts','not_accepts','allergy'],noise:['low','moderate','high'] })[key] })),
  { key: 'desired.gender', label: 'Preferred roommate gender', domain: 'desired', type: 'choice', options: ['female', 'male'], any: true },
];
export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value && Number(value.slice(0,4)) >= 1900;
}
export function validatePreferencePatch(patch: unknown, intents: string[], now: number): Record<string, PreferenceAnswer> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || Object.keys(patch).length > preferenceFields.length) throw Error('Choose a valid preference patch.');
  const result: Record<string,PreferenceAnswer> = {};
  for (const [key, raw] of Object.entries(patch)) {
    const f=preferenceFields.find(f=>f.key===key), a=raw as any;
    if (!f || !a || typeof a!=='object' || Array.isArray(a) || !['unanswered','answered','skipped','not_applicable'].includes(a.state) || Object.keys(a).some(k=>!['state','value','skippedAt'].includes(k))) throw Error('Refresh NestMate before saving these preferences.');
    if (a.state === 'not_applicable' && !(f.domain==='search' && !intents.some(i=>['find_room','team_up'].includes(i)))) throw Error('This preference is applicable. Answer it or skip it.');
    if (a.state !== 'answered') { result[key]=a.state==='skipped'?{state:'skipped',skippedAt:now}:{state:a.state}; continue; }
    let v=a.value;
    if (v==='any' && f.any) { result[key]={state:'answered',value:'any'};continue; }
    if (f.type==='money' || f.type==='months') { if (typeof v!=='number'||!Number.isFinite(v)||(f.key==='search.budgetMax'?v<=0:v<0)||v>100000000 || f.type==='months'&&(!Number.isInteger(v)||v<1||v>60)) throw Error('Check '+f.label+'.'); }
    else if (f.type==='date') { if (!isCalendarDay(v)) throw Error('Choose a real calendar date.'); }
    else if (f.type==='choice') { if (typeof v!=='string'||!f.options?.includes(v)) throw Error('Check '+f.label+'.'); }
    else { if (!Array.isArray(v)||v.length>30||v.some((x:unknown)=>typeof x!=='string'||!x.trim()||x.length>128||f.options&&!f.options.includes(x))) throw Error('Check '+f.label+'.'); v=[...new Set(v.map((x:string)=>x.trim()))]; if (!v.length) throw Error('Choose a value or mark this unanswered.'); }
    result[key]={state:'answered',value:v};
  }
  return result;
}
export function preferenceAnswers(profile: any): Record<string,PreferenceAnswer> {
  const explicit = profile?.preferencesV2?.schemaVersion === 2 ? profile.preferencesV2.answers || {} : {};
  const legacyBudget = explicit.budget;

  const out: Record<string,PreferenceAnswer>={}, p=profile||{}, h=p.housingPreferences||{};
  const set=(key:string,v:unknown)=>{if(v!==undefined&&v!==null&&v!==''&&v!==0&&(!Array.isArray(v)||v.length))out[key]={state:'answered',value:v};};
  const roomTypes = p.preferredRoomTypes ?? h.preferredRoomTypes;
  const normalizedRoomTypes = Array.isArray(roomTypes) ? roomTypes.map((t: unknown) => t === 'Full flat' ? 'Entire flat' : t) : roomTypes;
  set('search.cities',h.preferredCities);set('search.localities',h.preferredLocalities);set('search.budgetMin',h.budgetMin);set('search.budgetMax',legacyBudget ? (legacyBudget.state === 'answered' ? legacyBudget.value?.max : undefined) : h.budgetMax || p.budgetMax || p.budget);set('search.moveIn',h.moveInDate||p.moveInDate);set('search.roomTypes',normalizedRoomTypes);set('search.occupancy',p.occupancyPreference ?? h.occupancyPreference);
  const rawGenderPref = p.roommateGenderPreference || p.quizAnswers?.roommate_gender;
  const genderPrefRaw = typeof rawGenderPref === 'string' ? rawGenderPref.trim().toLowerCase() : '';
  if (['any', 'female', 'male'].includes(genderPrefRaw)) set('desired.gender', genderPrefRaw);
  // Only versioned explicit personal declarations are retained. Ambiguous pet
  // labels and unproven quiz origins must be reconfirmed, never guessed.
  if(p.personalLifestyle?.version===1) for(const [key,v] of Object.entries(p.personalLifestyle.answers||{})) if(!['pets','smoke','clean'].includes(key))set('personal.'+key,v);
  for (const [alias, key] of [['smoke','smoking'], ['clean','cleanliness']]) {
    const old = explicit['personal.' + alias];
    if (old) out['personal.' + key] = old;
    else if (p.personalLifestyle?.version === 1 && !out['personal.' + key]) set('personal.' + key, p.personalLifestyle.answers?.[alias]);
  }
  for(const [key,v] of Object.entries(p.desiredRoommatePreferences||{})) set('desired.'+key,v);
  const valid:Record<string,PreferenceAnswer>={};for(const [key,value]of Object.entries(out)){try{Object.assign(valid,validatePreferencePatch({[key]:value},h.activeIntents||[],Date.now()));}catch{/* Preserve ambiguous legacy values on the source, not as confirmed evidence. */}}
  for (const field of preferenceFields) {
    if (Object.hasOwn(explicit, field.key)) valid[field.key] = explicit[field.key];
  }
  return valid;
}
export const answerValue=(answers:Record<string,PreferenceAnswer>,key:string):any=>answers[key]?.state==='answered'?(answers[key] as {state:'answered';value:unknown}).value:undefined;
export function preferenceCompleteness(answers:Record<string,PreferenceAnswer>, intents:string[]) {
  const applicable=preferenceFields.filter(f=>f.domain!=='search'||intents.some(i=>['find_room','team_up'].includes(i)));
  const answered=applicable.filter(f=>answers[f.key]?.state==='answered').length;
  return { answered, applicable:applicable.length, missing:applicable.filter(f=>!answers[f.key]||answers[f.key].state==='unanswered').map(f=>f.key), complete:applicable.length>0&&answered===applicable.length };
}
export function preferenceMirrors(answers:Record<string,PreferenceAnswer>, previous:any) {
  const value=(key:string,fallback:any)=>answerValue(answers,key)??fallback;
  const habits:Record<string,string>={},desired:Record<string,string>={};
  for(const f of preferenceFields){const v=answerValue(answers,f.key);if(typeof v==='string'){if(f.domain==='personal'&&v!=='any')habits[f.key.split('.')[1]]=v;if(f.domain==='desired')desired[f.key.split('.')[1]]=v;}}
  const genderDesired = answerValue(answers, 'desired.gender');
  const genderMirror = genderDesired === 'female' ? 'Female' : genderDesired === 'male' ? 'Male' : genderDesired === 'any' ? 'Any' : undefined;
  return {housingPreferences:{...previous.housingPreferences,preferredCities:value('search.cities',[]),preferredLocalities:value('search.localities',[]),budgetMin:value('search.budgetMin',0),budgetMax:value('search.budgetMax',0),moveInDate:value('search.moveIn','')},budget:value('search.budgetMax',0),budgetMin:value('search.budgetMin',0),moveInDate:value('search.moveIn',''),preferredRoomTypes:value('search.roomTypes',[])==='any'?[]:value('search.roomTypes',[]),occupancyPreference:value('search.occupancy','')==='any'?'':value('search.occupancy',''),...(genderMirror?{roommateGenderPreference:genderMirror}:{}),personalLifestyle:{version:1,answers:habits},desiredRoommatePreferences:desired};
}
