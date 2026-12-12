#!/usr/bin/env node
/* eslint-disable no-console */
const { initializeApp, getApps, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { PERSONAS, BY_KEY: P, IDS } = require('../data/emulator-universe.cjs');
const { SCENARIO_CLOCK_ISO } = require('../helpers/scenarioClock.cjs');

const PROJECT_ID = 'demo-nestmate';
const command = process.argv[2] || 'seed';

function failClosed() {
  const required = ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST'];
  for (const name of required) {
    const value = process.env[name];
    if (!value || !/^(127\.0\.0\.1|localhost):\d+$/.test(value)) {
      throw new Error(`${name} must explicitly target a localhost emulator; received ${value || '<unset>'}`);
    }
  }
  const actualProject = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  if (actualProject !== PROJECT_ID) {
    throw new Error(`Refusing to run for project ${actualProject || '<unset>'}; only ${PROJECT_ID} is allowed.`);
  }
}

function emulatorUrl(hostName, path) {
  return `http://${process.env[hostName]}${path}`;
}

async function reset() {
  const authResponse = await fetch(emulatorUrl('FIREBASE_AUTH_EMULATOR_HOST', `/emulator/v1/projects/${PROJECT_ID}/accounts`), { method: 'DELETE' });
  if (!authResponse.ok) throw new Error(`Auth emulator reset failed: ${authResponse.status} ${await authResponse.text()}`);
  const firestoreResponse = await fetch(emulatorUrl('FIRESTORE_EMULATOR_HOST', `/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`), { method: 'DELETE' });
  if (!firestoreResponse.ok) throw new Error(`Firestore emulator reset failed: ${firestoreResponse.status} ${await firestoreResponse.text()}`);
  const app = getApps()[0];
  let storagePurged = 0;
  if (app) {
    try {
      const bucket = getStorage(app).bucket(`${PROJECT_ID}.appspot.com`);
      const [files] = await bucket.getFiles();
      await Promise.all(files.map(file => file.delete({ ignoreNotFound: true })));
      storagePurged = files.length;
    } catch (error) {
      console.warn('Storage emulator cleanup warning:', error?.message || error);
    }
  }
  console.log(`RESET_OK auth=purged firestore=purged storageFilesPurged=${storagePurged}`);
}

const sameQuiz = {
  sleep_time: '10_to_12', wake_time: '6_to_8', food_pref: 'veg', smoking: 'never',
  drinking: 'socially', guests: 'sometimes', cleanliness: 'very', work_mode: 'hybrid',
  pets: 'ok', roommate_gender: 'any',
};
const midQuiz = {
  sleep_time: '10_to_12', wake_time: '8_to_10', food_pref: 'non_veg', smoking: 'never',
  drinking: 'socially', guests: 'sometimes', cleanliness: 'moderate', work_mode: 'wfo',
  pets: 'ok', roommate_gender: 'any',
};
const weakQuiz = {
  sleep_time: 'after_12', wake_time: '10_to_12', food_pref: 'non_veg', smoking: 'regularly',
  drinking: 'regularly', guests: 'often', cleanliness: 'relaxed', work_mode: 'wfh',
  pets: 'no', roommate_gender: 'any',
};
const sparseQuiz = {
  food_pref: 'veg',
};
const strictFemaleQuiz = {
  sleep_time: 'before_10', wake_time: '6_to_8', food_pref: 'veg', smoking: 'never',
  drinking: 'never', guests: 'rarely', cleanliness: 'very', work_mode: 'hybrid',
  pets: 'no', roommate_gender: 'female',
};
const ncrQuiz = {
  sleep_time: '10_to_12', wake_time: '6_to_8', food_pref: 'eggetarian', smoking: 'never',
  drinking: 'socially', guests: 'sometimes', cleanliness: 'very', work_mode: 'hybrid',
  pets: 'ok', roommate_gender: 'any',
};

const sameLifestyle = {
  diet: 'veg', smoking: 'never', drinking: 'socially', sleep: 'early',
  cleanliness: 'high', privacy: 'balanced', guests: 'sometimes',
  workFromHome: 'hybrid', petsOwnership: 'none', noise: 'quiet',
};
const midLifestyle = {
  diet: 'non_veg', smoking: 'never', drinking: 'socially', sleep: 'late',
  cleanliness: 'relaxed', privacy: 'balanced', guests: 'sometimes',
  workFromHome: 'wfo', petsOwnership: 'none', noise: 'moderate',
};
const weakLifestyle = {
  diet: 'non_veg', smoking: 'regular', drinking: 'regular', sleep: 'late',
  cleanliness: 'relaxed', privacy: 'social', guests: 'often',
  workFromHome: 'wfh', petsOwnership: 'has_pets', noise: 'lively',
};
const sparseLifestyle = { diet: 'veg' };
const strictFemaleLifestyle = {
  diet: 'veg', smoking: 'never', drinking: 'never', sleep: 'early',
  cleanliness: 'high', privacy: 'private', guests: 'rarely',
  workFromHome: 'hybrid', petsOwnership: 'none', noise: 'quiet',
};
const ncrLifestyle = {
  diet: 'egg', smoking: 'never', drinking: 'socially', sleep: 'early',
  cleanliness: 'high', privacy: 'balanced', guests: 'sometimes',
  workFromHome: 'hybrid', petsOwnership: 'none', noise: 'quiet',
};

function profile(persona, now, createdAt) {
  let quizAnswers = sameQuiz;
  let lifestyleAnswers = sameLifestyle;
  let desiredPrefs = { diet: 'any', smoking: 'never', drinking: 'any', sleep: 'any', cleanliness: 'high', privacy: 'any', guests: 'any', workFromHome: 'any', pets: 'any', noise: 'any' };
  let preferredRoomTypes = ['private'];
  let occupancyPreference = 'single';

  if (persona.key === 'SEEKER_WEAK') {
    quizAnswers = weakQuiz;
    lifestyleAnswers = weakLifestyle;
    desiredPrefs = { diet: 'non_veg', smoking: 'regular', drinking: 'regular', sleep: 'late', cleanliness: 'relaxed', privacy: 'social', guests: 'often', workFromHome: 'wfh', pets: 'no', noise: 'lively' };
    preferredRoomTypes = ['shared'];
    occupancyPreference = 'twin';
  } else if (persona.key === 'SEEKER_MID_MATCH') {
    quizAnswers = midQuiz;
    lifestyleAnswers = midLifestyle;
    preferredRoomTypes = ['private'];
    occupancyPreference = 'twin';
  } else if (persona.key === 'SEEKER_SPARSE') {
    quizAnswers = sparseQuiz;
    lifestyleAnswers = sparseLifestyle;
    desiredPrefs = {};
    preferredRoomTypes = [];
    occupancyPreference = '';
  } else if (persona.key === 'SEEKER_FEMALE_STRICT') {
    quizAnswers = strictFemaleQuiz;
    lifestyleAnswers = strictFemaleLifestyle;
  } else if (persona.key === 'SEEKER_NCR' || persona.key === 'OWNER_LIVEIN') {
    quizAnswers = ncrQuiz;
    lifestyleAnswers = ncrLifestyle;
  }

  const complete = persona.key !== 'ONBOARDING_INCOMPLETE';
  const localities = persona.key === 'SEEKER_MID_MATCH'
    ? ['HSR Layout', 'BTM Layout']
    : persona.key === 'SEEKER_WEAK'
      ? ['Whitefield']
      : persona.city === 'Chennai'
        ? ['Adyar', 'Anna Nagar']
        : persona.city === 'Delhi NCR'
          ? ['Gurgaon', 'Noida']
          : persona.city === 'Mumbai'
            ? ['Bandra West', 'Andheri West']
            : ['Koramangala', 'Indiranagar'];

  const activeIntents = persona.key === 'SEEKER_NCR'
    ? ['find_room', 'team_up']
    : persona.key === 'OWNER_LIVEIN'
      ? ['offer_room', 'team_up']
      : persona.role === 'owner'
        ? ['offer_room']
        : ['find_room', 'team_up'];

  const discoverable = complete && persona.key !== 'ADMIN' && (persona.role === 'seeker' || persona.key === 'OWNER_LIVEIN');
  const gender = persona.key === 'OWNER_A' || persona.key === 'OWNER_B' || persona.key === 'HOST_MUMBAI' || persona.key === 'SEEKER_WEAK' || persona.key === 'SEEKER_MID_MATCH' || persona.key === 'SEEKER_NCR' || persona.key === 'SEEKER_SPARSE'
    ? 'male'
    : 'female';
  const budget = persona.key === 'SEEKER_SPARSE'
    ? 0
    : persona.key === 'HOST_MUMBAI'
      ? 45000
      : persona.key === 'SEEKER_NCR'
        ? 22000
        : persona.key === 'SEEKER_MID_MATCH'
          ? 14000
          : persona.key === 'SEEKER_WEAK'
            ? 8000
            : 18000;

  const savedRoomsByKey = {
    SEEKER_A: [IDS.LISTING_ACTIVE, IDS.LISTING_PG],
    SEEKER_B: [IDS.LISTING_OWNER_B, IDS.LISTING_ACTIVE],
    SEEKER_MID_MATCH: [IDS.LISTING_OWNER_B, IDS.LISTING_SHARED],
    SEEKER_FEMALE_STRICT: [IDS.LISTING_NCR_LIVEIN],
    SEEKER_NCR: [IDS.LISTING_NCR_LIVEIN],
    PREMIUM_USER: [IDS.LISTING_FULL_FLAT, IDS.LISTING_PG],
  };
  const savedProfilesByKey = {
    SEEKER_A: [P.SEEKER_B.uid],
    SEEKER_B: [P.SEEKER_A.uid, P.SEEKER_MID_MATCH.uid],
    SEEKER_MID_MATCH: [P.SEEKER_A.uid, P.SEEKER_B.uid],
    SEEKER_FEMALE_STRICT: [P.SEEKER_A.uid, P.SEEKER_B.uid],
    SEEKER_NCR: [P.OWNER_LIVEIN.uid],
    PREMIUM_USER: [P.SEEKER_A.uid, P.SEEKER_B.uid],
  };

  return {
    name: persona.name,
    role: persona.role,
    status: persona.status,
    city: persona.city,
    localities,
    ...(budget > 0 ? { budget } : {}),
    gender,
    age: persona.key === 'HOST_MUMBAI' ? 35 : 27,
    profession: persona.role === 'owner' ? 'Resident Host & Manager' : 'Software Engineer',
    company: 'NestMate QA',
    bio: complete ? `Deterministic QA profile for ${persona.key} (${persona.city}).` : '',
    avatar: '',
    housingIntent: persona.role === 'owner' ? 'offer_room' : (persona.key === 'SEEKER_NCR' ? 'team_up' : 'find_room'),
    housingPreferences: {
      activeIntents,
      city: persona.city,
      preferredLocalities: localities,
      ...(budget > 0 ? { budgetMax: budget, budgetRange: [Math.round(budget * 0.6), Math.round(budget * 1.25)] } : {}),
    },
    ...(preferredRoomTypes.length ? { preferredRoomTypes } : {}),
    ...(occupancyPreference ? { occupancyPreference } : {}),
    ...(complete ? { personalLifestyle: { version: 1, answers: lifestyleAnswers } } : {}),
    ...(Object.keys(desiredPrefs).length ? { desiredRoommatePreferences: desiredPrefs } : {}),
    notificationPreferences: {
      emailAlerts: persona.key !== 'SEEKER_FEMALE_STRICT',
      broadcasts: persona.key !== 'SEEKER_FEMALE_STRICT',
    },
    ...(persona.key === 'SEEKER_FEMALE_STRICT' ? { roommateGenderPreference: 'Female', genderPreference: 'Female' } : {}),
    // Fixtures model explicit discovery consent. Production legacy profiles
    // without this field remain undiscoverable after the privacy cutover.
    ...(discoverable ? { roommateDiscoveryEnabled: true } : {}),
    moveInDate: persona.key === 'SEEKER_NCR' ? 'Immediate' : 'Within 2 weeks',
    onboardingComplete: complete,
    isVerified: persona.verified,
    phoneVerified: persona.verified,
    verificationLevel: persona.verified ? 3 : 0,
    isPremium: persona.premium,
    connectsUsed: persona.key === 'QUOTA_EXHAUSTED' || persona.key === 'PREMIUM_USER' ? 5 : 0,
    connectsLimit: 5,
    savedProfileIds: savedProfilesByKey[persona.key] || [],
    savedRoomIds: savedRoomsByKey[persona.key] || [],
    ...(complete ? { quizAnswers } : {}),
    createdAt,
    updatedAt: now,
    lastActiveAt: now,
  };
}

function listing(id, owner, status, ownerVerified, lastConfirmedAt, overrides = {}) {
  return {
    ownerId: owner.uid,
    ownerName: owner.name,
    ownerAvatar: '',
    title: `${owner.name || owner.key} QA room`,
    description: `Deterministic ${id} listing used by the NestMate browser audit.`,
    flatType: '2 BHK',
    furnishing: 'Fully Furnished',
    city: 'Bengaluru',
    locality: 'Koramangala',
    address: '80 Feet Road, Koramangala, Bengaluru',
    totalRent: 26000,
    monthlyRent: 13000,
    partnerShare: 13000,
    partnersNeeded: 1,
    deposit: 50000,
    amenities: ['WiFi', 'Power Backup', 'Washing Machine'],
    houseRules: ['No smoking indoors'],
    screeningQuestions: [{
      id: 'qa_move_in_window',
      type: 'SINGLE_CHOICE',
      title: 'What is your preferred move-in window?',
      category: 'schedule',
      options: ['Within 2 weeks', 'Within a month'],
      required: true,
    }],
    images: ['https://placehold.co/1200x800/png?text=NestMate+QA+Room'],
    availableFrom: '2026-10-15',
    lat: 12.9352,
    lng: 77.6245,
    status,
    applicants: 0,
    views: 12,
    lastConfirmedAt,
    ownerVerified,
    preferredGender: 'any',
    genderPreference: 'any',
    state: 'Karnataka',
    createdAt: lastConfirmedAt,
    updatedAt: lastConfirmedAt,
    ...overrides,
  };
}

async function seed() {
  await reset();
  const app = getApps()[0];
  const auth = getAuth(app);
  const db = getFirestore(app);
  const clock = Timestamp.fromDate(new Date(SCENARIO_CLOCK_ISO));
  const daysAgo = days => Timestamp.fromMillis(clock.toMillis() - days * 86_400_000);

  for (const persona of PERSONAS) {
    await auth.createUser({
      uid: persona.uid, email: persona.email, password: persona.password,
      emailVerified: true, displayName: persona.name || persona.key,
    });
  }

  const docs = new Map();
  const put = (path, data) => docs.set(path, data);
  put('qaMetadata/universe', { projectId: PROJECT_ID, scenarioClock: clock, schemaVersion: 1, personaCount: PERSONAS.length });
  for (const persona of PERSONAS) {
    put(`users/${persona.uid}`, profile(persona, clock, daysAgo(90)));
    put(`privateUserData/${persona.uid}`, { email: persona.email, phone: '+919900000001', workEmail: persona.email, updatedAt: clock });
    put(`userContacts/${persona.uid}`, { whatsappNumber: '+919900000001', updatedAt: clock });
  }
  put(`admins/${P.ADMIN.email}`, { uid: P.ADMIN.uid, email: P.ADMIN.email, role: 'admin', addedAt: clock });

  put(`listings/${IDS.LISTING_DRAFT}`, listing(IDS.LISTING_DRAFT, P.OWNER_PENDING, 'draft', false, clock));
  put(`listings/${IDS.LISTING_PENDING}`, listing(IDS.LISTING_PENDING, P.OWNER_PENDING, 'pending_verification', false, clock));
  put(`listings/${IDS.LISTING_ACTIVE}`, listing(IDS.LISTING_ACTIVE, P.OWNER_A, 'active', true, clock, { title: 'Sunny room in Koramangala', roomType: 'Private room', isLiveInRoom: false }));
  put(`listings/${IDS.LISTING_OWNER_B}`, listing(IDS.LISTING_OWNER_B, P.OWNER_B, 'active', true, clock, { title: 'Bright Indiranagar flatshare', locality: 'Indiranagar', monthlyRent: 17000, partnerShare: 17000, deposit: 40000, applicants: 5 }));
  put(`listings/${IDS.LISTING_SHARED}`, listing(IDS.LISTING_SHARED, P.OWNER_A, 'active', true, clock, { title: 'Shared twin room in HSR Layout', locality: 'HSR Layout', roomType: 'Shared room', monthlyRent: 8500, partnerShare: 8500, partnersNeeded: 2, deposit: 20000 }));
  put(`listings/${IDS.LISTING_FULL_FLAT}`, listing(IDS.LISTING_FULL_FLAT, P.HOST_MUMBAI, 'active', true, clock, { title: '3 BHK Full flat in Bandra West', city: 'Mumbai', state: 'Maharashtra', locality: 'Bandra West', address: 'Pali Hill, Bandra West, Mumbai', roomType: 'Full flat', flatType: '3 BHK', totalRent: 45000, monthlyRent: 45000, partnerShare: 45000, partnersNeeded: 3, deposit: 100000, lat: 19.0607, lng: 72.8362 }));
  put(`listings/${IDS.LISTING_PG}`, listing(IDS.LISTING_PG, P.OWNER_A, 'active', true, clock, { title: 'NestMate Indiranagar Coliving PG', locality: 'Indiranagar', address: '12th Main, Indiranagar, Bengaluru', propertyType: 'PG', roomType: 'PG', totalRent: 11500, monthlyRent: 11500, partnerShare: 11500, deposit: 0, pgDetails: { forWhom: 'Co-ed', food: 'Breakfast & Dinner included', curfew: 'None', rooms: [{ sharing: 'Double sharing', rent: 11500, bedsLeft: 3 }, { sharing: 'Single studio', rent: 17500, bedsLeft: 1 }] } }));
  put(`listings/${IDS.LISTING_NCR_LIVEIN}`, listing(IDS.LISTING_NCR_LIVEIN, P.OWNER_LIVEIN, 'active', true, clock, { title: 'Live-in host spare room in Gurgaon DLF Phase 4', city: 'Delhi NCR', state: 'Haryana', locality: 'Gurgaon', address: 'DLF Phase 4, Gurgaon, Delhi NCR', roomType: 'Private room', isLiveInRoom: true, preferredGender: 'female', genderPreference: 'female', totalRent: 34000, monthlyRent: 17000, partnerShare: 17000, deposit: 34000, lat: 28.4682, lng: 77.0825 }));
  put(`listings/${IDS.LISTING_PAUSED}`, listing(IDS.LISTING_PAUSED, P.OWNER_A, 'paused', true, clock));
  put(`listings/${IDS.LISTING_FILLED}`, listing(IDS.LISTING_FILLED, P.OWNER_A, 'filled', true, clock));
  put(`listings/${IDS.LISTING_CLOSED}`, listing(IDS.LISTING_CLOSED, P.OWNER_A, 'closed', true, clock));
  put(`listings/${IDS.LISTING_STALE}`, listing(IDS.LISTING_STALE, P.OWNER_A, 'active', true, daysAgo(15)));
  put(`listings/${IDS.LISTING_EXPIRED}`, listing(IDS.LISTING_EXPIRED, P.OWNER_A, 'active', true, daysAgo(46)));

  const connections = [
    [IDS.CONNECTION_PENDING, P.SEEKER_A.uid, P.OWNER_A.uid, 'pending', IDS.LISTING_ACTIVE],
    [IDS.CONNECTION_ACCEPTED, P.SEEKER_B.uid, P.OWNER_A.uid, 'accepted', IDS.LISTING_ACTIVE],
    [IDS.CONNECTION_REJECTED, P.SEEKER_WEAK.uid, P.OWNER_A.uid, 'rejected', IDS.LISTING_ACTIVE],
    [IDS.CONNECTION_BLOCKED, P.SUSPENDED_USER.uid, P.OWNER_A.uid, 'blocked', IDS.LISTING_ACTIVE],
    [IDS.CONNECTION_OWNER_B, P.SEEKER_A.uid, P.OWNER_B.uid, 'accepted', IDS.LISTING_OWNER_B],
    [IDS.CONNECTION_EMPTY_CHAT, P.PREMIUM_USER.uid, P.OWNER_B.uid, 'accepted', IDS.LISTING_OWNER_B],
    [IDS.CONNECTION_NCR_ACCEPTED, P.SEEKER_NCR.uid, P.OWNER_LIVEIN.uid, 'accepted', IDS.LISTING_NCR_LIVEIN],
    [IDS.CONNECTION_DELETE, P.DISPOSABLE_USER.uid, P.OWNER_A.uid, 'accepted', IDS.LISTING_ACTIVE],
    ['qa_conn_unrel_to_a', P.UNRELATED_USER.uid, P.SEEKER_A.uid, 'pending', null],
    ['qa_conn_a_to_b', P.SEEKER_A.uid, P.SEEKER_B.uid, 'accepted', null],
    ['qa_conn_prem_to_host', P.PREMIUM_USER.uid, P.HOST_MUMBAI.uid, 'pending', IDS.LISTING_FULL_FLAT],
    ['qa_conn_strict_to_livein', P.SEEKER_FEMALE_STRICT.uid, P.OWNER_LIVEIN.uid, 'pending', IDS.LISTING_NCR_LIVEIN],
  ];
  for (const [id, fromUserId, toUserId, status, listingId] of connections) {
    put(`connections/${id}`, { fromUserId, toUserId, status, ...(listingId ? { listingId } : {}), screeningAnswers: { moveIn: 'Within 2 weeks' }, createdAt: clock, updatedAt: clock });
    if (status === 'pending' || status === 'accepted') {
      put(`connectionPairs/${fromUserId}___${toUserId}`, { participants: [fromUserId, toUserId], connectionId: id, createdAt: clock });
      put(`connectionPairs/${toUserId}___${fromUserId}`, { participants: [toUserId, fromUserId], connectionId: id, createdAt: clock });
    }
    if (status === 'accepted') {
      put(`acceptedPairs/${fromUserId}_${toUserId}`, { user1: fromUserId, user2: toUserId, connectionId: id, createdAt: clock });
      put(`acceptedPairs/${toUserId}_${fromUserId}`, { user1: toUserId, user2: fromUserId, connectionId: id, createdAt: clock });
    }
  }

  const applications = [
    [IDS.APP_PENDING, P.SEEKER_A.uid, P.SEEKER_A.name, P.OWNER_B.uid, IDS.LISTING_OWNER_B, 'pending', 92, 'Looking to move by 1st of next month.'],
    [IDS.APP_SHORTLISTED, P.SEEKER_MID_MATCH.uid, P.SEEKER_MID_MATCH.name, P.OWNER_B.uid, IDS.LISTING_OWNER_B, 'shortlisted', 64, 'Hybrid IT role in Indiranagar.'],
    [IDS.APP_SELECTED, P.SEEKER_B.uid, P.SEEKER_B.name, P.OWNER_B.uid, IDS.LISTING_OWNER_B, 'selected', 94, 'Excited to visit and finalize this week.'],
    [IDS.APP_REJECTED, P.SEEKER_WEAK.uid, P.SEEKER_WEAK.name, P.OWNER_B.uid, IDS.LISTING_OWNER_B, 'rejected', 28, 'Frequent guests and late hours.'],
    [IDS.APP_WITHDRAWN, P.PREMIUM_USER.uid, P.PREMIUM_USER.name, P.OWNER_B.uid, IDS.LISTING_OWNER_B, 'withdrawn', 88, 'Found another place closer to office.'],
  ];
  for (const [id, applicantId, applicantName, ownerId, listingId, status, compatibilityScore, note] of applications) {
    put(`applications/${id}`, {
      applicantId, applicantName, ownerId, listingId, status,
      compatibilityScore,
      matchSnapshot: { score: compatibilityScore, confidence: 'high' },
      answers: { 'What is your preferred move-in window?': 'Within 2 weeks' },
      note,
      moveIn: 'Within 2 weeks',
      createdAt: daysAgo(1),
      updatedAt: clock,
    });
    put(`applicationLocks/${listingId}___${applicantId}`, { applicationId: id, listingId, applicantId, status, updatedAt: clock });
  }
  put(`listingPairs/${P.OWNER_B.uid}_${P.SEEKER_B.uid}`, { user1: P.OWNER_B.uid, user2: P.SEEKER_B.uid, listingId: IDS.LISTING_OWNER_B, applicationId: IDS.APP_SELECTED, createdAt: clock });
  put(`listingPairs/${P.SEEKER_B.uid}_${P.OWNER_B.uid}`, { user1: P.SEEKER_B.uid, user2: P.OWNER_B.uid, listingId: IDS.LISTING_OWNER_B, applicationId: IDS.APP_SELECTED, createdAt: clock });

  const chatSeedRooms = [
    [IDS.CHAT_EXISTING, P.SEEKER_B.uid, P.OWNER_A.uid, { matchId: IDS.CONNECTION_ACCEPTED, authorized: true, lastMessage: 'See you at 5 PM.', lastMessageId: 'qa_msg_unread', lastMessageAt: clock, unreadBy: { [P.SEEKER_B.uid]: 1, [P.OWNER_A.uid]: 0 }, createdAt: daysAgo(2), typingStatus: {} }],
    [IDS.CHAT_EMPTY, P.PREMIUM_USER.uid, P.OWNER_B.uid, { matchId: IDS.CONNECTION_EMPTY_CHAT, authorized: true, lastMessage: '', lastMessageAt: null, unreadBy: {}, createdAt: clock, typingStatus: {} }],
    [IDS.CHAT_APP_UNLOCKED, P.SEEKER_B.uid, P.OWNER_B.uid, { threadType: 'application', latestApplicationId: IDS.APP_SELECTED, latestApplicationStatus: 'selected', authorized: true, listingContexts: [IDS.LISTING_OWNER_B], contextListingId: IDS.LISTING_OWNER_B, lastMessage: 'Tour proposal for Saturday 11 AM', lastMessageId: 'qa_app_msg_tour', lastMessageAt: clock, unreadBy: { [P.SEEKER_B.uid]: 1 }, createdAt: daysAgo(1), typingStatus: {} }],
    [IDS.CHAT_NCR, P.SEEKER_NCR.uid, P.OWNER_LIVEIN.uid, { matchId: IDS.CONNECTION_NCR_ACCEPTED, authorized: true, lastMessage: 'Gurgaon metro access is 5 mins walk.', lastMessageId: 'qa_ncr_msg_02', lastMessageAt: clock, unreadBy: { [P.SEEKER_NCR.uid]: 1 }, createdAt: daysAgo(1), typingStatus: {} }],
    ['qa_chat_teamup_ab', P.SEEKER_A.uid, P.SEEKER_B.uid, { matchId: 'qa_conn_a_to_b', authorized: true, lastMessage: 'Let us shortlist 2 BHKs in Indiranagar tonight!', lastMessageId: 'qa_ab_msg_03', lastMessageAt: clock, unreadBy: { [P.SEEKER_A.uid]: 1 }, createdAt: daysAgo(1), typingStatus: {} }],
    [IDS.CHAT_DELETE, P.DISPOSABLE_USER.uid, P.OWNER_A.uid, { matchId: IDS.CONNECTION_DELETE, authorized: true, lastMessage: 'Disposable fixture', lastMessageId: 'qa_msg_delete', lastMessageAt: clock, createdAt: clock, typingStatus: {} }],
  ];
  for (const [roomId, u1, u2, meta] of chatSeedRooms) {
    put(`chatRooms/${roomId}`, { participants: [u1, u2], ...meta });
    put(`conversationPairs/${u1}___${u2}`, { participants: [u1, u2], roomId, createdAt: clock });
    put(`conversationPairs/${u2}___${u1}`, { participants: [u2, u1], roomId, createdAt: clock });
  }

  const messages = [
    ['qa_msg_01', P.SEEKER_B.uid, 'Hello, is the Koramangala room still available?', true, daysAgo(2)],
    ['qa_msg_02', P.OWNER_A.uid, 'Yes! WiFi, housekeeping, and washing machine are included.', true, daysAgo(1)],
    ['qa_msg_read', P.SEEKER_B.uid, 'Tomorrow evening around 5 PM works well for me.', true, Timestamp.fromMillis(clock.toMillis() - 60_000)],
    ['qa_msg_unread', P.OWNER_A.uid, 'See you at 5 PM.', false, clock],
  ];
  for (const [id, senderId, content, read, createdAt] of messages) put(`chatRooms/${IDS.CHAT_EXISTING}/messages/${id}`, { senderId, content, read, createdAt });
  put(`chatRooms/${IDS.CHAT_APP_UNLOCKED}/messages/qa_app_msg_01`, { senderId: P.SEEKER_B.uid, kind: 'application_card', payload: { applicationId: IDS.APP_SELECTED, listingId: IDS.LISTING_OWNER_B, listingTitle: 'Bright Indiranagar flatshare', monthlyRent: 17000, status: 'selected' }, content: 'Applied for Bright Indiranagar flatshare', read: true, createdAt: daysAgo(1) });
  put(`chatRooms/${IDS.CHAT_APP_UNLOCKED}/messages/qa_app_msg_02`, { senderId: P.OWNER_B.uid, content: 'Hi Pooja! Your lifestyle profile aligns closely with the flat.', read: true, createdAt: Timestamp.fromMillis(clock.toMillis() - 120_000) });
  put(`chatRooms/${IDS.CHAT_APP_UNLOCKED}/messages/qa_app_msg_tour`, { senderId: P.OWNER_B.uid, kind: 'tour_proposal', payload: { type: 'in_person', date: '2026-10-10', time: '11:00 AM', status: 'proposed' }, content: 'Tour proposal for Saturday 11 AM', read: false, createdAt: clock });
  put(`chatRooms/${IDS.CHAT_NCR}/messages/qa_ncr_msg_01`, { senderId: P.SEEKER_NCR.uid, content: 'Hi Meera, is covered parking available in DLF Phase 4?', read: true, createdAt: daysAgo(1) });
  put(`chatRooms/${IDS.CHAT_NCR}/messages/qa_ncr_msg_02`, { senderId: P.OWNER_LIVEIN.uid, content: 'Gurgaon metro access is 5 mins walk.', read: false, createdAt: clock });
  put('chatRooms/qa_chat_teamup_ab/messages/qa_ab_msg_01', { senderId: P.SEEKER_A.uid, content: 'Hey Pooja! Our compatibility score is 100% — want to team up?', read: true, createdAt: daysAgo(1) });
  put('chatRooms/qa_chat_teamup_ab/messages/qa_ab_msg_02', { senderId: P.SEEKER_B.uid, content: 'Definitely! Koramangala or Indiranagar around 18k each works great.', read: true, createdAt: Timestamp.fromMillis(clock.toMillis() - 180_000) });
  put('chatRooms/qa_chat_teamup_ab/messages/qa_ab_msg_03', { senderId: P.SEEKER_B.uid, content: 'Let us shortlist 2 BHKs in Indiranagar tonight!', read: false, createdAt: clock });
  put(`chatRooms/${IDS.CHAT_DELETE}/messages/qa_msg_delete`, { senderId: P.DISPOSABLE_USER.uid, content: 'Delete me', read: false, createdAt: clock });

  const notifications = [
    ['qa_notif_connect', P.OWNER_A.uid, P.SEEKER_A.uid, 'connect', false, 'New interest', 'Aditi is interested in your room.', '/connections?requests=1', IDS.CONNECTION_PENDING],
    ['qa_notif_teamup_req', P.SEEKER_A.uid, P.UNRELATED_USER.uid, 'connect', false, 'New Team-Up request', 'Unaffiliated User sent you a Team-Up connection request.', '/connections?requests=1', 'qa_conn_unrel_to_a'],
    ['qa_notif_teamup_msg', P.SEEKER_A.uid, P.SEEKER_B.uid, 'message', false, 'New message', 'Pooja: Let us shortlist 2 BHKs in Indiranagar tonight!', '/messages?chat=qa_chat_teamup_ab', 'qa_conn_a_to_b'],
    ['qa_notif_message', P.SEEKER_B.uid, P.OWNER_A.uid, 'message', false, 'New message', 'You have a new message.', `/messages?chat=${IDS.CHAT_EXISTING}`, IDS.CONNECTION_ACCEPTED],
    ['qa_notif_application', P.SEEKER_B.uid, P.OWNER_B.uid, 'application', false, 'Application selected', 'Siddharth selected your application for Bright Indiranagar flatshare.', '/listings', null],
    ['qa_notif_host_mumbai', P.HOST_MUMBAI.uid, P.PREMIUM_USER.uid, 'connect', false, 'New flat inquiry', 'Priya Sharma is interested in 3 BHK Full flat in Bandra West.', '/connections?requests=1', 'qa_conn_prem_to_host'],
    ['qa_notif_livein_req', P.OWNER_LIVEIN.uid, P.SEEKER_FEMALE_STRICT.uid, 'connect', false, 'New room request', 'Neha Kapoor is interested in Live-in host spare room in Gurgaon DLF Phase 4.', '/connections?requests=1', 'qa_conn_strict_to_livein'],
    ['qa_notif_verification', P.OWNER_PENDING.uid, P.ADMIN.uid, 'verification', true, 'Verification received', 'Your documents are under review.', '/listings', null],
    ['qa_notif_system', P.SEEKER_A.uid, P.ADMIN.uid, 'system', true, 'Safety reminder', 'Keep communication in NestMate until trust is established.', '/help', null],
    ['qa_notif_delete', P.DISPOSABLE_USER.uid, P.ADMIN.uid, 'system', false, 'Disposable', 'Delete-account fixture.', '/profile?section=settings', null],
  ];
  for (const [id, userId, actorId, type, read, title, description, actionUrl, connectionId] of notifications) {
    put(`notifications/${id}`, { userId, actorId, type, read, title, description, actionUrl, ...(connectionId ? { connectionId } : {}), createdAt: clock });
  }

  // Daily listingViews for realistic 7-day owner analytics charts
  const viewTargets = [IDS.LISTING_ACTIVE, IDS.LISTING_OWNER_B, IDS.LISTING_SHARED, IDS.LISTING_PG, IDS.LISTING_FULL_FLAT, IDS.LISTING_NCR_LIVEIN];
  const baseCounts = [4, 7, 5, 11, 9, 14, 18];
  const nowDay = new Date();
  for (let d = 0; d < 7; d++) {
    const dt = new Date(nowDay.getTime() - (6 - d) * 86_400_000);
    const yyyyMmDd = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    for (let li = 0; li < viewTargets.length; li++) {
      const lid = viewTargets[li];
      put(`listingViews/${lid}_${yyyyMmDd}`, { listingId: lid, date: yyyyMmDd, count: baseCounts[d] + li * 2, updatedAt: clock });
    }
  }

  put(`reports/qa_report_pending`, { reporterId: P.SEEKER_A.uid, targetId: P.SUSPENDED_USER.uid, reason: 'harassment', description: 'Deterministic pending moderation report.', status: 'pending', createdAt: clock });
  put(`reports/qa_report_resolved`, { reporterId: P.SEEKER_B.uid, targetId: P.BANNED_USER.uid, reason: 'scam', description: 'Resolved deterministic report.', status: 'resolved', resolutionNote: 'Evidence reviewed.', resolvedBy: P.ADMIN.uid, resolvedAt: clock, createdAt: daysAgo(2) });
  put(`reports/qa_report_dismissed`, { reporterId: P.OWNER_A.uid, targetId: P.SEEKER_WEAK.uid, reason: 'other', description: 'Dismissed deterministic report.', status: 'dismissed', resolutionNote: 'No policy breach.', resolvedBy: P.ADMIN.uid, resolvedAt: clock, createdAt: daysAgo(1) });
  put(`reports/qa_report_delete`, { reporterId: P.DISPOSABLE_USER.uid, targetId: P.OWNER_A.uid, reason: 'other', description: 'Disposable report.', status: 'pending', createdAt: clock });

  const verification = (owner, status, extra = {}) => ({ userId: owner.uid, ownerId: owner.uid, status, documentType: 'aadhaar', documentUrl: 'https://placehold.co/800x500/png?text=QA+Document', submittedAt: daysAgo(2), updatedAt: clock, history: [{ status, timestamp: SCENARIO_CLOCK_ISO, actorId: owner.uid }], ...extra });
  put(`ownerVerifications/${P.OWNER_A.uid}`, verification(P.OWNER_A, 'APPROVED', { reviewedBy: P.ADMIN.uid, reviewedAt: clock }));
  put(`ownerVerifications/${P.OWNER_PENDING.uid}`, verification(P.OWNER_PENDING, 'SUBMITTED'));
  put(`ownerVerifications/${P.OWNER_REJECTED.uid}`, verification(P.OWNER_REJECTED, 'REJECTED', { reviewNote: 'Document image is unreadable.', reviewedBy: P.ADMIN.uid, reviewedAt: clock }));
  put(`ownerVerifications/${P.OWNER_RESUBMIT.uid}`, verification(P.OWNER_RESUBMIT, 'RESUBMISSION_REQUIRED', { reviewNote: 'Upload the reverse side.', resubmissionCount: 1, reviewedBy: P.ADMIN.uid, reviewedAt: clock }));

  const adminKyc = (owner, status, docPath, extra = {}) => ({ userId: owner.uid, userName: owner.name, status, documentType: 'aadhaar', documentPath: docPath, consentGiven: true, submittedAt: daysAgo(2), updatedAt: clock, ...extra });
  put(`verifications/${P.OWNER_A.uid}`, adminKyc(P.OWNER_A, 'APPROVED', `verificationDocs/${P.OWNER_A.uid}/aadhaar.png`, { reviewedBy: P.ADMIN.uid, reviewedAt: clock }));
  put(`verifications/${P.OWNER_PENDING.uid}`, adminKyc(P.OWNER_PENDING, 'PENDING', `verificationDocs/${P.OWNER_PENDING.uid}/aadhaar.png`));
  put(`verifications/${P.OWNER_REJECTED.uid}`, adminKyc(P.OWNER_REJECTED, 'REJECTED', `verificationDocs/${P.OWNER_REJECTED.uid}/aadhaar.png`, { reviewNote: 'Document image is unreadable.', reviewedBy: P.ADMIN.uid, reviewedAt: clock }));
  put(`verifications/${P.OWNER_RESUBMIT.uid}`, adminKyc(P.OWNER_RESUBMIT, 'RESUBMISSION_REQUIRED', `verificationDocs/${P.OWNER_RESUBMIT.uid}/aadhaar.png`, { reviewNote: 'Upload the reverse side.', reviewedBy: P.ADMIN.uid, reviewedAt: clock }));

  put('supportTickets/qa_ticket_open', { userId: P.SEEKER_A.uid, topic: 'safety', message: 'Need verification guidance for live-in flatmate listing.', status: 'open', createdAt: clock, updatedAt: clock });
  put('supportTickets/qa_ticket_resolved', { userId: P.OWNER_A.uid, topic: 'listing', message: 'Duplicate room inquiry cleared.', status: 'resolved', resolvedBy: P.ADMIN.uid, createdAt: daysAgo(3), updatedAt: clock });

  const currentPeriod = new Date().toISOString().slice(0, 7);
  put(`requestAllowances/${P.QUOTA_EXHAUSTED.uid}/months/${currentPeriod}`, { used: 5, period: currentPeriod, updatedAt: clock });

  put('broadcasts/qa_broadcast_01', { title: 'Welcome to the QA universe', description: 'Deterministic broadcast history record.', sentBy: P.ADMIN.uid, recipientCount: PERSONAS.length, createdAt: clock });
  put('analytics/qa_event_view', { type: 'listing_view', actorId: P.SEEKER_A.uid, entityId: IDS.LISTING_ACTIVE, createdAt: daysAgo(1) });
  put('analytics/qa_event_connect', { type: 'connect_sent', actorId: P.SEEKER_A.uid, entityId: IDS.CONNECTION_PENDING, createdAt: clock });
  put('reviews/qa_review_delete', { authorId: P.DISPOSABLE_USER.uid, targetId: P.OWNER_A.uid, rating: 4, description: 'Disposable review.', createdAt: clock });

  let batch = db.batch();
  let count = 0;
  for (const [path, data] of docs) {
    batch.set(db.doc(path), data);
    count += 1;
    if (count % 400 === 0) { await batch.commit(); batch = db.batch(); }
  }
  await batch.commit();

  const pngStub = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5f8AAAAASUVORK5CYII=', 'base64');
  const bucket = getStorage(app).bucket(`${PROJECT_ID}.appspot.com`);
  await bucket.file(`profiles/${P.DISPOSABLE_USER.uid}/qa-delete-fixture.txt`).save('emulator-only fixture', { contentType: 'text/plain' });
  await Promise.all([P.OWNER_A, P.OWNER_PENDING, P.OWNER_REJECTED, P.OWNER_RESUBMIT].map(owner =>
    bucket.file(`verificationDocs/${owner.uid}/aadhaar.png`).save(pngStub, { contentType: 'image/png' })
  ));
  console.log(`SEED_OK personas=${PERSONAS.length} firestoreDocuments=${docs.size} scenarioClock=${SCENARIO_CLOCK_ISO}`);
}

async function verify() {
  const app = getApps()[0];
  const auth = getAuth(app);
  const db = getFirestore(app);
  const errors = [];
  const authResult = await auth.listUsers(1000);
  const authByUid = new Map(authResult.users.map(user => [user.uid, user]));
  for (const persona of PERSONAS) {
    if (!authByUid.has(persona.uid)) errors.push(`missing Auth user ${persona.uid}`);
    const [publicSnap, privateSnap] = await Promise.all([db.doc(`users/${persona.uid}`).get(), db.doc(`privateUserData/${persona.uid}`).get()]);
    if (!publicSnap.exists) errors.push(`missing users/${persona.uid}`);
    if (!privateSnap.exists) errors.push(`missing privateUserData/${persona.uid}`);
    if (publicSnap.exists && (publicSnap.get('email') || publicSnap.get('phone'))) errors.push(`public PII leak in users/${persona.uid}`);
    if (privateSnap.exists && privateSnap.get('email') !== persona.email) errors.push(`private email mismatch for ${persona.uid}`);
  }
  if (authResult.users.length !== PERSONAS.length) errors.push(`Auth account count ${authResult.users.length} != ${PERSONAS.length}`);

  const userIds = new Set(PERSONAS.map(p => p.uid));
  const listings = await db.collection('listings').get();
  const requiredListingFields = ['ownerId', 'title', 'description', 'city', 'locality', 'totalRent', 'partnerShare', 'deposit', 'amenities', 'images', 'status', 'createdAt', 'updatedAt'];
  for (const doc of listings.docs) {
    const data = doc.data();
    if (!userIds.has(data.ownerId)) errors.push(`orphan listing ${doc.id}`);
    for (const field of requiredListingFields) if (data[field] === undefined) errors.push(`listing ${doc.id} missing ${field}`);
    if (data.status === 'active' && data.ownerVerified !== true) errors.push(`active unverified listing ${doc.id}`);
  }
  const expired = await db.doc(`listings/${IDS.LISTING_EXPIRED}`).get();
  const metadata = await db.doc('qaMetadata/universe').get();
  if (!metadata.exists) errors.push('missing qaMetadata/universe');
  else if (metadata.get('scenarioClock').toMillis() - expired.get('lastConfirmedAt').toMillis() !== 46 * 86_400_000) errors.push('expired listing is not exactly 46 days old');

  const connections = await db.collection('connections').where('status', '==', 'accepted').get();
  for (const connection of connections.docs) {
    const data = connection.data();
    for (const pairId of [`${data.fromUserId}_${data.toUserId}`, `${data.toUserId}_${data.fromUserId}`]) {
      const pair = await db.doc(`acceptedPairs/${pairId}`).get();
      if (!pair.exists || pair.get('connectionId') !== connection.id) errors.push(`missing/mismatched accepted pair ${pairId}`);
    }
  }
  const rooms = await db.collection('chatRooms').get();
  for (const room of rooms.docs) {
    const participants = room.get('participants') || [];
    if (participants.length !== 2 || new Set(participants).size !== 2) errors.push(`invalid participants in chat ${room.id}`);
    const messageSnap = await room.ref.collection('messages').get();
    for (const message of messageSnap.docs) if (!participants.includes(message.get('senderId'))) errors.push(`message ${room.id}/${message.id} sender is not a participant`);
  }
  const notifications = await db.collection('notifications').get();
  for (const notification of notifications.docs) {
    const data = notification.data();
    if (!data.userId || !data.actorId || !data.type || !data.title || !data.description || !data.actionUrl || typeof data.read !== 'boolean') errors.push(`invalid notification ${notification.id}`);
    if ('message' in data || 'link' in data) errors.push(`legacy notification fields in ${notification.id}`);
  }
  const reports = await db.collection('reports').get();
  for (const report of reports.docs) if (!['pending', 'resolved', 'dismissed'].includes(report.get('status'))) errors.push(`invalid report state ${report.id}`);
  for (const owner of [P.OWNER_A, P.OWNER_PENDING, P.OWNER_REJECTED, P.OWNER_RESUBMIT]) {
    const verification = await db.doc(`ownerVerifications/${owner.uid}`).get();
    if (!verification.exists || verification.get('userId') !== owner.uid) errors.push(`invalid owner verification key ${owner.uid}`);
  }
  const admin = await db.doc(`admins/${P.ADMIN.email}`).get();
  if (!admin.exists || admin.get('uid') !== P.ADMIN.uid) errors.push('admin registry mismatch');

  const applications = await db.collection('applications').get();
  if (applications.size < 5) errors.push(`expected >=5 seeded applications across lifecycle states, got ${applications.size}`);
  const verificationsSnap = await db.collection('verifications').get();
  if (verificationsSnap.size < 4) errors.push(`expected >=4 private verifications docs, got ${verificationsSnap.size}`);
  const ticketsSnap = await db.collection('supportTickets').get();
  if (ticketsSnap.size < 2) errors.push(`expected >=2 supportTickets docs, got ${ticketsSnap.size}`);
  const currentPeriod = new Date().toISOString().slice(0, 7);
  const quotaLedger = await db.doc(`requestAllowances/${P.QUOTA_EXHAUSTED.uid}/months/${currentPeriod}`).get();
  if (!quotaLedger.exists || quotaLedger.get('used') !== 5) errors.push(`expected requestAllowances used=5 for ${P.QUOTA_EXHAUSTED.uid}/${currentPeriod}`);

  if (errors.length) throw new Error(`VERIFY_FAILED (${errors.length})\n- ${errors.join('\n- ')}`);
  console.log(`VERIFY_OK authUsers=${authResult.users.length} listings=${listings.size} acceptedConnections=${connections.size} applications=${applications.size} verifications=${verificationsSnap.size} supportTickets=${ticketsSnap.size} chatRooms=${rooms.size} notifications=${notifications.size} reports=${reports.size}`);
}

async function main() {
  failClosed();
  const app = initializeApp({ projectId: PROJECT_ID, storageBucket: `${PROJECT_ID}.appspot.com` });
  try {
    if (command === 'reset') await reset();
    else if (command === 'seed') await seed();
    else if (command === 'verify') await verify();
    else if (command === 'reset-seed-verify') { await seed(); await verify(); }
    else throw new Error(`Unknown command ${command}`);
  } finally {
    await deleteApp(app);
  }
}

if (require.main === module) {
  main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
}

module.exports = { failClosed, reset, seed, verify, main, PROJECT_ID, SCENARIO_CLOCK_ISO };
