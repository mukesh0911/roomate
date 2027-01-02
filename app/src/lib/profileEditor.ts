import { validateHousingPreferences, type HousingIntent, type UserHousingPreferences } from './userIntent';

export interface ProfileEditorDraft {
  n: string; job: string; city: string; area: string; bio: string; ph: string;
  activeIntents: HousingIntent[]; discover: boolean; isLandlord?: boolean;
  diet: string; smoke: string; sleep: string; guests: string; clean: string; pets?: string; petOwner?: string;
}
interface ExistingProfile {
  localities?: string[];
  city?: string;
  role?: string;
  isLandlord?: boolean;
  housingPreferences?: UserHousingPreferences;
  quizAnswers?: Record<string, string>;
  personalLifestyle?: { version?: number; answers?: Record<string, string> };
  desiredRoommatePreferences?: Record<string, string>;
}

const V2_DIET: Record<string, string> = { Vegetarian: 'veg', veg: 'veg', 'Non-vegetarian': 'non_veg', non_veg: 'non_veg', Eggetarian: 'egg', egg: 'egg', Flexible: 'flexible', flexible: 'flexible' };
const V2_SMOKE: Record<string, string> = { 'Non-smoker': 'never', never: 'never', 'Outside only': 'outside', outside: 'outside', Smoker: 'regular', regular: 'regular' };
const V2_SLEEP: Record<string, string> = { 'Early riser': 'early', before_10: 'early', early: 'early', 'Night owl': 'late', after_12: 'late', late: 'late', Flexible: 'flexible', flexible: 'flexible' };
const V2_GUESTS: Record<string, string> = { Often: 'often', often: 'often', Sometimes: 'sometimes', sometimes: 'sometimes', Rarely: 'rarely', rarely: 'rarely' };
const V2_CLEAN: Record<string, string> = { 'Very tidy': 'high', very: 'high', high: 'high', Tidy: 'regular', tidy: 'regular', 'Neat & regular': 'regular', regular: 'regular', Relaxed: 'relaxed', relaxed: 'relaxed' };
const V2_PETS_OWNERSHIP: Record<string, string> = { 'Has pets': 'has_pets', has_pets: 'has_pets', 'No pets / allergic': 'none', no: 'none', none: 'none' };
const V2_PETS_DESIRED: Record<string, string> = { 'No pets / allergic': 'not_accepts', no: 'not_accepts', not_accepts: 'not_accepts', 'Pet-friendly': 'accepts', yes: 'accepts', accepts: 'accepts', 'Has pets': 'accepts', has_pets: 'accepts', allergy: 'allergy' };
const V2_DRINK: Record<string, string> = { Never: 'never', never: 'never', Occasionally: 'occasionally', occasionally: 'occasionally', Regularly: 'regularly', regularly: 'regularly' };
const V2_LEVEL: Record<string, string> = { Low: 'low', low: 'low', Moderate: 'moderate', moderate: 'moderate', High: 'high', high: 'high' };
const V2_WFH: Record<string, string> = { Never: 'never', never: 'never', Hybrid: 'hybrid', hybrid: 'hybrid', Daily: 'daily', daily: 'daily' };

export function buildPersonalLifestylePatch(
  draft: { diet?: string; smoke?: string; sleep?: string; guests?: string; clean?: string; pets?: string; drinking?: string; privacy?: string; workFromHome?: string; noise?: string },
  existing: Record<string, string> = {},
): Record<string, string> {
  const next: Record<string, string> = { ...existing };
  const setOrDel = (key: string, raw: string | undefined, map: Record<string, string>) => {
    if (raw === undefined) return;
    const mapped = raw ? map[raw] || map[raw.toLowerCase()] : undefined;
    if (mapped) next[key] = mapped;
    else delete next[key];
  };
  setOrDel('diet', draft.diet, V2_DIET);
  setOrDel('smoking', draft.smoke, V2_SMOKE);
  setOrDel('sleep', draft.sleep, V2_SLEEP);
  setOrDel('guests', draft.guests, V2_GUESTS);
  setOrDel('cleanliness', draft.clean, V2_CLEAN);
  if (draft.pets !== 'Pet-friendly' && draft.pets !== 'yes') setOrDel('petsOwnership', draft.pets, V2_PETS_OWNERSHIP);
  setOrDel('drinking', draft.drinking, V2_DRINK);
  setOrDel('privacy', draft.privacy, V2_LEVEL);
  setOrDel('workFromHome', draft.workFromHome, V2_WFH);
  setOrDel('noise', draft.noise, V2_LEVEL);
  return next;
}

/** Whitelist editable fields; never infer role, trust, residency or housing intent. */
export function buildProfileEditorUpdate(draft: ProfileEditorDraft, existing: ExistingProfile = {}) {
  const name = draft.n.trim(), city = draft.city.trim(), area = draft.area.trim();
  if (name.length < 2 || name.length > 80) throw new Error('Enter a name between 2 and 80 characters.');
  if (!city || city.length > 64) throw new Error('Enter your city.');
  if (!area || area.length > 128) throw new Error('Enter your locality.');
  if (draft.bio.length > 280) throw new Error('Keep your bio under 280 characters.');
  const activeIntents = [...new Set(draft.activeIntents)];
  // The basic editor displays one locality, so editing unrelated fields must
  // not silently replace the complete matching-preference locality list.
  const existingLocs = existing.city === city
    ? [...(existing.localities || []), ...(existing.housingPreferences?.preferredLocalities || [])]
    : [];
  const localities = Array.from(new Set([area, ...existingLocs].map(l => String(l || '').trim()).filter(Boolean))).slice(0, 3);
  const housingPreferences: UserHousingPreferences = {
    ...existing.housingPreferences, activeIntents,
    preferredCities: existing.city === city ? existing.housingPreferences?.preferredCities || [city] : [city],
    preferredLocalities: localities,
  };
  const validation = validateHousingPreferences(housingPreferences);
  if (!validation.isValid) throw new Error(validation.errors.join(' '));
  if (draft.discover && !activeIntents.length) throw new Error('Choose a housing intent before enabling roommate discovery.');
  const roleUpdates =
    draft.isLandlord === true && activeIntents.length === 0
      ? { role: 'owner', ownerType: 'landlord' }
      : activeIntents.length > 0 && existing.role === 'owner' && !activeIntents.includes('have_room')
        ? { role: 'seeker', ownerType: '' }
        : {};
  return {
    name, profession: draft.job.trim(), city, localities, bio: draft.bio,
    avatar: draft.ph, housingPreferences,
    housingIntent: activeIntents.length === 1 ? activeIntents[0] : '',
    ...roleUpdates,
    roommateDiscoveryEnabled: draft.discover === true,
    onboardingComplete: true,
    personalLifestyle: {
      version: 1,
      answers: {
        ...buildPersonalLifestylePatch(draft, existing.personalLifestyle?.answers || {}),
        ...(draft.petOwner === 'Yes' ? { petsOwnership: 'has_pets' } : draft.petOwner === 'No' ? { petsOwnership: 'none' } : {}),
      },
    },
    quizAnswers: buildSeekerLifestyleQuizPatch(
      { diet: draft.diet, smoke: draft.smoke, sleep: draft.sleep, ...(draft.pets !== undefined ? { pets: draft.pets } : {}) },
      {
        ...existing.quizAnswers,
        guests: draft.guests,
        clean: draft.clean,
      },
    ),
  };
}

export interface SeekerLifestyleDraft {
  diet?: string;
  smoke?: string;
  pets?: string;
  sleep?: string;
}

const SUPPORTED_USER_GENDERS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

const DIET_TO_CANONICAL: Record<string, string> = {
  Vegetarian: 'veg',
  'Non-vegetarian': 'non_veg',
  Eggetarian: 'egg',
  Flexible: 'flexible',
};

const SMOKE_TO_CANONICAL: Record<string, string> = {
  'Non-smoker': 'never',
  'Outside only': 'outside',
  Smoker: 'regular',
};

const PETS_TO_CANONICAL: Record<string, string> = {
  'No pets / allergic': 'no',
  'Pet-friendly': 'yes',
  'Has pets': 'has_pets',
};

const SLEEP_TO_CANONICAL: Record<string, string> = {
  'Early riser': 'before_10',
  'Night owl': 'after_12',
  Flexible: 'flexible',
};

/** Maps user-selected seeker lifestyle habits into canonical matching tokens without inventing defaults. */
export function buildSeekerLifestyleQuizPatch(
  draft: SeekerLifestyleDraft,
  existingQuizAnswers: Record<string, string> = {},
): Record<string, string> {
  const nextQuiz: Record<string, string> = { ...existingQuizAnswers };

  if (draft.diet !== undefined) {
    if (draft.diet) {
      nextQuiz.diet = draft.diet;
      if (DIET_TO_CANONICAL[draft.diet]) nextQuiz.food_pref = DIET_TO_CANONICAL[draft.diet];
      else delete nextQuiz.food_pref;
    } else {
      delete nextQuiz.diet;
      delete nextQuiz.food_pref;
    }
  }

  if (draft.smoke !== undefined) {
    if (draft.smoke) {
      nextQuiz.smoke = draft.smoke;
      if (SMOKE_TO_CANONICAL[draft.smoke]) nextQuiz.smoking = SMOKE_TO_CANONICAL[draft.smoke];
      else delete nextQuiz.smoking;
    } else {
      delete nextQuiz.smoke;
      delete nextQuiz.smoking;
    }
  }

  if (draft.pets !== undefined) {
    if (draft.pets) {
      nextQuiz.pets = PETS_TO_CANONICAL[draft.pets] || draft.pets;
    } else {
      delete nextQuiz.pets;
    }
  }

  if (draft.sleep !== undefined) {
    if (draft.sleep) {
      nextQuiz.sleep = draft.sleep;
      if (SLEEP_TO_CANONICAL[draft.sleep]) nextQuiz.sleep_time = SLEEP_TO_CANONICAL[draft.sleep];
      else delete nextQuiz.sleep_time;
    } else {
      delete nextQuiz.sleep;
      delete nextQuiz.sleep_time;
    }
  }

  return nextQuiz;
}

export function buildMatchingPreferencesUpdate(
  draft: {
    b: number[];
    areas: string[];
    mv: string;
    types: string[];
    gd: string;
    city?: string;
    name?: string;
    ug?: string;
    diet?: string;
    smoke?: string;
    pets?: string;
    sleep?: string;
    guests?: string;
    clean?: string;
    drinking?: string;
    privacy?: string;
    workFromHome?: string;
    noise?: string;
    occupancy?: string;
    petOwner?: string;
    petComfort?: string;
    teamUpDiscoverable?: boolean;
    joinTeamUp?: boolean;
  },
  existing: ExistingProfile & { name?: string; onboardingComplete?: boolean; housingIntent?: string } = {},
) {
  const [minimum, maximum] = draft.b;
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 0 || maximum <= 0 || minimum > maximum) throw new Error('Enter a valid minimum and maximum budget.');
  const areas = [...new Set(draft.areas.map(area => area.trim()).filter(Boolean))];
  if (!areas.length || areas.length > 3) throw new Error('Choose between one and three localities.');
  if (!['Any', 'Female', 'Male'].includes(draft.gd)) throw new Error('Choose a valid roommate gender preference.');
  if (!(draft.types.length === 1 && draft.types[0] === 'Any') && draft.types.some(type => !['Private room', 'Full flat', 'Entire flat', 'Shared room', 'PG / Coliving'].includes(type))) throw new Error('Choose a supported place type.');

  const trimmedCity = typeof draft.city === 'string' ? draft.city.trim() : '';
  if (typeof draft.city === 'string' && !trimmedCity) throw new Error('Choose your target city.');
  if (trimmedCity.length > 64) throw new Error('Enter a valid city name.');

  let validatedName: string | undefined;
  if (typeof draft.name === 'string') {
    const tName = draft.name.trim();
    if (tName.length < 2 || tName.length > 80) throw new Error('Enter your name (between 2 and 80 characters).');
    validatedName = tName;
  }

  let validatedGender: string | undefined;
  if (typeof draft.ug === 'string') {
    const tGender = draft.ug.trim();
    if (tGender && !SUPPORTED_USER_GENDERS.includes(tGender)) throw new Error('Choose a valid gender option.');
    validatedGender = tGender;
  }

  const effectiveCity = trimmedCity || existing.city?.trim() || '';
  const effectiveName = validatedName || existing.name?.trim() || '';
  const canFlipComplete = Boolean(effectiveCity && effectiveName);

  const baseQuizWithExtras: Record<string, string> = {
    ...existing.quizAnswers,
    roommate_gender: draft.gd.toLowerCase(),
  };
  if (draft.guests !== undefined) {
    if (draft.guests) baseQuizWithExtras.guests = draft.guests;
    else delete baseQuizWithExtras.guests;
  }
  if (draft.clean !== undefined) {
    if (draft.clean) baseQuizWithExtras.clean = draft.clean;
    else delete baseQuizWithExtras.clean;
  }

  const quizAnswers = buildSeekerLifestyleQuizPatch(
    { diet: draft.diet, smoke: draft.smoke, pets: draft.pets, sleep: draft.sleep },
    baseQuizWithExtras,
  );

  const personalAnswers = buildPersonalLifestylePatch(
    {
      diet: draft.diet,
      smoke: draft.smoke,
      pets: draft.pets,
      sleep: draft.sleep,
      guests: draft.guests,
      clean: draft.clean,
      drinking: draft.drinking,
      privacy: draft.privacy,
      workFromHome: draft.workFromHome,
      noise: draft.noise,
    },
    existing.personalLifestyle?.answers || {},
  );
  const existingIntents = existing.housingPreferences?.activeIntents ?? (existing.housingIntent ? [existing.housingIntent] : (existing.role === 'owner' || existing.isLandlord ? [] : ['find_room']));
  const desiredPrefs: Record<string, string> = {
    ...(existing.desiredRoommatePreferences || {}),
    gender: draft.gd.toLowerCase(),
  };
  if (draft.pets !== undefined) {
    const mappedPets = draft.pets ? V2_PETS_DESIRED[draft.pets] || V2_PETS_DESIRED[draft.pets.toLowerCase()] : undefined;
    if (mappedPets) desiredPrefs.pets = mappedPets;
    else delete desiredPrefs.pets;
  }
  if (draft.petOwner === 'Yes' || draft.petOwner === 'No') {
    personalAnswers.petsOwnership = draft.petOwner === 'Yes' ? 'has_pets' : 'none';
  }
  if (draft.petComfort === 'Yes') desiredPrefs.pets = 'accepts';
  if (draft.petComfort === 'Any') desiredPrefs.pets = 'any';
  if (draft.petComfort === 'No' && desiredPrefs.pets !== 'allergy') desiredPrefs.pets = 'not_accepts';

  return {
    budget: maximum,
    budgetMin: minimum,
    // Only bootstrap a missing profile location during first-time onboarding.
    ...(!existing.city?.trim() && !existing.localities?.length && trimmedCity
      ? { city: trimmedCity, localities: areas } : {}),
    moveInDate: draft.mv,
    preferredRoomTypes: [...draft.types],
    ...(draft.occupancy ? { occupancyPreference: draft.occupancy.toLowerCase() } : {}),
    roommateGenderPreference: draft.gd,
    ...(validatedName ? { name: validatedName } : {}),
    ...(validatedGender !== undefined && validatedGender ? { gender: validatedGender } : {}),
    ...(canFlipComplete && draft.city !== undefined ? { onboardingComplete: true } : {}),
    preferencesComplete: true,
    personalLifestyle: { version: 1, answers: personalAnswers },
    desiredRoommatePreferences: desiredPrefs,
    housingPreferences: {
      ...existing.housingPreferences,
      activeIntents: draft.joinTeamUp === true
        ? Array.from(new Set([...existingIntents, 'team_up']))
        : (draft.joinTeamUp === false
          ? existingIntents.filter(i => i !== 'team_up')
          : existingIntents),
      ...(effectiveCity ? { preferredCities: [effectiveCity] } : {}),
      budgetMin: minimum,
      budgetMax: maximum,
      preferredLocalities: areas,
      moveInDate: draft.mv,
    },
    quizAnswers,
    ...(typeof draft.teamUpDiscoverable === 'boolean' ? { roommateDiscoveryEnabled: draft.teamUpDiscoverable } : {}),
  };
}
