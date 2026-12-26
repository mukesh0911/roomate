/**
 * Pure matching helpers — safe to unit test without Firebase.
 * Kept free of relative imports so scripts/build-functions-shared.cjs can compile cleanly.
 */
const MATCHING_CITY_ALIASES = new Map<string, string>([
  ['bengaluru', 'bangalore'],
  ['bangalore', 'bengaluru'],
  ['mumbai', 'bombay'],
  ['bombay', 'mumbai'],
  ['chennai', 'madras'],
  ['madras', 'chennai'],
  ['kolkata', 'calcutta'],
  ['calcutta', 'kolkata'],
  ['pune', 'poona'],
  ['poona', 'pune'],
  ['kochi', 'cochin'],
  ['cochin', 'kochi'],
  ['thiruvananthapuram', 'trivandrum'],
  ['trivandrum', 'thiruvananthapuram'],
  ['gurgaon', 'gurugram'],
  ['gurugram', 'gurgaon'],
]);

function sameCityName(a: string, b: string): boolean {
  const na = a.toLowerCase().trim();
  const nb = b.toLowerCase().trim();
  if (!na || !nb) return false;
  return na === nb || MATCHING_CITY_ALIASES.get(na) === nb;
}

/**
 * Calculate dynamic compatibility score between two quiz answer maps.
 * Returns integer percentage (0-100%).
 */
export function calculateCompatibility(
  answersA: Record<string, string> = {},
  answersB: Record<string, string> = {},
  cityA?: string,
  cityB?: string
): number {
  const keysA = Object.keys(answersA || {});
  const keysB = Object.keys(answersB || {});

  // Quiz answer IDs are opaque string tokens (e.g. 'before_10', '10_to_12', 'veg', 'wfh').
  // They must ONLY be compared by exact string equality — never parsed as numbers.
  // parseInt('10_to_12') === 10 and parseInt('6_to_8') === 6, which gives a
  // false numeric diff score and completely wrong compatibility results.
  let score = 0;
  const commonKeys = keysA.filter(k => keysB.includes(k));

  if (commonKeys.length > 0) {
    // Score = fraction of shared questions where both users gave the exact same answer
    const matches = commonKeys.filter(k => answersA[k] === answersB[k]).length;
    score = Math.round((matches / commonKeys.length) * 100);
  }
  // If there are no common keys (one or both have no answers), score stays 0 — honest.

  // City Mismatch Adjustment:
  // If both cities are specified and they do NOT match (e.g. Chennai vs Hyderabad),
  // cap cross-city compatibility at 60% so users in Chennai are never misled by a 100% score for a Hyderabad profile.
  if (cityA && cityB) {
    const normA = cityA.toLowerCase().trim();
    const normB = cityB.toLowerCase().trim();
    if (normA && normB && !sameCityName(normA, normB)) {
      score = Math.min(60, Math.round(score * 0.6));
    }
  }

  return score;
}

/**
 * Truthful match explanation (Sprint 2C).
 *
 * Returns ONLY reasons supported by real data — never fabricated.
 * Used by the compatibility breakdown UI so users can see WHY a
 * candidate is a good match instead of a bare percentage.
 */
export interface MatchReasons {
  score: number;
  reasons: string[]; // positive, data-backed reasons
  caveats: string[]; // honest limitations (missing data etc.)
}

export function getMatchReasons(
  myAnswers: Record<string, string> = {},
  theirAnswers: Record<string, string> = {},
  opts: {
    myCity?: string;
    theirCity?: string;
    myBudget?: number;
    theirBudget?: number;
    sharedAnswerCount?: number;
  } = {}
): MatchReasons {
  const score = calculateCompatibility(
    myAnswers,
    theirAnswers,
    opts.myCity,
    opts.theirCity
  );
  const reasons: string[] = [];
  const caveats: string[] = [];

  // Location — only when both cities are known and equal
  if (opts.myCity && opts.theirCity) {
    if (sameCityName(opts.myCity, opts.theirCity)) {
      reasons.push(`Same city (${opts.myCity})`);
    } else {
      caveats.push("Different cities");
    }
  } else {
    caveats.push("Location not fully specified");
  }

  // Budget overlap — only when both budgets are known and positive
  const myB = opts.myBudget || 0;
  const theirB = opts.theirBudget || 0;
  if (myB > 0 && theirB > 0) {
    const gapPct = Math.abs(myB - theirB) / Math.max(myB, theirB);
    if (gapPct <= 0.2) reasons.push("Budgets are close");
    else caveats.push("Budgets differ significantly");
  } else {
    caveats.push("Budget not fully specified");
  }

  // Lifestyle — count genuinely shared answers (exact string equality only)
  const commonKeys = Object.keys(myAnswers).filter(
    k => k in (theirAnswers || {})
  );
  if (commonKeys.length > 0) {
    const shared = commonKeys.filter(
      k => myAnswers[k] === theirAnswers[k]
    ).length;
    if (shared > 0)
      reasons.push(
        `${shared} lifestyle preference${shared === 1 ? "" : "s"} in common`
      );
    if (commonKeys.length < 5)
      caveats.push("Few overlapping quiz answers — score is low-confidence");
  } else {
    caveats.push("No overlapping quiz answers yet");
  }

  return { score, reasons, caveats };
}

/**
 * Seeker signal required for room matching.
 */
export interface SeekerMatchSignal {
  uid?: string;
  name?: string | null;
  gender?: string | null;
  city?: string | null;
  localities?: string[];
  locality?: string | null;
  budget?: number | null;
  quizAnswers?: Record<string, string>;
  isVerified?: boolean;
  workEmailVerified?: boolean;
  onboardingComplete?: boolean;
}

/**
 * Listing intent required for room matching.
 */
export interface ListingMatchSignal {
  id?: string;
  title?: string;
  city?: string;
  locality?: string;
  monthlyRent?: number;
  partnerShare?: number;
  totalRent?: number;
  deposit?: number;
  genderPreference?: string;
  houseRules?: string[];
  amenities?: string[];
  ownerQuizAnswers?: Record<string, string>;
}

/**
 * Optional owner context for room matching.
 */
export interface OwnerMatchSignal {
  uid?: string;
  role?: string | null;
  ownerType?: "owner_flatmate" | "landlord" | string | null;
  city?: string | null;
  isVerified?: boolean;
  workEmailVerified?: boolean;
  quizAnswers?: Record<string, string>;
  householdExpectations?: {
    genderPref?: string;
    dietPref?: string;
    smokingPolicy?: string;
    petPolicy?: string;
  };
}

export const COMPATIBILITY_ENGINE_VERSION = "canonical-v2";

export interface RoomMatchBreakdown {
  factors?: { known: boolean; points: number; weight: number }[];
  score: number;
  partialScore?: number | null;
  knownPoints?: number;
  knownWeight?: number;
  coverage?: number;
  budgetScore: number;
  locationScore: number;
  genderScore: number;
  rulesScore: number;
  preferenceScore?: number;
  trustScore: number;
  budgetPct?: number | null;
  locationPct?: number | null;
  lifestylePct?: number | null;
  calibrated?: boolean;
  hasProfilePreferences?: boolean;
  engineVersion?: string;
  missingFactors?: string[];
  factorKnown?: { budget?: boolean; location?: boolean; gender?: boolean; rules?: boolean; preference?: boolean };
  reasons: string[];
  caveats: string[];
}

/**
 * Multi-Factor Room Compatibility Engine (0–100%).
 *
 * Outperforms single-dimensional quiz comparison by evaluating:
 * 1. Budget Fit (25%)
 * 2. Location & Locality Fit (20%)
 * 3. Gender Requirement Fit (20%)
 * 4. House Rules & Habits Alignment (20%)
 * 5. Trust & Verification Signals (15%)
 */
const norm = (v: unknown): string =>
  typeof v === "string" ? v.trim().toLowerCase() : "";
const positive = (v: unknown): number =>
  Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0;

/**
 * Resolves the user's maximum seeker budget from preferences, falling back to legacy profile fields.
 */
export function resolveSeekerBudget(user: any = {}): number {
  const u = user || {};
  return positive(
    u.housingPreferences?.budgetMax ||
    u.budgetMax ||
    u.budget ||
    u.housingPreferences?.budgetMin ||
    u.budgetMin
  );
}

/**
 * Resolves the user's preferred search city.
 */
export function resolveSeekerCity(user: any = {}): string {
  const u = user || {};
  const preferredCities = u.housingPreferences?.preferredCities;
  if (Array.isArray(preferredCities) && preferredCities.length > 0) {
    const firstCity = preferredCities.find((c: any) => typeof c === 'string' && c.trim().length > 0);
    if (firstCity) return firstCity.trim();
  }
  if (typeof u.city === 'string' && u.city.trim().length > 0) {
    return u.city.trim();
  }
  return '';
}

/**
 * Resolves the user's preferred localities for room matching.
 */
export function resolveSeekerLocalities(user: any = {}): string[] {
  const u = user || {};
  const prefLocs = u.housingPreferences?.preferredLocalities;
  const values = (Array.isArray(prefLocs) && prefLocs.length > 0) ? prefLocs : u.localities;
  const rawList = Array.isArray(values) ? values : (u.locality ? [u.locality] : []);
  return [
    ...new Set(
      rawList
        .filter((loc: any) => typeof loc === 'string')
        .map((loc: string) => loc.trim())
        .filter((loc: string) => loc.length > 0)
    )
  ];
}

/**
 * Checks whether the user has an active seeker intent (searching for a room or looking to team up).
 * Pure hosts (who only have 'have_room' intent, or are landlord without seeker intent, or have posted listings) are false.
 */
export function hasActiveSeekerIntent(user: any = {}, myRooms: any[] = []): boolean {
  const u = user || {};
  const activeIntents = u.housingPreferences?.activeIntents;
  if (Array.isArray(activeIntents) && activeIntents.length > 0) {
    return activeIntents.includes('find_room') || activeIntents.includes('team_up');
  }
  if (u.housingIntent === 'find_room' || u.housingIntent === 'team_up' || u.housingIntent === 'room_and_roommate' || u.housingIntent === 'offering & seeking') {
    return true;
  }
  // Owner location data describes the place they host; do not reinterpret it
  // as seeker intent. Owners must explicitly opt into a seeker intent.
  if (u.role === 'owner' || u.isLandlord === true || (Array.isArray(myRooms) && myRooms.length > 0)) {
    return false;
  }
  // If user has set a seeker budget and preferred localities, they have active seeker intent even if they also host a room
  if (resolveSeekerBudget(u) > 0 && resolveSeekerLocalities(u).length > 0) {
    return true;
  }
  if (u.housingIntent === 'have_room') {
    return false;
  }
  return true;
}

/**
 * Returns true if a user acts as a host/landlord and has not configured seeker intent.
 */
export function isHostOnlyWithoutSeekerPrefs(user: any = {}, myRooms: any[] = []): boolean {
  const u = user || {};
  const declaredIntents = Array.isArray(u.housingPreferences?.activeIntents)
    ? u.housingPreferences.activeIntents
    : [];
  const isHostLike = (
    u.role === 'owner' ||
    u.isLandlord === true ||
    (Array.isArray(myRooms) && myRooms.length > 0) ||
    u.housingIntent === 'have_room' ||
    declaredIntents.includes('have_room')
  );
  if (!isHostLike) return false;
  const isSeekerCalibrated = resolveSeekerBudget(u) > 0 && resolveSeekerLocalities(u).length > 0;
  return !isSeekerCalibrated;
}

/**
 * Canonical check for whether a user's matching preferences are calibrated.
 * Requires:
 * 1. Active seeker intent (hasActiveSeekerIntent)
 * 2. Budget > 0 (resolveSeekerBudget)
 * 3. City non-empty (resolveSeekerCity)
 * 4. At least one locality (resolveSeekerLocalities)
 */
export function isUserMatchingCalibrated(user: any = {}, myRooms: any[] = []): boolean {
  if (!user) return false;
  if (user.onboardingComplete === false) return false;
  if (!hasActiveSeekerIntent(user, myRooms)) return false;
  if (resolveSeekerBudget(user) <= 0) return false;
  if (!resolveSeekerCity(user)) return false;
  if (resolveSeekerLocalities(user).length === 0) return false;
  return true;
}

function areas(p: any): string[] {
  return resolveSeekerLocalities(p).map(norm);
}
function roomTypes(p: any): string[] {
  const values = p.preferredRoomTypes || (p.roomType ? [p.roomType] : []);
  return (Array.isArray(values) ? values : []).map(norm).filter(Boolean);
}
function occupancy(p: any): string {
  return norm(p.occupancyPreference || p.preferredOccupancy || p.occupancy);
}
function actualQuiz(p: any): Record<string, string> {
  const q = p.quizAnswers || {},
    result: Record<string, string> = {};
  const aliases: Record<string, string> = {
    diet: "food_pref",
    smoke: "smoking",
    sleep: "sleep_time",
    clean: "cleanliness",
  };
  const values: Record<string, string> = {
    vegetarian: "veg",
    "non-vegetarian": "non_veg",
    eggetarian: "egg",
    "non-smoker": "never",
    "outside only": "outside",
    smoker: "regular",
    "very tidy": "very",
    "neat & regular": "regular",
    "night owl": "after_12",
    "early riser": "before_10",
    "pet-friendly": "yes",
    "has pets": "has_pets",
    "no pets / allergic": "no",
  };
  // Include confirmed V2 personal lifestyle answers as base so V2-only profiles score cleanly
  const v2Personal = p.personalLifestyle?.version === 1 ? p.personalLifestyle.answers : null;
  if (v2Personal && typeof v2Personal === 'object') {
    for (const [k, v] of Object.entries(v2Personal)) {
      const nv = norm(v);
      if (!nv) continue;
      if (k === 'diet') result.food_pref = nv;
      else if (k === 'smoking') result.smoking = nv;
      else if (k === 'sleep') result.sleep_time = nv === 'early' ? 'before_10' : nv === 'late' ? 'after_12' : nv;
      else if (k === 'cleanliness') result.cleanliness = nv === 'high' ? 'very' : nv;
      else if (k === 'guests') result.guests = nv;
      else if (k === 'petsOwnership') result.pets = nv === 'none' ? 'no' : nv;
    }
  }
  // The active profile editor writes these aliases; prefer the same values
  // as the displayed profile when a legacy canonical answer remains.
  for (const [key, value] of Object.entries(q).sort(
    ([a], [b]) => Number(a in aliases) - Number(b in aliases)
  )) {
    const v = norm(value);
    if (v) result[aliases[key] || key] = values[v] || v;
  }
  return result;
}
export function getRoomMatchReasons(
  seeker: SeekerMatchSignal = {},
  listing: ListingMatchSignal = {},
  owner: OwnerMatchSignal = {}
): RoomMatchBreakdown {
  const reasons: string[] = [],
    caveats: string[] = [];
  const a: any = seeker || {},
    b: any = listing || {},
    o: any = owner || {};
  const rent =
      positive(b.partnerShare) ||
      positive(b.monthlyRent) ||
      positive(b.totalRent) ||
      positive(b.rent),
    budget = resolveSeekerBudget(a);
  let budgetScore = 0,
    locationScore = 0,
    genderScore = 0,
    rulesScore = 0,
    preferenceScore = 0;
  if (budget && rent) {
    budgetScore =
      budget >= rent
        ? 25
        : budget >= rent * 0.85
          ? 20
          : budget >= rent * 0.75
            ? 12
            : 0;
    if (budget >= rent) reasons.push("Budget fits");
    else caveats.push("Budget below rent");
  } else caveats.push("Budget not fully specified");
  const ac = norm(resolveSeekerCity(a)),
    bc = norm(b.city || o.city),
    loc = norm(b.locality);
  if (ac && bc) {
    if (sameCityName(ac, bc)) {
      locationScore = 14;
      reasons.push("Same city");
      if (loc && areas(a).includes(loc)) {
        locationScore = 20;
        reasons.push("Same locality");
      }
    } else caveats.push("Different cities");
  } else caveats.push("Location not fully specified");
  const gender = norm(
      b.preferredGender ||
        b.genderPreference ||
        o.householdExpectations?.genderPref
    ),
    mine = norm(a.gender);
  const required = gender.includes("female")
    ? "female"
    : gender.includes("male")
      ? "male"
      : "";
  const genderMismatch = !!required && !!mine && mine !== required;
  if (required && mine) {
    genderScore = genderMismatch ? 0 : 20;
    if (genderMismatch) caveats.push("Listing gender requirement differs");
    else reasons.push("Matches listing gender requirement");
  } else if (["any", "co-ed", "coed"].includes(gender)) {
    genderScore = 20;
    reasons.push("Listing welcomes any gender");
  } else caveats.push("Gender requirement not fully specified");
  const rules = (b.houseRules || []).map(norm),
    exp = o.householdExpectations || {},
    q = actualQuiz(a);
  const veg =
    rules.some(
      (r: string) =>
        r.includes("veg") && !r.includes("non-veg") && !r.includes("allowed")
    ) || exp.dietPref === "veg";
  const smoke =
    rules.some(
      (r: string) =>
        r.includes("no smoking") ||
        r.includes("smoke-free") ||
        r.includes("non-smoker") ||
        r.includes("non smoker")
    ) || exp.smokingPolicy === "no_smoking";
  const pets =
    rules.some((r: string) => r.includes("no pets")) ||
    exp.petPolicy === "no_pets";
  if (veg && q.food_pref) {
    if (["veg", "vegan"].includes(q.food_pref)) {
      rulesScore += 5;
      reasons.push("Vegetarian matches veg kitchen rule");
    } else caveats.push("Diet conflicts with veg-only kitchen");
  }
  if (smoke && q.smoking) {
    if (q.smoking === "never") {
      rulesScore += 5;
      reasons.push("Non-smoker matches smoke-free home");
    } else caveats.push("Smoking habit conflicts with smoke-free home rule");
  }
  if (pets && q.pets) {
    if (["no", "allergic"].includes(q.pets)) {
      rulesScore += 5;
      reasons.push("No pets matches building policy");
    } else caveats.push("Pet preference conflicts with no-pets rule");
  }
  const host = actualQuiz({
      quizAnswers: b.ownerQuizAnswers || o.quizAnswers || {},
      personalLifestyle: b.householdLifestyle?.answers
        ? { version: 1, answers: b.householdLifestyle.answers }
        : o.personalLifestyle,
    }),
    keys = Object.keys(q).filter(k => host[k]);
  if (keys.length) {
    const same = keys.filter(k => host[k] === q[k]).length;
    rulesScore +=
      (5 * same) /
      Math.max(5, new Set([...Object.keys(q), ...Object.keys(host)]).size);
    if (same) reasons.push("Shared lifestyle preferences with host");
  }
  const hasLifestyleContext = Boolean(
    rules.length ||
      Object.keys(host).length ||
      exp.dietPref ||
      exp.smokingPolicy ||
      exp.petPolicy
  );
  if (!rules.length && !Object.keys(host).length && b.isLiveInRoom !== false)
    caveats.push("Household preferences not provided");
  const normRt = (t: string) => (t === "full flat" ? "entire flat" : t);
  const types = roomTypes(a).map(normRt),
    type = normRt(norm(b.roomType));
  if (types.length && type) {
    if (types.includes(type)) {
      preferenceScore += 8;
      reasons.push("Preferred room type");
    } else caveats.push("Room type differs");
  } else caveats.push("Room preference not fully specified");
  if (occupancy(a) && occupancy(b)) {
    if (occupancy(a) === occupancy(b)) preferenceScore += 7;
    else caveats.push("Occupancy preference differs");
  } else caveats.push("Occupancy preference not fully specified");
  let score =
    b.isLiveInRoom === false && !hasLifestyleContext
      ? ((budgetScore + locationScore + genderScore + preferenceScore) / 80) * 100
      : budgetScore + locationScore + genderScore + rulesScore + preferenceScore;
  if (genderMismatch) score = Math.min(40, score);
  if (ac && bc && !sameCityName(ac, bc)) score = Math.min(60, score * 0.6);
  const hasSeekerSignals = Boolean(
    budget ||
      ac ||
      mine ||
      Object.keys(q).length ||
      types.length ||
      occupancy(a)
  );
  const calibrated = isUserMatchingCalibrated(a);
  if (!calibrated) {
    score = 0;
    caveats.push("Complete your matching preferences to see compatibility");
  }
  const clampedScore = Number.isFinite(score)
    ? Math.max(0, Math.min(100, Math.round(score)))
    : 0;
  return {
    score: clampedScore,
    budgetScore,
    locationScore,
    genderScore,
    rulesScore,
    preferenceScore,
    trustScore: 0,
    budgetPct: budget && rent ? Math.round((budgetScore / 25) * 100) : null,
    locationPct: ac && bc ? Math.round((locationScore / 20) * 100) : null,
    lifestylePct:
      Object.keys(q).length && hasLifestyleContext
        ? Math.round((rulesScore / 20) * 100)
        : null,
    calibrated,
    hasProfilePreferences: Boolean(
      budget ||
        ac ||
        Object.keys(q).length ||
        Object.keys(a.lifestyle || {}).length ||
        a.housingPreferences?.budgetMin
    ),
    engineVersion: COMPATIBILITY_ENGINE_VERSION,
    reasons,
    caveats,
  };
}

/**
 * Deterministic normalized fingerprint of a seeker's compatibility-relevant inputs.
 * Used to verify cached/server-computed room scores remain live when profile settings change.
 */
export function canonicalSeekerFingerprint(seeker: any = {}): string {
  const s = seeker || {};
  const q = actualQuiz(s);
  const sortedQuiz = Object.keys(q)
    .sort()
    .map(k => `${k}:${q[k]}`);
  const parts: unknown[] = [
    isUserMatchingCalibrated(s) ? 1 : 0,
    resolveSeekerBudget(s),
    norm(resolveSeekerCity(s)),
    resolveSeekerLocalities(s).map(norm).sort(),
    norm(s.gender),
    roomTypes(s).sort(),
    occupancy(s),
    sortedQuiz,
  ];
  if (s.preferencesV2?.schemaVersion === 2 || s.personalLifestyle?.version === 1 || s.desiredRoommatePreferences) {
    parts.push(s.preferencesV2?.revision ?? null, s.desiredRoommatePreferences || null,
      s.housingPreferences?.preferredCities, s.housingPreferences?.preferredRoomTypes,
      s.housingPreferences?.occupancyPreference, s.personalLifestyle?.answers);
    const inputs = s.preferencesV2?.schemaVersion === 2 ? s.preferencesV2.answers : s.personalLifestyle?.answers;
    parts.push(Object.keys(inputs || {}).sort().map(key => [key, inputs[key]?.state ?? '', inputs[key]?.value ?? inputs[key]]));
  }
  return JSON.stringify(parts);
}

/**
 * Authoritative compatibility calculation for a (seeker, listing, owner?) relationship.
 */
export function calculateCanonicalRoomCompatibility(
  seeker: SeekerMatchSignal = {},
  listing: ListingMatchSignal = {},
  owner: OwnerMatchSignal = {}
): RoomMatchBreakdown {
  return getRoomMatchReasons(seeker, listing, owner);
}

/**
 * Resolves the authoritative compatibility for (seeker, listing, owner?),
 * preferring a valid fresh server-computed `listing.viewerCompatibility` when the
 * seeker's inputs match its fingerprint (preserving owner-side signals without
 * exposing raw owner quiz answers to clients).
 */
export function resolveCanonicalRoomCompatibility(
  seeker: any = {},
  listing: any = {},
  owner: any = {}
): RoomMatchBreakdown {
  const precomputed = listing?.viewerCompatibility;
  const isV2Match = precomputed?.engineVersion === COMPATIBILITY_ENGINE_VERSION;
  const isV3Match = typeof precomputed?.engineVersion === 'string' && precomputed.engineVersion.startsWith('canonical-v3');
  if (
    precomputed &&
    typeof precomputed === "object" &&
    (isV2Match || isV3Match) &&
    (!precomputed.seekerFingerprint ||
      precomputed.seekerFingerprint === canonicalSeekerFingerprint(seeker))
  ) {
    if (isV3Match && Array.isArray(precomputed.factors)) {
      const byKey = new Map<string, any>(precomputed.factors.map((f: any) => [f.key, f]));
      const bF = byKey.get('budget'), lF = byKey.get('location'), eF = byKey.get('eligibility'), hF = byKey.get('household'), pF = byKey.get('preferences');
      const hasScore = typeof precomputed.score === 'number' && Number.isFinite(precomputed.score);
      const knownFactors = [bF, lF, eF, hF, pF].filter(f => f?.known === true);
      const knownCount = knownFactors.length;
      const computedKnownPoints = knownFactors.reduce((sum, f) => sum + (Number(f.points) || 0), 0);
      const computedKnownWeight = knownFactors.reduce((sum, f) => sum + (Number(f.evidenceWeight ?? f.weight) || 0), 0);
      const knownPoints = typeof precomputed.knownPoints === 'number' && Number.isFinite(precomputed.knownPoints)
        ? Math.round(precomputed.knownPoints)
        : Math.round(computedKnownPoints);
      const knownWeight = typeof precomputed.knownWeight === 'number' && Number.isFinite(precomputed.knownWeight)
        ? precomputed.knownWeight
        : (typeof precomputed.coverage === 'number' && Number.isFinite(precomputed.coverage) ? precomputed.coverage : computedKnownWeight);
      const conflicts = Array.isArray(precomputed.conflicts) ? precomputed.conflicts : [];
      let partialScore: number | null = null;
      if (!hasScore) {
        if (typeof precomputed.partialScore === 'number' && Number.isFinite(precomputed.partialScore)) {
          partialScore = Math.max(0, Math.min(100, Math.round(precomputed.partialScore)));
        } else if (knownWeight >= 50) {
          let est = Math.round((computedKnownPoints / knownWeight) * 100);
          if (conflicts.includes('Different cities')) est = Math.min(60, Math.round(est * 0.6));
          if (conflicts.includes('Listing gender requirement differs')) est = Math.min(40, est);
          partialScore = Math.max(0, Math.min(100, est));
        }
      }
      const missingFactors = Array.isArray(precomputed.missingFactors)
        ? precomputed.missingFactors.filter((m: any) => typeof m === 'string' && m.trim())
        : [];
      return {
        factors: precomputed.factors,
        score: hasScore ? Math.max(0, Math.min(100, Math.round(precomputed.score))) : 0,
        partialScore,
        knownPoints,
        knownWeight,
        coverage: knownWeight,
        budgetScore: bF?.known ? (Number(bF.points) || 0) : 0,
        locationScore: lF?.known ? (Number(lF.points) || 0) : 0,
        genderScore: eF?.known ? (Number(eF.points) || 0) : 0,
        rulesScore: hF?.known ? (Number(hF.points) || 0) : 0,
        preferenceScore: pF?.known ? (Number(pF.points) || 0) : 0,
        trustScore: 0,
        budgetPct: bF?.known ? Math.round(((Number(bF.points) || 0) / 25) * 100) : null,
        locationPct: lF?.known ? Math.round(((Number(lF.points) || 0) / 20) * 100) : null,
        lifestylePct: hF?.known ? Math.round(((Number(hF.points) || 0) / 20) * 100) : null,
        calibrated: hasScore,
        hasProfilePreferences: hasScore || knownCount > 0,
        engineVersion: String(precomputed.engineVersion),
        missingFactors,
        factorKnown: {
          budget: Boolean(bF?.known),
          location: Boolean(lF?.known),
          gender: Boolean(eF?.known),
          rules: Boolean(hF?.known),
          preference: Boolean(pF?.known),
        },
        reasons: Array.isArray(precomputed.reasons) ? precomputed.reasons : [],
        caveats: Array.isArray(precomputed.caveats) ? precomputed.caveats : [],
      };
    } else if (isV2Match && typeof precomputed.score === "number" && Number.isFinite(precomputed.score)) {
      return {
        score: Math.max(0, Math.min(100, Math.round(precomputed.score))),
        budgetScore: Number(precomputed.budgetScore) || 0,
        locationScore: Number(precomputed.locationScore) || 0,
        genderScore: Number(precomputed.genderScore) || 0,
        rulesScore: Number(precomputed.rulesScore) || 0,
        preferenceScore: Number(precomputed.preferenceScore) || 0,
        trustScore: 0,
        budgetPct:
          typeof precomputed.budgetPct === "number" ? precomputed.budgetPct : null,
        locationPct:
          typeof precomputed.locationPct === "number"
            ? precomputed.locationPct
            : null,
        lifestylePct:
          typeof precomputed.lifestylePct === "number"
            ? precomputed.lifestylePct
            : null,
        calibrated: precomputed.calibrated !== false,
        hasProfilePreferences: Boolean(precomputed.hasProfilePreferences),
        engineVersion: COMPATIBILITY_ENGINE_VERSION,
        reasons: Array.isArray(precomputed.reasons) ? precomputed.reasons : [],
        caveats: Array.isArray(precomputed.caveats) ? precomputed.caveats : [],
      };
    }
  }
  return { score: 0, calibrated: false, hasProfilePreferences: false, engineVersion: String(precomputed?.engineVersion || ""),
    budgetScore: 0, locationScore: 0, genderScore: 0, rulesScore: 0, preferenceScore: 0, trustScore: 0,
    budgetPct: null, locationPct: null, lifestylePct: null, reasons: [], caveats: ["Compatibility unavailable"] };
}

/**
 * Synthesize comparable quiz tokens from a profile's quizAnswers,
 * householdExpectations, and listing houseRules.
 */
export function synthesizeQuizFromProfile(
  profile: any,
  listing?: any
): Record<string, string> {
  const result: Record<string, string> = { ...(profile?.quizAnswers || {}) };

  // 1. Household expectations from owner or seeker
  if (profile?.householdExpectations) {
    const exp = profile.householdExpectations;
    if (!result.smoking && exp.smokingPolicy) {
      result.smoking =
        exp.smokingPolicy === "no_smoking" ? "never" : "occasionally";
    }
    if (!result.pets && exp.petPolicy) {
      result.pets = exp.petPolicy === "no_pets" ? "no" : "love";
    }
    if (!result.food_pref && exp.dietPref) {
      result.food_pref = exp.dietPref === "veg" ? "veg" : "non_veg";
    }
    if (!result.roommate_gender && exp.genderPref) {
      result.roommate_gender = exp.genderPref;
    }
  }

  // 2. Listing expectations / rules
  if (listing) {
    if (!result.roommate_gender && listing.genderPreference) {
      const gp = listing.genderPreference.toLowerCase();
      result.roommate_gender = gp.includes("female")
        ? "female"
        : gp.includes("male")
          ? "male"
          : "any";
    }
    if (listing.houseRules && Array.isArray(listing.houseRules)) {
      const rules = listing.houseRules.map((r: string) =>
        (r || "").toLowerCase()
      );
      if (
        !result.cleanliness &&
        rules.some((r: string) => r.includes("clean"))
      ) {
        result.cleanliness = "very";
      }
      if (
        !result.smoking &&
        rules.some(
          (r: string) =>
            r.includes("no smoking") ||
            r.includes("smoke-free") ||
            r.includes("non-smoker") ||
            r.includes("non smoker")
        )
      ) {
        result.smoking = "never";
      }
      if (!result.pets && rules.some((r: string) => r.includes("no pets"))) {
        result.pets = "no";
      }
      if (
        !result.food_pref &&
        rules.some((r: string) => r.includes("veg") && !r.includes("non-veg"))
      ) {
        result.food_pref = "veg";
      }
      if (
        !result.guests &&
        rules.some(
          (r: string) => r.includes("no parties") || r.includes("no guests")
        )
      ) {
        result.guests = "rarely";
      }
    }
    if (
      listing.ownerQuizAnswers &&
      typeof listing.ownerQuizAnswers === "object"
    ) {
      Object.assign(result, listing.ownerQuizAnswers);
    }
  }

  return result;
}

export interface ProfileMatchResult {
  score: number;
  reasons: string[];
  caveats: string[];
}

/**
 * Universal profile compatibility calculator:
 * - Computes multi-factor room compatibility if one party has an active room listing.
 * - Computes synthesized quiz and preference compatibility for flatmate pairs.
 */
export function calculateProfileCompatibility(
  userA: any,
  userB: any,
  listing?: any
): ProfileMatchResult {
  if (!userA || !userB) {
    return {
      score: 0,
      reasons: [],
      caveats: ["Profile information unavailable"],
    };
  }

  const roleA = (userA.role || "").toLowerCase();
  const roleB = (userB.role || "").toLowerCase();
  const ownerIdFromListing = String(listing?.ownerId || "");
  const aUid = String(userA.uid || userA.id || "");
  const bUid = String(userB.uid || userB.id || "");
  const aOwnsListing = Boolean(
    listing && ((ownerIdFromListing && aUid && aUid === ownerIdFromListing) || roleA === "owner")
  );
  const bOwnsListing = Boolean(
    listing && ((ownerIdFromListing && bUid && bUid === ownerIdFromListing) || roleB === "owner")
  );

  // Scenario 1: One user is Seeker and the other has a Listing (or listing provided)
  if (listing) {
    let owner = userA;
    let seeker = userB;
    if ((bOwnsListing && !aOwnsListing) || (bUid && ownerIdFromListing && bUid === ownerIdFromListing) || roleB === "owner") {
      owner = userB;
      seeker = userA;
    } else if ((aOwnsListing && !bOwnsListing) || (aUid && ownerIdFromListing && aUid === ownerIdFromListing) || roleA === "owner") {
      owner = userA;
      seeker = userB;
    } else {
      const intentA = String(userA.housingIntent || userA.serverResolvedIntent?.intent || '').toLowerCase();
      const intentB = String(userB.housingIntent || userB.serverResolvedIntent?.intent || '').toLowerCase();
      if (intentB.includes('room') || intentB.includes('seeker') || intentB.includes('find')) {
        owner = userA;
        seeker = userB;
      } else if (intentA.includes('room') || intentA.includes('seeker') || intentA.includes('find')) {
        owner = userB;
        seeker = userA;
      }
    }
    const breakdown = getRoomMatchReasons(seeker, listing, owner);
    return {
      score: breakdown.score,
      reasons: breakdown.reasons,
      caveats: breakdown.caveats,
    };
  }

  // Symmetric weighted fit. Missing data earns no points. Verification is
  // displayed separately and never inflates lifestyle compatibility.
  const reasons: string[] = [],
    caveats: string[] = [];
  if (userA.onboardingComplete === false || userB.onboardingComplete === false)
    return {
      score: 0,
      reasons,
      caveats: ["Complete profile information needed"],
    };
  let score = 0;
  const ac = norm(resolveSeekerCity(userA)),
    bc = norm(resolveSeekerCity(userB)),
    aa = areas(userA),
    ba = areas(userB);
  if (ac && bc) {
    if (sameCityName(ac, bc)) {
      score += 15;
      reasons.push("Same city (" + (resolveSeekerCity(userA) || userA.city) + ")");
      if (aa.length && ba.length && aa.some(l => ba.includes(l))) {
        score += 10;
        reasons.push("Preferred localities overlap");
      }
    } else caveats.push("Different cities");
  } else caveats.push("Location not fully specified");
  const ab = resolveSeekerBudget(userA),
    bb = resolveSeekerBudget(userB);
  if (ab && bb) {
    const ratio = Math.min(ab, bb) / Math.max(ab, bb);
    score += 25 * ratio;
    if (ratio >= 0.8) reasons.push("Budgets are close");
    else caveats.push("Budgets differ significantly");
  } else caveats.push("Budget not fully specified");
  const aq = actualQuiz(userA),
    bq = actualQuiz(userB),
    keys = Object.keys(aq).filter(k => bq[k]),
    union = new Set([...Object.keys(aq), ...Object.keys(bq)]);
  if (keys.length) {
    const same = keys.filter(k => aq[k] === bq[k]).length;
    score += (30 * same) / Math.max(5, union.size);
    if (same) reasons.push(same + " lifestyle preferences in common");
    if (keys.length < 5) caveats.push("Few overlapping quiz answers");
  } else caveats.push("No overlapping quiz answers yet");
  const at = roomTypes(userA),
    bt = roomTypes(userB);
  if (at.length && bt.length) {
    if (at.some(t => bt.includes(t))) {
      score += 10;
      reasons.push("Room preferences overlap");
    } else caveats.push("Room preferences differ");
  } else caveats.push("Room preferences not fully specified");
  if (occupancy(userA) && occupancy(userB)) {
    if (occupancy(userA) === occupancy(userB)) score += 10;
    else caveats.push("Occupancy preferences differ");
  } else caveats.push("Occupancy preferences not fully specified");
  if (ac && bc && !sameCityName(ac, bc)) score = Math.min(60, score * 0.6);
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasons,
    caveats,
  };
}

/**
 * Pure scalar helper for calculating room compatibility score (0-100%).
 */
export function calculateRoomCompatibility(
  seeker: SeekerMatchSignal = {},
  listing: ListingMatchSignal = {},
  owner: OwnerMatchSignal = {}
): number {
  return getRoomMatchReasons(seeker, listing, owner).score;
}

/**
 * Get active status based on lastActiveAt timestamp.
 */
export function getActiveStatus(timestamp: any): {
  status: "online" | "recent" | "offline";
  text: string;
} {
  if (!timestamp) return { status: "offline", text: "Active a while ago" };

  const lastActive = timestamp.toMillis
    ? timestamp.toMillis()
    : timestamp instanceof Date
      ? timestamp.getTime()
      : timestamp;
  const now = Date.now();
  const diffMs = now - lastActive;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 15) {
    return { status: "online", text: "Active now" };
  } else if (diffHours < 24) {
    return { status: "recent", text: `Active ${diffHours || 1}h ago` };
  } else {
    return { status: "offline", text: `Active ${diffDays} days ago` };
  }
}
