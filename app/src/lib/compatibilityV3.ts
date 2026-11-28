/** Shared, pure evidence model. Private answers never belong in its output. */
export const FIT_VERSION = 'canonical-v3.2-evidence';
export type FitKind = 'room' | 'team_up';
export interface FitFactor {
  key: string; label: string; weight: number; points: number;
  known: boolean; explanation: string;
  evidenceWeight?: number; missingEvidence?: string[];
}
export interface FitResult {
  kind: FitKind; score: number | null; factors: FitFactor[];
  missingFactors: string[]; conflicts: string[]; coverage: number;
  engineVersion: string; sourceRevision: string; reasons: string[]; caveats: string[];
}
type RecordLike = Record<string, any>;
const norm = (v: unknown) => typeof v === 'string' ? v.trim().toLowerCase() : '';
const positive = (v: unknown) => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0;
const v2=(p:RecordLike)=>p.preferencesV2?.schemaVersion===2;
const answer=(p:RecordLike,key:string)=>p.preferencesV2?.answers?.[key]?.state==='answered'?p.preferencesV2.answers[key].value:undefined;
const normalizeCity = (value: unknown) => norm(value).replace(/^bangalore$/, 'bengaluru').replace(/^madras$/, 'chennai');
const searchCities = (p: RecordLike): string[] => {
  const declared = v2(p) ? answer(p, 'search.cities') : p.housingPreferences?.preferredCities;
  const values = Array.isArray(declared) ? declared : [];
  return [...new Set((values.length || v2(p) ? values : [p.city]).map(normalizeCity).filter(Boolean))];
};
const areas = (p: RecordLike): string[] => (v2(p)?answer(p,'search.localities')||[]:p.housingPreferences?.preferredLocalities || p.localities || []).map(norm);
const budget = (p: RecordLike) => positive(v2(p)?answer(p,'search.budgetMax'):p.housingPreferences?.budgetMax || p.budgetMax || p.budget);
const types = (p: RecordLike): string[] => {const value=v2(p)?answer(p,'search.roomTypes'):p.preferredRoomTypes;return Array.isArray(value)?value.map(norm):[];};
const occupancy = (p: RecordLike) => norm(v2(p)?answer(p,'search.occupancy')==='any'?'':answer(p,'search.occupancy'):p.occupancyPreference || p.preferredOccupancy || p.occupancy);
const noPreference=(p:RecordLike,key:string)=>p.preferencesV2?.answers?.[key]?.state==='answered'&&p.preferencesV2.answers[key].value==='any';

/** Unproven legacy quiz data remains stored, but cannot assert personal habits. */
export function confirmedHabits(p: RecordLike = {}): Record<string, string> {
  const source = v2(p) ? Object.fromEntries(['diet','smoking','sleep','cleanliness','guests'].map(key=>[key,answer(p,'personal.'+key)])) : p.personalLifestyle?.version === 1 ? p.personalLifestyle.answers : null;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
  const result: Record<string, string> = {};
  for (const key of ['diet', 'smoking', 'sleep', 'cleanliness', 'guests']) {
    if (norm(source[key])) result[key] = norm(source[key]);
  }
  return result;
}
function revision(p: RecordLike): string {
  const v = p.updatedAt;
  return JSON.stringify([p.preferencesV2?.revision ?? p.revision ?? null,
    typeof v?.seconds === 'number' ? [v.seconds, v.nanoseconds ?? 0] : v?.toMillis?.() ?? v ?? null]);
}
function finish(kind: FitKind, factors: FitFactor[], conflicts: string[], inputs: RecordLike[]): FitResult {
  const known = factors.filter(f => f.known);
  let score = Math.round(known.reduce((n, f) => n + f.points, 0));
  if (conflicts.includes('Different cities')) score = Math.min(60, Math.round(score * .6));
  if (conflicts.includes('Listing gender requirement differs')) score = Math.min(40, score);
  return {
    kind, score: known.length >= 3 ? score : null, factors, conflicts,
    coverage: known.reduce((n, f) => n + (f.evidenceWeight ?? f.weight), 0),
    missingFactors: factors.flatMap(f => f.missingEvidence || (!f.known ? [f.label] : [])),
    engineVersion: FIT_VERSION, sourceRevision: inputs.map(revision).join(':'),
    reasons: known.filter(f => f.points > 0).map(f => f.explanation),
    caveats: [...conflicts, ...factors.filter(f => !f.known).map(f => `${f.label}: not enough information`)],
  };
}
export function roomFit(seeker: RecordLike = {}, listing: RecordLike = {}): FitResult {
  const rent = positive(listing.rentAmount || listing.partnerShare || listing.monthlyRent || listing.totalRent);
  const b = budget(seeker), cities = searchCities(seeker), bCity = normalizeCity(listing.city);
  const locationKnown = cities.length > 0 && !!bCity, sameCity = cities.includes(bCity);
  const gender = norm(listing.preferredGender || listing.genderPreference), mine = norm(seeker.gender);
  const required = ['female', 'male'].includes(gender) ? gender : '';
  const conflicts: string[] = [];
  if (locationKnown && !sameCity) conflicts.push('Different cities');
  if (required && mine && required !== mine) conflicts.push('Listing gender requirement differs');
  const habits = confirmedHabits(seeker);
  const rules = Array.isArray(listing.houseRules) ? listing.houseRules.map(norm) : [];
  const comparisons: boolean[] = [];
  const compare = (requiredRule: boolean, answer: string | undefined, expected: string, conflict: string) => {
    if (!requiredRule || !answer) return;
    comparisons.push(answer === expected);
    if (answer !== expected) conflicts.push(conflict);
  };
  compare(rules.some((r: string) => ['vegetarian', 'veg only', 'vegetarian only'].includes(r)), habits.diet, 'veg', 'Diet conflicts with kitchen rules');
  compare(rules.some((r: string) => ['non-smoker', 'no smoking', 'smoke-free'].includes(r)), habits.smoking, 'never', 'Smoking conflicts with house rules');
  // Legacy "pets" meant pet-friendliness. Only explicit ownership can be
  // compared with a no-pets household requirement.
  const ownership = v2(seeker) ? answer(seeker,'personal.petsOwnership') : seeker.personalLifestyle?.version === 1 ? seeker.personalLifestyle.answers?.petsOwnership : undefined;
  compare(rules.includes('no pets'), ['none', 'has_pets'].includes(ownership) ? ownership : undefined, 'none', 'Pets conflict with house rules');
  const household = listing.householdLifestyle?.answers || {};
  for (const key of ['sleep', 'cleanliness', 'guests']) if (habits[key] && norm(household[key])) comparisons.push(habits[key] === norm(household[key]));
  const roomType = norm(listing.roomType), preferred = types(seeker);
  const anyType=noPreference(seeker,'search.roomTypes'),anyOccupancy=noPreference(seeker,'search.occupancy');
  const typeKnown = !!roomType && (preferred.length > 0||anyType), occupancyKnown = (!!occupancy(seeker)||anyOccupancy) && !!occupancy(listing);
  const factors: FitFactor[] = [
    { key: 'budget', label: 'Budget', weight: 25, known: !!b && !!rent, points: b && rent ? (b >= rent ? 25 : b >= rent * .85 ? 20 : b >= rent * .75 ? 12 : 0) : 0, explanation: b >= rent ? 'Rent fits your budget' : 'Rent exceeds your budget' },
    { key: 'location', label: 'Location', weight: 20, known: locationKnown, points: sameCity ? (areas(seeker).includes(norm(listing.locality)) ? 20 : 14) : 0, explanation: sameCity ? 'Same target city' : 'Different target cities' },
    { key: 'eligibility', label: 'Declared eligibility', weight: 20, known: !!required && !!mine || ['any', 'co-ed', 'coed'].includes(gender), points: ['any', 'co-ed', 'coed'].includes(gender) || required && mine === required ? 20 : 0, explanation: required && mine && mine !== required ? 'Declared gender eligibility differs' : 'Meets declared gender eligibility' },
    { key: 'household', label: 'Household lifestyle', weight: 20, known: comparisons.length >= 5, points: comparisons.length >= 5 ? 20 * comparisons.filter(Boolean).length / comparisons.length : 0, explanation: 'Confirmed habits compared with this household' },
    { key: 'preferences', label: 'Room and occupancy', weight: 15, known: typeKnown || occupancyKnown, evidenceWeight: (typeKnown ? 8 : 0) + (occupancyKnown ? 7 : 0), missingEvidence: [...(!typeKnown ? ['Room preferences'] : []), ...(!occupancyKnown ? ['Occupancy preferences'] : [])], points: (typeKnown && (anyType||preferred.includes(roomType)) ? 8 : 0) + (occupancyKnown && (anyOccupancy||occupancy(seeker) === occupancy(listing)) ? 7 : 0), explanation: 'Room and occupancy preferences compared' },
  ];
  return finish('room', factors, conflicts, [seeker, listing]);
}
export function teamUpFit(a: RecordLike = {}, b: RecordLike = {}): FitResult {
  const ac = searchCities(a), bc = searchCities(b), ab = budget(a), bb = budget(b);
  const locationKnown = ac.length > 0 && bc.length > 0, sameCity = ac.some(value => bc.includes(value));
  const aq = confirmedHabits(a), bq = confirmedHabits(b), keys = Object.keys(aq).filter(k => bq[k]);
  const at = types(a), bt = types(b), ao = occupancy(a), bo = occupancy(b);
  const atAny=noPreference(a,'search.roomTypes'),btAny=noPreference(b,'search.roomTypes'),aoAny=noPreference(a,'search.occupancy'),boAny=noPreference(b,'search.occupancy');
  const roomKnown=(at.length>0||atAny)&&(bt.length>0||btAny),roomAgrees=roomKnown&&(atAny||btAny||at.some(t=>bt.includes(t)));
  const occupancyKnown=(!!ao||aoAny)&&(!!bo||boAny),occupancyAgrees=occupancyKnown&&(aoAny||boAny||ao===bo);
  const comparisons = keys.map(key => {
    const desiredA = norm(v2(a)?answer(a,'desired.'+key):a.desiredRoommatePreferences?.[key]), desiredB = norm(v2(b)?answer(b,'desired.'+key):b.desiredRoommatePreferences?.[key]);
    if (!desiredA && !desiredB) return aq[key] === bq[key] ? 1 : 0;
    const directions = [desiredA ? Number(desiredA === 'any'||desiredA === bq[key]) : null, desiredB ? Number(desiredB === 'any'||desiredB === aq[key]) : null].filter(v => v !== null) as number[];
    return directions.reduce((n, v) => n + v, 0) / directions.length;
  });
  return finish('team_up', [
    { key: 'location', label: 'Location', weight: 25, known: locationKnown, points: sameCity ? 15 + (areas(a).some(l => areas(b).includes(l)) ? 10 : 0) : 0, explanation: sameCity ? 'Same target city; locality overlap compared' : 'Different target cities' },
    { key: 'budget', label: 'Budget', weight: 25, known: !!ab && !!bb, points: ab && bb ? 25 * Math.min(ab, bb) / Math.max(ab, bb) : 0, explanation: 'Declared budgets compared' },
    { key: 'lifestyle', label: 'Lifestyle', weight: 30, known: keys.length >= 5, points: keys.length >= 5 ? 30 * comparisons.reduce((n, v) => n + v, 0) / keys.length : 0, explanation: 'Confirmed habits and declared roommate preferences compared in both directions' },
    { key: 'room', label: 'Room preferences', weight: 10, known: roomKnown, points: roomAgrees ? 10 : 0, explanation: roomAgrees ? 'Room preferences overlap' : 'Different room preferences' },
    { key: 'occupancy', label: 'Occupancy', weight: 10, known: occupancyKnown, points: occupancyAgrees ? 10 : 0, explanation: occupancyAgrees ? 'Occupancy preferences align' : 'Different occupancy preferences' },
  ], locationKnown && !sameCity ? ['Different cities'] : [], [a, b]);
}
