import { chromium, type FullConfig } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { adminAuth, adminBucket, adminDb, assertLocalEmulators, AUDIT_PROJECT_ID, Timestamp } from './helpers/emulatorAdmin';
import { AUDIT_IDS, AUDIT_PASSWORD, AUDIT_PERSONAS, AP } from './helpers/personaContexts';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { normalizePlace, normalizePerson } = require('../../app/functions/discoveryV2.js') as {
  normalizePlace: (p: Record<string, unknown>) => Record<string, unknown>;
  normalizePerson: (p: Record<string, unknown>) => Record<string, unknown>;
};

const PNG_STUB = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5f8AAAAASUVORK5CYII=',
  'base64',
);

const sha = (val: unknown) => createHash('sha256').update(JSON.stringify(val)).digest('hex');

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function resetEmulators(): Promise<void> {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST!;
  const fsHost = process.env.FIRESTORE_EMULATOR_HOST!;
  const authRes = await fetch(`http://${authHost}/emulator/v1/projects/${AUDIT_PROJECT_ID}/accounts`, { method: 'DELETE' });
  if (!authRes.ok) throw new Error(`Auth reset failed: ${authRes.status} ${await authRes.text()}`);
  const fsRes = await fetch(`http://${fsHost}/emulator/v1/projects/${AUDIT_PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
  if (!fsRes.ok) throw new Error(`Firestore reset failed: ${fsRes.status} ${await fsRes.text()}`);
  try {
    const [files] = await adminBucket().getFiles();
    await Promise.all(files.map(f => f.delete({ ignoreNotFound: true })));
  } catch {
    // storage emulator may be empty
  }
}

export async function seedDeletionFixture(uid: string, email: string, name: string, listingId: string, chatId: string, connId: string): Promise<void> {
  const auth = adminAuth();
  const db = adminDb();
  const bucket = adminBucket();
  const now = Timestamp.now();
  const peer = AP.OWNER_A.uid;

  try {
    await auth.deleteUser(uid);
  } catch {
    // ignore if missing
  }
  await auth.createUser({ uid, email, password: AUDIT_PASSWORD, emailVerified: true, displayName: name });

  const listingFields = {
    title: 'Disposable Owner Room in Koramangala',
    description: 'Room owned by disposable user to verify full deletion cleanup across Firestore, Storage, and Discovery.',
    city: 'Bengaluru',
    locality: 'Koramangala',
    roomType: 'Private room',
    flatType: '2 BHK',
    furnishing: 'Fully Furnished',
    monthlyRent: 14000,
    partnerShare: 14000,
    totalRent: 14000,
    deposit: 28000,
    availableFrom: isoDaysFromNow(7),
    preferredGender: 'Any',
    genderPreference: 'Any',
    priceUnit: 'room',
    isLiveInRoom: false,
    amenities: ['WiFi', 'Power Backup'],
    houseRules: ['No smoking indoors'],
    screeningQuestions: ['When can you move in?'],
    images: ['https://placehold.co/1200x800/png?text=Disposable+Room'],
    householdLifestyle: { answers: { diet: 'veg', smoking: 'never', sleep: 'early', cleanliness: 'high' } },
    ownerId: uid,
    ownerName: name,
    status: 'active',
    publicationVersion: 2,
    contentApprovedVersion: sha({ listingId, v: 1 }),
    ownerVerified: true,
    isOwnerVerified: true,
    lastConfirmedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const batch = db.batch();
  batch.set(db.doc(`users/${uid}`), {
    name,
    role: 'owner',
    status: 'active',
    city: 'Bengaluru',
    localities: ['Koramangala'],
    budget: 18000,
    gender: 'female',
    profession: 'Designer',
    bio: 'Disposable QA account for deletion audit.',
    avatar: '',
    housingIntent: 'have_room',
    housingPreferences: { activeIntents: ['have_room', 'find_room'], preferredCities: ['Bengaluru'], preferredLocalities: ['Koramangala'], budgetMax: 18000 },
    personalLifestyle: { version: 1, answers: { diet: 'veg', smoking: 'never', sleep: 'early', cleanliness: 'high', guests: 'sometimes' } },
    quizAnswers: { food_pref: 'veg', smoking: 'never', sleep_time: '10_to_12', cleanliness: 'very' },
    roommateDiscoveryConsentVersion: 1,
    roommateDiscoveryEnabled: true,
    onboardingComplete: true,
    isVerified: true,
    verificationLevel: 2,
    isPremium: false,
    connectsUsed: 0,
    connectsLimit: 5,
    savedProfileIds: [],
    savedRoomIds: [],
    createdAt: now,
    updatedAt: now,
  });
  batch.set(db.doc(`privateUserData/${uid}`), { email, phone: '+919900000099', updatedAt: now });
  batch.set(db.doc(`userContacts/${uid}`), { whatsappNumber: '+919900000099', updatedAt: now });
  batch.set(db.doc(`publicProfiles/${uid}`), {
    uid,
    displayName: name,
    city: 'Bengaluru',
    localities: ['Koramangala'],
    roommateDiscoveryEnabled: true,
    discoverySetupVersion: 1,
    schemaVersion: 1,
    updatedAt: now,
  });
  batch.set(db.doc(`discoveryPeopleV2/${uid}`), normalizePerson({
    city: 'Bengaluru',
    localities: ['Koramangala'],
    createdAt: now,
    updatedAt: now,
    status: 'active',
    roommateDiscoveryConsentVersion: 1,
    roommateDiscoveryEnabled: true,
  }));
  batch.set(db.doc(`listings/${listingId}`), listingFields);
  batch.set(db.doc(`publicListings/${listingId}`), {
    id: listingId,
    title: listingFields.title,
    city: 'Bengaluru',
    locality: 'Koramangala',
    flatType: '2 BHK',
    roomType: 'Private room',
    monthlyRent: 14000,
    partnerShare: 14000,
    totalRent: 14000,
    deposit: 28000,
    furnishing: 'Fully Furnished',
    images: listingFields.images,
    amenities: listingFields.amenities,
    availableFrom: listingFields.availableFrom,
    status: 'active',
    ownerVerified: true,
    createdAt: now,
    updatedAt: now,
    schemaVersion: 2,
  });
  batch.set(db.doc(`discoveryPlacesV2/${listingId}`), normalizePlace({ ...listingFields, id: listingId }));
  batch.set(db.doc(`listingRevisions/${listingId}`), {
    listingId,
    ownerId: uid,
    version: listingFields.contentApprovedVersion,
    status: 'approved',
    fields: listingFields,
    updatedAt: now,
  });
  batch.set(db.doc(`connections/${connId}`), {
    fromUserId: uid,
    toUserId: peer,
    status: 'accepted',
    note: 'Hi, checking in for the deletion retention test.',
    schemaVersion: 2,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(db.doc(`acceptedPairs/${uid}_${peer}`), { user1: uid, user2: peer, connectionId: connId, createdAt: now });
  batch.set(db.doc(`acceptedPairs/${peer}_${uid}`), { user1: peer, user2: uid, connectionId: connId, createdAt: now });
  batch.set(db.doc(`chatRooms/${chatId}`), {
    participants: [uid, peer],
    unlocked: true,
    inboxBucketByUser: { [uid]: 'chats', [peer]: 'chats' },
    lastMessage: 'Hello from disposable account',
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
    participantNames: { [uid]: name, [peer]: AP.OWNER_A.name },
    unreadBy: { [peer]: 1 },
  });
  batch.set(db.doc(`chatRooms/${chatId}/messages/del_msg_1`), {
    senderId: uid,
    senderName: name,
    senderEmail: email,
    content: 'Shared message content that must remain retained without my identity.',
    kind: 'text',
    read: false,
    createdAt: now,
  });
  batch.set(db.doc(`notifications/del_notif_${uid}`), {
    userId: uid,
    actorId: peer,
    type: 'system',
    title: 'Welcome',
    description: 'Disposable notification',
    actionUrl: '/explore',
    read: false,
    createdAt: now,
  });
  batch.set(db.doc(`verifications/${uid}`), {
    userId: uid,
    userName: name,
    status: 'APPROVED',
    documentType: 'masked_aadhaar',
    documentPath: `verificationDocs/${uid}/id.png`,
    consentGiven: true,
    submittedAt: now,
    updatedAt: now,
  });
  batch.set(db.doc(`ownerVerifications/${uid}`), {
    userId: uid,
    status: 'APPROVED',
    method: 'masked_aadhaar',
    documentPath: `verificationDocs/${uid}/id.png`,
    updatedAt: now,
  });
  batch.set(db.doc(`accountExports/${uid}`), { status: 'complete', generation: 'fixture', records: 1, updatedAt: now });
  batch.set(db.doc(`reports/del_report_${uid}`), { reporterId: uid, targetId: peer, reason: 'other', description: 'Disposable report', status: 'pending', createdAt: now });
  batch.set(db.doc(`reviews/del_review_${uid}`), { reviewerId: uid, targetUserId: peer, rating: 4, text: 'Disposable review', createdAt: now });
  batch.set(db.doc(`supportTickets/del_ticket_${uid}`), { userId: uid, userName: name, topic: 'account', message: 'Disposable ticket', status: 'open', revision: 0, createdAt: now, updatedAt: now });
  await batch.commit();

  await Promise.all([
    bucket.file(`profiles/${uid}/avatar.png`).save(PNG_STUB, { contentType: 'image/png' }),
    bucket.file(`verificationDocs/${uid}/id.png`).save(PNG_STUB, { contentType: 'image/png' }),
    bucket.file(`listings/${listingId}/photo.png`).save(PNG_STUB, { contentType: 'image/png' }),
    bucket.file(`accountExports/${uid}/fixture/export_fixture.ndjson.gz`).save(Buffer.from('fixture-gz'), { contentType: 'application/gzip' }),
  ]);
}

async function seedAuditUniverse(): Promise<void> {
  const auth = adminAuth();
  const db = adminDb();
  const bucket = adminBucket();
  const now = Timestamp.now();
  const soon = isoDaysFromNow(7);
  const availImmediate = isoDaysFromNow(1);

  for (const persona of AUDIT_PERSONAS) {
    if (persona.key === 'DISPOSABLE_USER') continue; // seeded via enriched helper below
    await auth.createUser({
      uid: persona.uid,
      email: persona.email,
      password: AUDIT_PASSWORD,
      emailVerified: true,
      displayName: persona.name,
    });
  }

  const docs = new Map<string, Record<string, unknown>>();
  const put = (p: string, d: Record<string, unknown>) => docs.set(p, d);

  // Enable discoveryV2 and all server operations
  put('discoveryConfig/v2', {
    ready: true,
    operations: {
      discovery: true,
      requests: true,
      applications: true,
      listings: true,
      contentReview: true,
      support: true,
      staffAdministration: true,
    },
    updatedAt: now,
  });

  // Seed admin registry
  put(`admins/${AP.SUPERADMIN.email}`, { uid: AP.SUPERADMIN.uid, email: AP.SUPERADMIN.email, name: AP.SUPERADMIN.name, role: 'superadmin', active: true, enabled: true, revision: 1, addedAt: now });
  put(`admins/${AP.ADMIN.email}`, { uid: AP.ADMIN.uid, email: AP.ADMIN.email, name: AP.ADMIN.name, role: 'admin', active: true, enabled: true, revision: 1, addedAt: now });
  put(`admins/${AP.MODERATOR.email}`, { uid: AP.MODERATOR.uid, email: AP.MODERATOR.email, name: AP.MODERATOR.name, role: 'moderator', active: true, enabled: true, revision: 1, addedAt: now });

  // Seed user docs + projections
  const strongLifestyle = { diet: 'veg', smoking: 'never', drinking: 'socially', sleep: 'early', cleanliness: 'high', privacy: 'balanced', guests: 'sometimes', workFromHome: 'hybrid', petsOwnership: 'none', noise: 'quiet' };
  const strongQuiz = { sleep_time: '10_to_12', wake_time: '6_to_8', food_pref: 'veg', smoking: 'never', drinking: 'socially', guests: 'sometimes', cleanliness: 'very', work_mode: 'hybrid', pets: 'ok', roommate_gender: 'any' };
  const sparseLifestyle = { diet: 'veg' };

  for (const persona of AUDIT_PERSONAS) {
    if (persona.key === 'DISPOSABLE_USER') continue;
    const isFresh = persona.key === 'FRESH_SEEKER';
    const isSparse = persona.key === 'SEEKER_SPARSE';
    const isSeeker = persona.role === 'seeker';
    const isLiveIn = persona.key === 'OWNER_LIVEIN';
    const discoverable = !isFresh && !persona.staffRole && persona.status === 'active' && (isSeeker || isLiveIn);
    const locs = persona.city === 'Chennai' ? ['Adyar'] : ['Koramangala', 'Indiranagar'];
    const activeIntents = isFresh
      ? []
      : isLiveIn
        ? ['have_room', 'team_up']
        : persona.role === 'owner'
          ? ['have_room']
          : ['find_room', 'team_up'];
    const budget = isFresh || isSparse ? 0 : 22000;

    const userDoc: Record<string, unknown> = {
      name: persona.name,
      role: isFresh ? null : persona.role,
      status: persona.status,
      city: isFresh ? '' : persona.city,
      localities: isFresh ? [] : locs,
      ...(budget > 0 ? { budget, budgetMin: 10000, budgetMax: budget } : { budget: 0 }),
      gender: ['OWNER_A', 'QUOTA_EXHAUSTED'].includes(persona.key) ? 'Male' : 'Female',
      profession: persona.role === 'owner' ? 'Host' : 'Software Engineer',
      bio: isFresh || isSparse ? '' : `Audit persona ${persona.key} in ${persona.city}.`,
      avatar: '',
      housingIntent: isFresh ? '' : persona.role === 'owner' ? 'have_room' : 'find_room',
      housingPreferences: isFresh
        ? { activeIntents: [] }
        : {
            activeIntents,
            preferredCities: [persona.city],
            preferredLocalities: locs,
            ...(budget > 0 ? { budgetMin: 10000, budgetMax: budget } : {}),
            preferredRoomTypes: ['Private room'],
            moveInTimeline: 'Within 2 weeks',
          },
      ...(isFresh ? {} : { personalLifestyle: { version: 1, answers: isSparse ? sparseLifestyle : strongLifestyle } }),
      ...(isFresh ? {} : { quizAnswers: isSparse ? { food_pref: 'veg' } : strongQuiz }),
      ...(isFresh ? {} : { preferencesV2: { schemaVersion: 2, revision: 1, answers: isSparse ? {} : { budget: { state: 'answered', value: { min: 10000, max: 22000 } } } } }),
      ...(discoverable ? { roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true } : { roommateDiscoveryEnabled: false }),
      notificationPreferences: { emailAlerts: true, broadcasts: true },
      onboardingComplete: !isFresh,
      isVerified: persona.verified,
      verificationLevel: persona.verified ? 2 : 0,
      isPremium: false,
      connectsUsed: 0,
      connectsLimit: 5,
      savedProfileIds: [],
      savedRoomIds: [],
      createdAt: now,
      updatedAt: now,
    };

    put(`users/${persona.uid}`, userDoc);
    put(`privateUserData/${persona.uid}`, { email: persona.email, phone: '+919900000001', workEmail: persona.email, updatedAt: now });
    put(`userContacts/${persona.uid}`, { whatsappNumber: '+919900000001', updatedAt: now });

    if (discoverable) {
      put(`publicProfiles/${persona.uid}`, {
        uid: persona.uid,
        displayName: persona.name,
        city: persona.city,
        localities: locs,
        roommateDiscoveryEnabled: true,
        discoverySetupVersion: 1,
        schemaVersion: 1,
        updatedAt: now,
      });
      put(`discoveryPeopleV2/${persona.uid}`, normalizePerson({ ...userDoc, createdAt: now, updatedAt: now }));
    }
  }

  // Helper to seed listings + V2 projections + revisions
  const seedListing = (id: string, owner: typeof AP.OWNER_A, opts: Record<string, unknown>) => {
    const isActive = opts.status === 'active';
    const approvedVer = isActive || ['paused', 'filled'].includes(String(opts.status)) ? sha({ id, approved: true }) : undefined;
    const base: Record<string, unknown> = {
      ownerId: owner.uid,
      ownerName: owner.name,
      ownerAvatar: '',
      title: 'Sunny Private Room in Koramangala',
      description: 'Clean sunlit room with balcony, WiFi, and calm flatmates near cafes and metro.',
      city: 'Bengaluru',
      locality: 'Koramangala',
      roomType: 'Private room',
      flatType: '2 BHK',
      furnishing: 'Fully Furnished',
      monthlyRent: 15000,
      partnerShare: 15000,
      totalRent: 15000,
      deposit: 30000,
      availableFrom: soon,
      preferredGender: 'Any',
      genderPreference: 'Any',
      priceUnit: 'room',
      isLiveInRoom: false,
      amenities: ['WiFi', 'Power Backup', 'Washing Machine'],
      houseRules: ['No smoking indoors'],
      screeningQuestions: ['When are you planning to move in?', 'What is your work schedule?'],
      images: ['https://placehold.co/1200x800/png?text=NestMate+Audit+Room'],
      householdLifestyle: { answers: { diet: 'veg', smoking: 'never', sleep: 'early', cleanliness: 'high', guests: 'sometimes' } },
      publicationVersion: 2,
      ownerVerified: Boolean(owner.verified && opts.status !== 'pending_verification'),
      isOwnerVerified: Boolean(owner.verified && opts.status !== 'pending_verification'),
      ...(approvedVer ? { contentApprovedVersion: approvedVer } : {}),
      lastConfirmedAt: now,
      createdAt: now,
      updatedAt: now,
      views: 14,
      ...opts,
    };
    put(`listings/${id}`, base);
    put(`discoveryPlacesV2/${id}`, normalizePlace({ ...base, id }));
    if (isActive && base.ownerVerified === true) {
      put(`publicListings/${id}`, {
        id,
        title: base.title,
        city: base.city,
        locality: base.locality,
        flatType: base.flatType,
        roomType: base.roomType,
        monthlyRent: base.monthlyRent,
        partnerShare: base.partnerShare,
        totalRent: base.totalRent,
        deposit: base.deposit,
        furnishing: base.furnishing,
        images: base.images,
        amenities: base.amenities,
        availableFrom: base.availableFrom,
        status: 'active',
        ownerVerified: true,
        createdAt: now,
        updatedAt: now,
        schemaVersion: 2,
      });
    }
    const revVersion = opts.status === 'pending_verification' ? sha({ id, pending: 1 }) : approvedVer || sha({ id, draft: 1 });
    put(`listingRevisions/${id}`, {
      listingId: id,
      ownerId: owner.uid,
      version: revVersion,
      status: opts.status === 'pending_verification' ? 'pending' : approvedVer ? 'approved' : 'draft',
      fields: base,
      updatedAt: now,
    });
  };

  seedListing(AUDIT_IDS.LISTING_ACTIVE, AP.OWNER_A, { title: 'Sunny Private Room in Koramangala', status: 'active' });
  seedListing(AUDIT_IDS.LISTING_SHARED, AP.OWNER_A, { title: 'Shared Twin Room in HSR Layout', locality: 'HSR Layout', roomType: 'Shared room', monthlyRent: 9000, partnerShare: 9000, totalRent: 9000, deposit: 18000, availableFrom: availImmediate, status: 'active' });
  seedListing(AUDIT_IDS.LISTING_PG, AP.OWNER_PG, {
    title: 'Indiranagar Coliving PG Suite',
    locality: 'Indiranagar',
    roomType: 'PG / Coliving',
    flatType: 'PG / Coliving',
    priceUnit: 'bed',
    bedCapacity: 2,
    pgOccupants: [],
    monthlyRent: 12000,
    partnerShare: 12000,
    totalRent: 12000,
    deposit: 12000,
    screeningQuestions: ['Do you prefer morning or evening check-in?'],
    status: 'active',
  });
  seedListing(AUDIT_IDS.LISTING_LIVEIN, AP.OWNER_LIVEIN, {
    title: 'Live-In Host Spare Room Indiranagar',
    locality: 'Indiranagar',
    isLiveInRoom: true,
    monthlyRent: 16500,
    partnerShare: 16500,
    totalRent: 16500,
    status: 'active',
  });
  seedListing(AUDIT_IDS.LISTING_PAUSED, AP.OWNER_A, { title: 'Paused BTM Layout Room', locality: 'BTM Layout', status: 'paused' });
  seedListing(AUDIT_IDS.LISTING_FILLED, AP.OWNER_A, { title: 'Filled Whitefield Room', locality: 'Whitefield', status: 'filled' });
  seedListing(AUDIT_IDS.LISTING_PENDING_UNVERIFIED_OWNER, AP.OWNER_PENDING, { title: 'Pending Listing Unverified Owner', status: 'pending_verification', ownerVerified: false, isOwnerVerified: false });
  seedListing(AUDIT_IDS.LISTING_PENDING_VERIFIED_OWNER, AP.OWNER_A, { title: 'Pending Listing Verified Owner', status: 'pending_verification', ownerVerified: false, isOwnerVerified: false });

  // Seed selected application on PG listing for bed allocation testing
  put(`applications/${AUDIT_IDS.APP_PG_SELECTED}`, {
    listingId: AUDIT_IDS.LISTING_PG,
    listingTitle: 'Indiranagar Coliving PG Suite',
    ownerId: AP.OWNER_PG.uid,
    applicantId: AP.SEEKER_B.uid,
    applicantName: AP.SEEKER_B.name,
    status: 'selected',
    screeningAnswers: { 'Do you prefer morning or evening check-in?': 'Morning' },
    createdAt: now,
    updatedAt: now,
  });

  // Seed quota-exhausted user allowance matching connectionService.js (15/mo, 3/day)
  const period = new Date().toISOString().slice(0, 7);
  const dayKey = new Date().toISOString().slice(0, 10);
  put(`requestAllowances/${AP.QUOTA_EXHAUSTED.uid}/months/${period}`, {
    used: 15,
    period,
    recipients: Array.from({ length: 15 }, (_, i) => `quota_peer_${i}`),
    pendingEntries: [],
    dailyRecipients: { [dayKey]: ['quota_peer_0', 'quota_peer_1', 'quota_peer_2'] },
    updatedAt: now,
  });

  // Seed verifications (masked_aadhaar for pending approval test, approved for OWNER_A/PG/LIVEIN)
  for (const owner of [AP.OWNER_A, AP.OWNER_PG, AP.OWNER_LIVEIN]) {
    put(`verifications/${owner.uid}`, {
      userId: owner.uid,
      userName: owner.name,
      status: 'APPROVED',
      documentType: 'masked_aadhaar',
      documentPath: '',
      documentDeleted: true,
      consentGiven: true,
      reviewedBy: AP.ADMIN.email,
      reviewedAt: now,
      updatedAt: now,
    });
    put(`ownerVerifications/${owner.uid}`, { userId: owner.uid, status: 'APPROVED', method: 'masked_aadhaar', updatedAt: now });
  }
  put(`verifications/${AP.OWNER_PENDING.uid}`, {
    userId: AP.OWNER_PENDING.uid,
    userName: AP.OWNER_PENDING.name,
    status: 'PENDING',
    documentType: 'masked_aadhaar',
    documentPath: `verificationDocs/${AP.OWNER_PENDING.uid}/masked-id.png`,
    consentGiven: true,
    submittedAt: now,
    updatedAt: now,
  });
  put(`ownerVerifications/${AP.OWNER_PENDING.uid}`, {
    userId: AP.OWNER_PENDING.uid,
    status: 'SUBMITTED',
    documentType: 'masked_aadhaar',
    documentPath: `verificationDocs/${AP.OWNER_PENDING.uid}/masked-id.png`,
    updatedAt: now,
  });
  put(`verifications/${AP.OWNER_REJECTED.uid}`, {
    userId: AP.OWNER_REJECTED.uid,
    userName: AP.OWNER_REJECTED.name,
    status: 'REJECTED',
    documentType: 'masked_aadhaar',
    documentPath: '',
    documentDeleted: true,
    reviewNote: 'Document blurry, upload clear masked copy.',
    consentGiven: true,
    updatedAt: now,
  });

  // Seed reports & support tickets
  put(`reports/${AUDIT_IDS.REPORT_PENDING}`, {
    reporterId: AP.SEEKER_A.uid,
    targetId: AP.UNRELATED_USER.uid,
    targetType: 'user',
    reason: 'harassment',
    description: 'Audit report fixture for admin triage.',
    status: 'pending',
    createdAt: now,
  });
  put(`supportTickets/${AUDIT_IDS.TICKET_OPEN}`, {
    userId: AP.SEEKER_A.uid,
    userName: AP.SEEKER_A.name,
    topic: 'safety',
    message: 'Need verification guidance for live-in flatmate listing.',
    status: 'open',
    revision: 0,
    createdAt: now,
    updatedAt: now,
  });

  // Update live-in host associatedListingId
  const liveInUser = docs.get(`users/${AP.OWNER_LIVEIN.uid}`);
  if (liveInUser) {
    const hp = (liveInUser.housingPreferences as Record<string, unknown>) || {};
    liveInUser.housingPreferences = { ...hp, associatedListingId: AUDIT_IDS.LISTING_LIVEIN };
  }

  let batch = db.batch();
  let n = 0;
  for (const [docPath, data] of docs) {
    batch.set(db.doc(docPath), data);
    n += 1;
    if (n % 350 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  await batch.commit();

  // Upload KYC stub for OWNER_PENDING
  await bucket.file(`verificationDocs/${AP.OWNER_PENDING.uid}/masked-id.png`).save(PNG_STUB, { contentType: 'image/png' });

  // Seed enriched DISPOSABLE_USER fixture
  await seedDeletionFixture(
    AP.DISPOSABLE_USER.uid,
    AP.DISPOSABLE_USER.email,
    AP.DISPOSABLE_USER.name,
    AUDIT_IDS.LISTING_DELETE,
    AUDIT_IDS.CHAT_DELETE,
    AUDIT_IDS.CONN_DELETE,
  );
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  assertLocalEmulators();
  // Clean previous run's findings directory so report reflects this exact run
  const findingsDir = path.resolve(process.cwd(), 'e2e-artifacts', 'findings');
  rmSync(findingsDir, { recursive: true, force: true });
  mkdirSync(findingsDir, { recursive: true });
  mkdirSync(path.resolve(process.cwd(), 'tests', '.auth'), { recursive: true });

  await resetEmulators();
  await seedAuditUniverse();

  const baseURL = String(config.projects[0]?.use?.baseURL || 'http://127.0.0.1:4173');
  const browser = await chromium.launch();
  try {
    for (const persona of AUDIT_PERSONAS) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await page.goto('/login?returnTo=%2Fexplore', { waitUntil: 'domcontentloaded' });
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Email', { exact: true }).fill(persona.email);
      await dialog.getByLabel('Password', { exact: true }).fill(AUDIT_PASSWORD);
      await dialog.getByRole('button', { name: 'Sign in with email', exact: true }).click();
      const intentOption = dialog.locator('[data-onboarding-intent="find_room"]');
      await Promise.race([
        page.waitForURL(url => url.pathname === '/explore', { timeout: 25_000 }),
        intentOption.waitFor({ state: 'visible', timeout: 25_000 }).then(async () => {
          // Keep unassigned fixture genuinely uncalibrated when closing the intent prompt
          await dialog.getByRole('button', { name: 'Close', exact: true }).click();
          await page.goto('/explore', { waitUntil: 'domcontentloaded' });
        }),
      ]);
      await page.waitForURL(url => url.pathname === '/explore', { timeout: 25_000 });
      await context.storageState({
        path: path.resolve(persona.storageStatePath),
        indexedDB: true,
      });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
