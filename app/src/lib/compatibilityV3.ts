/** Shared, pure evidence model. Private answers never belong in its output. */
export const FIT_VERSION = 'canonical-v3.4-habits';
export type FitKind = 'room' | 'team_up';
export interface FitFactor {
  key: string; label: string; weight: number; points: number;
  known: boolean; explanation: string;
  evidenceWeight?: number; missingEvidence?: string[];
}
export interface FitResult {
  kind: FitKind; meetsRequirements: boolean; score: number | null; factors: FitFactor[];
  partialScore?: number | null; knownPoints?: number; knownWeight?: number;
  missingFactors: string[]; conflicts: string[]; coverage: number;
  engineVersion: string; sourceRevision: string; reasons: string[]; caveats: string[];
}
type RecordLike = Record<string, any>;
const norm = (v: unknown) => typeof v === 'string' ? v.trim().toLowerCase() : '';
const positive = (v: unknown) => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0;
const v2=(p:RecordLike)=>p.preferencesV2?.schemaVersion===2;
// A partially migrated account can have a v2 envelope but only a legacy
// budget entry. Never override an explicit skip, clear or not-applicable.
function answer(p: RecordLike, key: string): any {
  const answers = p.preferencesV2?.answers || {};
  if (Object.hasOwn(answers, key)) return answers[key]?.state === 'answered' ? answers[key].value : undefined;
  const housing = p.housingPreferences || {};
  switch (key) {
    case 'search.cities': return housing.preferredCities;
    case 'search.localities': return housing.preferredLocalities;
    case 'search.roomTypes': return p.preferredRoomTypes ?? housing.preferredRoomTypes;
    case 'search.occupancy': return p.occupancyPreference ?? housing.occupancyPreference;
    case 'search.budgetMax':
      if (Object.hasOwn(answers, 'budget')) return answers.budget?.state === 'answered' ? answers.budget.value?.max : undefined;
      return housing.budgetMax ?? p.budgetMax ?? p.budget;
  }
  if (key.startsWith('personal.')) {
    const name = key.slice(9);
    const alias = habitAliases[name];
    if (alias && Object.hasOwn(answers, 'personal.' + alias)) return answer(p, 'personal.' + alias);
    if (p.personalLifestyle?.version === 1) return habitValue(p.personalLifestyle.answers || {}, name);
  }
  return undefined;
}
const CITY_ALIASES: Record<string, string> = {
  bangalore: 'bengaluru',
  bombay: 'mumbai',
  madras: 'chennai',
  calcutta: 'kolkata',
  poona: 'pune',
  cochin: 'kochi',
  trivandrum: 'thiruvananthapuram',
  gurgaon: 'gurugram',
  'new delhi': 'delhi',
};
const normalizeCity = (value: unknown) => {
  const c = norm(value);
  return CITY_ALIASES[c] || c;
};
const normRoomType = (value: unknown) => {
  const t = norm(value);
  return t === 'full flat' ? 'entire flat' : t;
};
const searchCities = (p: RecordLike): string[] => {
  const declared = v2(p) ? answer(p, 'search.cities') : p.housingPreferences?.preferredCities;
  const values = Array.isArray(declared) ? declared : [];
  return [...new Set((values.length || v2(p) ? values : [p.city]).map(normalizeCity).filter(Boolean))];
};
const areas = (p: RecordLike): string[] => {
  const values = v2(p) ? answer(p,'search.localities') : p.housingPreferences?.preferredLocalities || p.localities;
  return Array.isArray(values) ? values.map(norm).filter(Boolean) : [];
};
const budget = (p: RecordLike) => positive(v2(p)?answer(p,'search.budgetMax'):p.housingPreferences?.budgetMax || p.budgetMax || p.budget);
const types = (p: RecordLike): string[] => {const value=v2(p)?answer(p,'search.roomTypes'):p.preferredRoomTypes ?? p.housingPreferences?.preferredRoomTypes;return Array.isArray(value)?value.map(normRoomType).filter(Boolean):[];};
const occupancy = (p: RecordLike) => norm(v2(p)?answer(p,'search.occupancy')==='any'?'':answer(p,'search.occupancy'):p.occupancyPreference || p.preferredOccupancy || p.occupancy);
const noPreference = (p: RecordLike, key: string) => v2(p) && answer(p, key) === 'any';

// Accept historic field names only inside explicitly confirmed answer sets.
const habitAliases: Record<string, string> = { smoking: 'smoke', cleanliness: 'clean' };
const habitLabels: Record<string, Record<string, string>> = {
  diet: { vegetarian: 'veg', 'non-vegetarian': 'non_veg', eggetarian: 'egg' },
  smoking: { 'non-smoker': 'never', 'outside only': 'outside', smoker: 'regular' },
  sleep: { 'early riser': 'early', 'night owl': 'late', before_10: 'early', after_12: 'late' },
  cleanliness: { 'very tidy': 'high', tidy: 'regular', 'neat & regular': 'regular' },
};
function habitValue(source: RecordLike, key: string) {
  const raw = norm(source[key] ?? (habitAliases[key] ? source[habitAliases[key]] : undefined));
  const labels = habitLabels[key];
  return labels && Object.hasOwn(labels, raw) ? labels[raw] : raw;
}
const HABIT_KEYS = ['diet', 'smoking', 'drinking', 'sleep', 'cleanliness', 'privacy', 'guests', 'workFromHome', 'petsOwnership', 'noise'] as const;

/** Unproven legacy quiz data remains stored, but cannot assert personal habits. */
export function confirmedHabits(p: RecordLike = {}): Record<string, string> {
  const source = v2(p)
    ? Object.fromEntries(HABIT_KEYS.map(key => [key, answer(p, 'personal.' + key)]))
    : p.personalLifestyle?.version === 1
      ? p.personalLifestyle.answers
      : null;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
  const result: Record<string, string> = {};
  for (const key of HABIT_KEYS) {
    const value = habitValue(source, key);
    if (value) result[key] = value;
  }
  return result;
}
function revision(p: RecordLike): string {
  const v = p.updatedAt;
  return JSON.stringify([p.preferencesV2?.revision ?? p.revision ?? null,
    typeof v?.seconds === 'number' ? [v.seconds, v.nanoseconds ?? 0] : v?.toMillis?.() ?? v ?? null]);
}
function finish(kind: FitKind, factors: FitFactor[], conflicts: string[], inputs: RecordLike[], nonResidentWeightPool = 0): FitResult {
  const missingFactors = factors.flatMap(f => f.missingEvidence || (!f.known ? [f.label] : []));
  const known = factors.filter(f => f.known);
  const knownPoints = known.reduce((n, f) => n + f.points, 0);
  const knownWeight = known.reduce((n, f) => n + (f.evidenceWeight ?? f.weight), 0);
  let score = nonResidentWeightPool > 0 && known.length >= 3
    ? Math.round((knownPoints / nonResidentWeightPool) * 100)
    : Math.round(knownPoints);
  if (conflicts.includes('Different cities')) score = Math.min(60, Math.round(score * .6));
  if (conflicts.includes('Listing gender requirement differs')) score = Math.min(40, score);
  const finalScore = !missingFactors.length ? Math.max(0, Math.min(100, score)) : null;
  let partialScore: number | null = null;
  if (finalScore === null && knownWeight >= 50) {
    let est = Math.round((knownPoints / knownWeight) * 100);
    if (conflicts.includes('Different cities')) est = Math.min(60, Math.round(est * .6));
    if (conflicts.includes('Listing gender requirement differs')) est = Math.min(40, est);
    partialScore = Math.max(0, Math.min(100, est));
  }
  return {
    kind, meetsRequirements: !missingFactors.length && !conflicts.length,
    score: finalScore, partialScore, knownPoints: Math.round(knownPoints), knownWeight, factors, conflicts,
    coverage: knownWeight,
    missingFactors,
    engineVersion: FIT_VERSION, sourceRevision: inputs.map(revision).join(':'),
    reasons: known.filter(f => f.points > 0).map(f => f.explanation),
    caveats: [...conflicts, ...factors.filter(f => !f.known).map(f => `${f.label}: not enough information`)],
  };
}
export function roomFit(seeker: RecordLike = {}, listing: RecordLike = {}): FitResult {
  const rent = positive(listing.rentAmount || listing.partnerShare || listing.monthlyRent || listing.totalRent || listing.rent);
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
  const missingRules: string[] = [];
  const comparedKeys = new Set<string>();
  const compare = (key: string, requiredRule: boolean, ans: string | undefined, expected: string, conflict: string) => {
    if (!requiredRule) return;
    if (!ans) { missingRules.push(key); return; }
    comparedKeys.add(key);
    comparisons.push(ans === expected);
    if (ans !== expected) conflicts.push(conflict);
  };
  compare('diet', rules.some((r: string) => ['vegetarian', 'veg only', 'vegetarian only'].includes(r)), habits.diet, 'veg', 'Diet conflicts with kitchen rules');
  compare('smoking', rules.some((r: string) => ['non-smoker', 'no smoking', 'smoke-free'].includes(r)), habits.smoking, 'never', 'Smoking conflicts with house rules');
  // Legacy "pets" meant pet-friendliness. Only explicit ownership can be
  // compared with a no-pets household requirement.
  const ownership = v2(seeker) ? answer(seeker,'personal.petsOwnership') : seeker.personalLifestyle?.version === 1 ? seeker.personalLifestyle.answers?.petsOwnership : undefined;
  const hasExplicitOwnership = ['none', 'has_pets'].includes(ownership);
  compare('pets', rules.includes('no pets') || (listing.isLiveInRoom !== false && ['no_pets','none'].includes(norm(listing.householdLifestyle?.pets ?? listing.householdLifestyle?.answers?.pets))), hasExplicitOwnership ? ownership : undefined, 'none', 'Pets conflict with house rules');
  const household = listing.isLiveInRoom === false ? {} : listing.householdLifestyle?.answers || {};
  for (const key of ['diet', 'smoking', 'sleep', 'cleanliness', 'guests']) {
    if (!comparedKeys.has(key) && habits[key] && habitValue(household, key)) {
      comparedKeys.add(key);
      comparisons.push(habits[key] === habitValue(household, key));
    }
  }
  if (!comparedKeys.has('pets') && hasExplicitOwnership && norm(household.pets)) {
    const hp = norm(household.pets);
    if (hp === 'no_pets' || hp === 'none') {
      comparisons.push(ownership === 'none');
      if (ownership !== 'none') conflicts.push('Pets conflict with house rules');
    } else if (hp === 'pet_friendly' || hp === 'has_pets') {
      comparisons.push(true);
    }
  }
  const roomType = normRoomType(listing.roomType), preferred = types(seeker);
  const anyType=noPreference(seeker,'search.roomTypes')||preferred.includes('any'),anyOccupancy=noPreference(seeker,'search.occupancy')||occupancy(seeker)==='any';
  const typeKnown = !!roomType && (preferred.length > 0||anyType), occupancyKnown = (!!occupancy(seeker)||anyOccupancy) && !!occupancy(listing);
  const budgetKnown = !!b && !!rent;
  const eligibilityKnown = (!!required && !!mine) || ['any', 'co-ed', 'coed'].includes(gender);
  if (budgetKnown && rent > b) conflicts.push('Rent exceeds budget');
  if (typeKnown && !anyType && !preferred.includes(roomType)) conflicts.push('Different room type');
  if (occupancyKnown && !anyOccupancy && occupancy(seeker) !== occupancy(listing)) conflicts.push('Different occupancy');
  const nonResident = listing.isLiveInRoom === false;
  const factors: FitFactor[] = [
    { key: 'budget', label: 'Budget', weight: 25, known: budgetKnown, points: budgetKnown ? (b >= rent ? 25 : b >= rent * .85 ? 20 : b >= rent * .75 ? 12 : 0) : 0, explanation: !budgetKnown ? 'Budget not fully specified' : (b >= rent ? 'Rent fits your budget' : 'Rent exceeds your budget') },
    { key: 'location', label: 'Location', weight: 20, known: locationKnown, points: sameCity ? (areas(seeker).includes(norm(listing.locality)) ? 20 : 14) : 0, explanation: !locationKnown ? 'Location not fully specified' : (sameCity ? 'Same target city' : 'Different target cities') },
    { key: 'eligibility', label: 'Gender match', weight: 20, known: eligibilityKnown, points: eligibilityKnown && (['any', 'co-ed', 'coed'].includes(gender) || (required && mine === required)) ? 20 : 0, explanation: !eligibilityKnown ? 'Gender preference not added yet' : (required && mine && mine !== required ? 'Different gender preference' : 'Gender preference matches') },
    { key: 'household', label: 'Household lifestyle', weight: 20, known: comparisons.length >= 5, missingEvidence: comparisons.length >= 5 ? [] : [`${5 - comparisons.length} more living habit${5 - comparisons.length === 1 ? '' : 's'} needed`], points: comparisons.length >= 5 ? 20 * comparisons.filter(Boolean).length / comparisons.length : 0, explanation: 'Confirmed habits compared with this household' },
    { key: 'preferences', label: 'Room and occupancy', weight: 15, known: typeKnown || occupancyKnown, evidenceWeight: (typeKnown ? 8 : 0) + (occupancyKnown ? 7 : 0), missingEvidence: [...(!typeKnown ? ['Room preferences'] : []), ...(!occupancyKnown ? ['Occupancy preferences'] : [])], points: (typeKnown && (anyType||preferred.includes(roomType)) ? 8 : 0) + (occupancyKnown && (anyOccupancy||occupancy(seeker) === occupancy(listing)) ? 7 : 0), explanation: 'Room and occupancy preferences compared' },
  ];
  if (missingRules.length) factors[2].missingEvidence = [...(!eligibilityKnown ? ['Declared eligibility'] : []), ...missingRules];
  return finish('room', nonResident ? factors.filter(f => f.key !== 'household') : factors, conflicts, [seeker, listing], nonResident ? 80 : 0);
}
export function teamUpFit(a: RecordLike = {}, b: RecordLike = {}): FitResult {
  const ac = searchCities(a), bc = searchCities(b), ab = budget(a), bb = budget(b);
  const locationKnown = ac.length > 0 && bc.length > 0, sameCity = ac.some(value => bc.includes(value));
  const aq = confirmedHabits(a), bq = confirmedHabits(b);
  const keys = Object.keys(aq).filter(k => k !== 'petsOwnership' && bq[k]);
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
  // Include petsOwnership vs desired.pets if both sides have explicit signals
  const ownA = norm(v2(a)?answer(a,'personal.petsOwnership'):aq.petsOwnership), ownB = norm(v2(b)?answer(b,'personal.petsOwnership'):bq.petsOwnership);
  const desPetsA = norm(v2(a)?answer(a,'desired.pets'):a.desiredRoommatePreferences?.pets), desPetsB = norm(v2(b)?answer(b,'desired.pets'):b.desiredRoommatePreferences?.pets);
  const petMatches = (desired: string, owner: string) => {
    if (!desired || !owner) return null;
    if (desired === 'any') return 1;
    if (desired === 'accepts') return 1;
    return Number(owner === 'none');
  };
  const petDirs = [petMatches(desPetsA, ownB), petMatches(desPetsB, ownA)].filter(v => v !== null) as number[];
  if (petDirs.length > 0) {
    comparisons.push(petDirs.reduce((n, v) => n + v, 0) / petDirs.length);
  }
  const lifestyleCount = comparisons.length;
  const sameArea = sameCity && areas(a).some(l => areas(b).includes(l));
  const budgetRatio = ab && bb ? Math.min(ab, bb) / Math.max(ab, bb) : 0;
  const lifestyleRatio = lifestyleCount > 0 ? comparisons.reduce((n, v) => n + v, 0) / lifestyleCount : 0;
  return finish('team_up', [
    { key: 'location', label: 'Location', weight: 25, known: locationKnown, points: sameCity ? 15 + (sameArea ? 10 : 0) : 0, explanation: !locationKnown ? 'Target cities not fully specified' : (sameArea ? 'Same area' : sameCity ? 'Same city' : 'Different cities') },
    { key: 'budget', label: 'Budget', weight: 25, known: !!ab && !!bb, points: ab && bb ? 25 * budgetRatio : 0, explanation: !(ab && bb) ? 'Budgets not fully specified' : (budgetRatio >= 0.85 ? 'Similar budget' : budgetRatio >= 0.6 ? 'Close budget' : 'Different budgets') },
    { key: 'lifestyle', label: 'Lifestyle', weight: 30, known: lifestyleCount >= 5, points: lifestyleCount >= 5 ? 30 * lifestyleRatio : 0, explanation: lifestyleCount < 5 ? 'Add habits to compare lifestyle' : (lifestyleRatio >= 0.8 ? 'Habits align' : lifestyleRatio >= 0.5 ? 'Partially similar habits' : 'Different habits') },
    { key: 'room', label: 'Room preferences', weight: 10, known: roomKnown, points: roomAgrees ? 10 : 0, explanation: !roomKnown ? 'Room preferences not fully specified' : (roomAgrees ? 'Room preferences overlap' : 'Different room preferences') },
    { key: 'occupancy', label: 'Occupancy', weight: 10, known: occupancyKnown, points: occupancyAgrees ? 10 : 0, explanation: !occupancyKnown ? 'Occupancy preferences not fully specified' : (occupancyAgrees ? 'Occupancy preferences align' : 'Different occupancy preferences') },
  ], [...(locationKnown && !sameCity ? ['Different cities'] : []), ...(roomKnown && !roomAgrees ? ['Different room types'] : []), ...(occupancyKnown && !occupancyAgrees ? ['Different occupancy'] : [])], [a, b].sort((x,y) => revision(x).localeCompare(revision(y))));
}
