const {sources} = require('./listingGrants');
const { resolveUserHousingIntent } = require('./sharedUserIntent');
const { canonicalSeekerFingerprint } = require('./sharedMatching');
const { roomFit: calculateCanonicalRoomCompatibility, teamUpFit } = require('./sharedCompatibilityV3');
const calculateProfileCompatibility = (viewer, candidate, candidateContextListing, viewerContextListing) => {
  if (candidateContextListing?.isLiveInRoom === true) return roomFitForResidents(viewer, candidate, candidateContextListing);
  if (viewerContextListing?.isLiveInRoom === true) return roomFitForResidents(viewer, candidate, viewerContextListing);
  return teamUpFit(viewer, candidate);
};
function safeLifestyleSummary(data) {
  const ans = (data?.personalLifestyle?.version === 1 && data.personalLifestyle.answers) ? data.personalLifestyle.answers : {};
  const dietMap = { veg: 'Vegetarian', non_veg: 'Non-vegetarian', egg: 'Eggetarian', flexible: 'Flexible' };
  const smokeMap = { never: 'Non-smoker', outside: 'Outside only', regular: 'Smoker' };
  const sleepMap = { early: 'Early riser', late: 'Night owl', flexible: 'Flexible' };
  const guestsMap = { often: 'Often', sometimes: 'Sometimes', rarely: 'Rarely' };
  const cleanMap = { high: 'Very tidy', regular: 'Tidy', relaxed: 'Relaxed' };
  const out = {};
  if (ans.diet && dietMap[ans.diet]) out.diet = dietMap[ans.diet];
  if (ans.smoking && smokeMap[ans.smoking]) out.smoke = smokeMap[ans.smoking];
  if (ans.sleep && sleepMap[ans.sleep]) out.sleep = sleepMap[ans.sleep];
  if (ans.guests && guestsMap[ans.guests]) out.guests = guestsMap[ans.guests];
  if (ans.cleanliness && cleanMap[ans.cleanliness]) out.clean = cleanMap[ans.cleanliness];
  return Object.keys(out).length ? out : null;
}
function roomFitForResidents(viewer, candidate, listing) { return calculateCanonicalRoomCompatibility(listing.ownerId === candidate.uid ? viewer : candidate, listing); }

// Explicit transport records: never spread a private source document into a response.
const PLACE_TEXT = ['title', 'city', 'locality', 'flatType', 'roomType', 'furnishing', 'preferredGender', 'genderPreference', 'availableFrom', 'description', 'propertyType', 'occupancy', 'occupancyPreference', 'preferredOccupancy', 'gender', 'food', 'foodType', 'sharingType', 'foodAmenities', 'operatorName', 'priceUnit'];
const PLACE_NUMBERS = ['partnerShare', 'totalRent', 'monthlyRent', 'rent', 'deposit', 'maintenance', 'partnersNeeded', 'totalBeds', 'availableBeds'];
const PLACE_FLAGS = ['ownerVerified', 'isOwnerVerified', 'isFurnished', 'isLiveInRoom', 'mealsIncluded'];
const PLACE_LISTS = ['images', 'amenities', 'houseRules', 'screeningQuestions', 'includedInRent', 'rules', 'facilities'];
const active = data => data && (data.status || 'active') === 'active';
const seededAccountIds = new Set(['user_ananya_chennai', 'user_karthik_chennai', 'user_rohit_bengaluru']);
function isDemoRecord(data, id = '') {
  return data?.isDemo === true || data?.isMock === true || seededAccountIds.has(id)
    || /^(demo_|mock_)/.test(id) || /^demo\./i.test(data?.email || '');
}
const millis = value => value?.toMillis?.() || 0;
const timestamp = value => value && typeof value.seconds === 'number'
  ? { __timestamp: true, seconds: value.seconds, nanoseconds: value.nanoseconds || 0 } : null;
const text = (value, max = 2000) => typeof value === 'string' ? value.slice(0, max) : '';
const strings = (value, count = 30, max = 200) => Array.isArray(value)
  ? value.filter(item => typeof item === 'string').slice(0, count).map(item => item.slice(0, max)) : [];
// Legacy profiles may contain inline raster images. Never truncate an image URL:
// a sliced base64 payload is no longer a usable image.
function image(value) {
  if (typeof value !== 'string') return '';
  if (/^https?:\/\//i.test(value) && value.length <= 4096) return value;
  if (value.length > 1024 * 1024) return '';
  const match = /^data:image\/(?:avif|jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  return match && match[1].length % 4 === 0 ? value : '';
}
const { residentListings, availableInventory, publishedFor } = require('./listingEligibility');
const { isPgListing, pgOccupants } = require('./pgInventory');

function projectPlace(id, data, authenticated) {
  const record = { id, status: 'active', schemaVersion: 1 };
  if (isPgListing(data) && Number.isInteger(data.bedCapacity)) {
    record.availableBeds = Math.max(0, data.bedCapacity - pgOccupants(data).length);
  }
  for (const key of PLACE_TEXT) if (typeof data[key] === 'string') record[key] = text(data[key], key === 'description' ? 10000 : 500);
  for (const key of PLACE_NUMBERS) if (data[key] !== '' && data[key] != null && Number.isFinite(Number(data[key])) && Number(data[key]) >= 0) record[key] = Number(data[key]);
  for (const key of PLACE_FLAGS) if (typeof data[key] === 'boolean') record[key] = data[key];
  for (const key of PLACE_LISTS) record[key] = key === 'images'
    ? (Array.isArray(data.images) ? data.images.slice(0, 20).map(image).filter(Boolean) : [])
    : strings(data[key], 30, 2000);
  for (const key of ['createdAt', 'updatedAt', 'expiresAt']) if (timestamp(data[key])) record[key] = timestamp(data[key]);
  if (data.householdLifestyle && typeof data.householdLifestyle === 'object' && data.householdLifestyle.answers && typeof data.householdLifestyle.answers === 'object') {
    const cleanAnswers = {};
    for (const key of ['diet', 'smoking', 'sleep', 'cleanliness', 'guests', 'pets']) {
      if (typeof data.householdLifestyle.answers[key] === 'string') cleanAnswers[key] = text(data.householdLifestyle.answers[key], 32);
    }
    if (Object.keys(cleanAnswers).length) record.householdLifestyle = { answers: cleanAnswers };
  }
  // Anonymous physical discovery never includes publisher identity or contact data.
  if (authenticated) record.ownerId = data.ownerId;
  return record;
}
function projectPerson(uid, data, resolved, viewer, contextListing = null, viewerCompatibilityListing = null) {
  const { rawSources: _raw, discoveryIneligibilityReason: _reason, ...intent } = resolved;
  const candidateListing = contextListing?.isLiveInRoom === true ? contextListing : null;
  const compatListing = candidateListing ? null : (viewerCompatibilityListing?.isLiveInRoom === true ? viewerCompatibilityListing : null);
  const compatibility = calculateProfileCompatibility(viewer, { ...data, uid }, candidateListing, compatListing);
  const prefCities = strings(data.housingPreferences?.preferredCities, 3, 64);
  const prefLocs = strings(data.housingPreferences?.preferredLocalities, 3, 80);
  const city = text(candidateListing?.city, 64) || prefCities[0] || text(data.city, 64) || '';
  const locs = strings(data.localities, 3, 80);
  const localities = candidateListing?.locality ? [text(candidateListing.locality, 80)] : (prefLocs.length ? prefLocs : locs);
  const budgetCandidate = Number(data.housingPreferences?.budgetMax || data.budget || 0);
  const budgetRaw = Number.isFinite(budgetCandidate) && budgetCandidate > 0 ? budgetCandidate : 0;
  const moveIn = text(candidateListing?.availableFrom, 64) || text(data.housingPreferences?.moveInDate, 64) || text(data.moveInDate, 64) || text(data.housingPreferences?.moveInTimeline || data.moveInTimeline, 64) || '';
  const lifestyleSummary = safeLifestyleSummary(data);
  const candidateRent = candidateListing ? ['partnerShare', 'totalRent', 'monthlyRent', 'rent']
    .map(key => candidateListing[key]).filter(value => value != null && value !== '').map(Number)
    .find(value => Number.isFinite(value) && value >= 0) : 0;
  const hostListingRent = Number.isFinite(candidateRent) && candidateRent > 0 ? candidateRent : 0;
  return {
    uid, ...(data.acceptRoomOffers === true ? {acceptRoomOffers:true} : {}), name: text(data.name, 80), avatar: image(data.avatar || candidateListing?.ownerAvatar), city,
    localities, ageRange: text(data.ageRange, 32), budgetRange: text(data.budgetRange, 32),
    bio: text(data.bio, 280),
    ...(lifestyleSummary ? { lifestyleSummary } : {}),
    status: 'active', onboardingComplete: true, roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,
    housingPreferences: { activeIntents: intent.activeIntents }, serverResolvedIntent: intent,
    budget: budgetRaw > 0 ? budgetRaw : null,
    moveInDate: moveIn,
    gender: text(data.gender, 32),
    profession: text(data.profession || data.occupation, 64),
    age: Number(data.age) || null,
    isVerified: data.isVerified === true || candidateListing?.isOwnerVerified === true,
    phoneVerified: data.phoneVerified === true,
    compatibility, meetsRequirements: compatibility.meetsRequirements, compatibilityScore: compatibility.score, compatibilityReasons: compatibility.reasons,
    compatibilityCaveats: compatibility.caveats,
    ...(candidateListing?.id ? {
      compatibilityListingId: text(candidateListing.id, 128),
      listingId: text(candidateListing.id, 128),
      listingTitle: text(candidateListing.title, 80),
      roomType: text(candidateListing.roomType || candidateListing.flatType, 64),
      ...(hostListingRent > 0 ? { listingRent: hostListingRent } : {}),
      ...(candidateListing.city ? { listingCity: text(candidateListing.city, 64) } : {}),
      ...(candidateListing.locality ? { listingLocality: text(candidateListing.locality, 80) } : {}),
    } : compatListing?.id ? {
      compatibilityListingId: text(compatListing.id, 128)
    } : {}),
    schemaVersion: 1
  };
}
function createDiscoveryGateway({ getDb, HttpsError }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const id = (value, label = 'id') => {
    if (typeof value !== 'string' || !value || value.length > 1500 || value.includes('/') || value === '.' || value === '..') fail('invalid-argument', `Invalid ${label}.`);
    return value;
  };
  async function account(db, uid, accounts) {
    if (accounts?.has(uid)) return accounts.get(uid);
    const loading = db.doc(`users/${uid}`).get().then(snap => snap.exists ? snap.data() : null);
    accounts?.set(uid, loading);
    return loading;
  }
  async function preloadAccounts(db, ids, accounts) {
    const missing = [...new Set(ids)].filter(uid => uid && !accounts.has(uid));
    // Keep the request-local cache bounded per RPC even for large applicant lists.
    for (let i = 0; i < missing.length; i += 100) {
      const refs = missing.slice(i, i + 100).map(uid => db.doc('users/' + id(uid)));
      const snapshots = await db.getAll(...refs);
      for (const snap of snapshots) accounts.set(snap.id, snap.exists ? snap.data() : null);
    }
  }
  async function viewer(db, auth, requireComplete = false, accounts) {
    if (!auth) fail('unauthenticated', 'Sign in to view members.');
    const data = await account(db, auth.uid, accounts);
    if (!active(data) || (requireComplete && data.onboardingComplete !== true)) fail('permission-denied', 'Complete an active profile first.');
    return data;
  }
  async function eligiblePerson(db, uid, candidate) {
    if (!active(candidate) || isDemoRecord(candidate, uid) || !candidate.name?.trim()) return null;
    if (candidate.role === 'admin' || candidate.isAdmin === true) return null;
    if (candidate.roommateDiscoveryConsentVersion !== 1 || candidate.roommateDiscoveryEnabled !== true) return null;
    const listings = await residentListings(db, uid, candidate);
    const candidateListings = listings.filter(l => publishedFor(l, candidate) && !isDemoRecord(l, l.id));
    const hasLiveInListing = candidateListings.some(l => l.isLiveInRoom === true && !!l.city?.trim() && !!l.locality?.trim());
    const resolvedCity = candidate.city?.trim() || (Array.isArray(candidate.housingPreferences?.preferredCities) ? candidate.housingPreferences.preferredCities.find(c => typeof c === 'string' && c.trim()) : '');
    const resolvedLocs = (Array.isArray(candidate.localities) && candidate.localities.length > 0)
      ? candidate.localities.filter(l => typeof l === 'string' && l.trim())
      : (Array.isArray(candidate.housingPreferences?.preferredLocalities) && candidate.housingPreferences.preferredLocalities.length > 0)
        ? candidate.housingPreferences.preferredLocalities.filter(l => typeof l === 'string' && l.trim())
        : (typeof candidate.locality === 'string' && candidate.locality.trim() ? [candidate.locality.trim()] : []);
    if (!resolvedCity && !hasLiveInListing || !resolvedLocs.length && !hasLiveInListing) return null;
    const resolved = resolveUserHousingIntent({ ...candidate, uid }, candidateListings, { allowFindRoomSeekers: false });
    if (!resolved.isDiscoveryEligible) return null;
    if (!resolved.isLiveInHost && candidate.roommateDiscoveryEnabled !== true) return null;
    return { resolved, listings: candidateListings };
  }
  function resolvePersonContextListing(viewerListing, eligible) {
    // Use the same verified association as discovery, regardless of query order.
    const candidateListing = eligible.listings.find(l => l.id === eligible.resolved.associatedListingId && l.isLiveInRoom === true);
    return { candidateListing: candidateListing || null, viewerListing };
  }
  const blocked = (a, b, aId, bId) => (a.blockedUserIds || []).includes(bId) || (b.blockedUserIds || []).includes(aId);
  async function visiblePlace(db, snap, accounts) {
    if (!snap.exists) return null;
    const data = snap.data();
    if (!availableInventory(data) || isDemoRecord(data, snap.id) || !data.ownerId) return null;
    const owner = await account(db, data.ownerId, accounts);
    if (!active(owner) || isDemoRecord(owner, data.ownerId) || (data.publicationVersion === 2 && owner.isVerified !== true)) return null;
    return data;
  }
  function fresh(c, a, b) {
    const created = millis(c.createdAt);
    return created >= millis(a.communicationRevokedAt?.[c.toUserId]) && created >= millis(b.communicationRevokedAt?.[c.fromUserId])
      && (Boolean(c.listingId) || (created >= millis(a.personCommunicationRevokedAt?.[c.toUserId]) && created >= millis(b.personCommunicationRevokedAt?.[c.fromUserId])));
  }
  function appFresh(a, applicantUser, ownerUser) {
    const decided = millis(a.updatedAt || a.createdAt);
    return decided >= millis(applicantUser.communicationRevokedAt?.[a.ownerId])
      && decided >= millis(ownerUser.communicationRevokedAt?.[a.applicantId]);
  }
  async function grantAccepted(db, collection, g, uid, targetUid, own, peer) {
    if (![uid, targetUid].includes(g.user1) || ![uid, targetUid].includes(g.user2) || g.user1 === g.user2) return false;
    if (g.connectionId) {
      const connection = await db.doc(`connections/${g.connectionId}`).get();
      if (!connection.exists) return false;
      const c = connection.data();
      if (c.status !== 'accepted' || ![uid, targetUid].includes(c.fromUserId) || ![uid, targetUid].includes(c.toUserId) || c.fromUserId === c.toUserId) return false;
      if (collection === 'listingPairs' && (!g.listingId || c.listingId !== g.listingId)) return false;
      return fresh(c, c.fromUserId === uid ? own : peer, c.fromUserId === uid ? peer : own);
    }
    if (collection === 'listingPairs' && g.applicationId) {
      const appSnap = await db.doc(`applications/${g.applicationId}`).get();
      if (!appSnap.exists) return false;
      const a = appSnap.data();
      if (a.status !== 'selected' || ![uid, targetUid].includes(a.applicantId) || ![uid, targetUid].includes(a.ownerId) || a.applicantId === a.ownerId) return false;
      if (!g.listingId || a.listingId !== g.listingId) return false;
      return appFresh(a, a.applicantId === uid ? own : peer, a.applicantId === uid ? peer : own);
    }
    return false;
  }
  async function resolveInteraction(request, accounts) {
    const db = getDb(), own = await viewer(db, request.auth, false, accounts);
    const uid = request.auth.uid, targetUid = id(request.data?.targetUid, 'targetUid');
    if (uid === targetUid) fail('invalid-argument', 'Choose another member.');
    const peer = await account(db, targetUid, accounts);
    if (!peer) fail('not-found', 'Member unavailable.');
    const roomRef = request.data?.roomId ? db.doc('chatRooms/' + id(request.data.roomId, 'roomId')) : null;
    const [sent, received, applications, applicants, room] = await Promise.all([
      db.collection('connections').where('fromUserId', '==', uid).where('toUserId', '==', targetUid).get(),
      db.collection('connections').where('fromUserId', '==', targetUid).where('toUserId', '==', uid).get(),
      roomRef ? null : db.collection('applications').where('ownerId', '==', uid).where('applicantId', '==', targetUid).limit(1).get(),
      roomRef ? null : db.collection('applications').where('ownerId', '==', targetUid).where('applicantId', '==', uid).limit(1).get(),
      roomRef?.get(),
    ]);
    let known = [sent, received, applications, applicants].some(snap => snap && !snap.empty);
    if (roomRef) {
      const participants = room.exists && room.data().participants;
      if (!Array.isArray(participants) || participants.length !== 2 || !participants.includes(uid) || !participants.includes(targetUid)) {
        fail('permission-denied', 'Conversation unavailable.');
      }
      // Historical room membership allows minimal peer identity, never a new
      // communication grant. Sending still requires fresh accepted consent.
      known = true;
    }
    let listingContext = false;
    if (request.data?.listingId) {
      const snap = await db.doc(`listings/${id(request.data.listingId, 'listingId')}`).get();
      const place = await visiblePlace(db, snap, accounts);
      listingContext = place?.ownerId === targetUid || place?.ownerId === uid;
    }
    const isBlocked = blocked(own, peer, uid, targetUid);
    const publicPerson = !known && !listingContext && !isBlocked && await eligiblePerson(db, targetUid, peer);
    if (!known && !listingContext && !publicPerson) fail('permission-denied', 'This member is unavailable.');
    const subject = request.data?.listingId || '';
    const transport = !subject && Boolean(request.data?.roomId);
    const inScope = c => transport || (c.listingId || '') === subject;
    let accepted = false;
    if (active(peer) && !isBlocked) {
      const collections = ['acceptedPairs', 'listingPairs'];
      const refs = collections.flatMap(collection => [uid + '_' + targetUid, targetUid + '_' + uid]
        .map(key => db.doc(collection + '/' + key)));
      const grants = await db.getAll(...refs);
      for (const grant of grants) {
        if (!grant.exists) continue;
        const g = grant.data();
        const candidates = grant.ref.parent.id === 'listingPairs'
          ? sources(g).slice().reverse().map(source => ({...source, user1:g.user1, user2:g.user2}))
          : [g];
        for (const candidate of candidates) {
          if (inScope(candidate) && await grantAccepted(db, grant.ref.parent.id, candidate, uid, targetUid, own, peer)) {
            accepted = true;
            break;
          }
        }
        if (accepted) break;
      }
    }
    if (subject && active(peer) && !isBlocked && !accepted) {
      accepted = [...sent.docs, ...received.docs].some(doc => {
        const c = doc.data();
        return inScope(c) && c.status === 'accepted' && fresh(c, c.fromUserId === uid ? own : peer, c.fromUserId === uid ? peer : own);
      });
    }
    const deleted = ['deleting', 'deleted'].includes(peer.status);
    const pending = !isBlocked && active(peer) ? [...sent.docs, ...received.docs].filter(d => { const c = d.data(); return inScope(c) && c.status === 'pending' && fresh(c, c.fromUserId === uid ? own : peer, c.fromUserId === uid ? peer : own); }).sort((a, b) => millis(b.data().createdAt) - millis(a.data().createdAt))[0] : null;
    return {
      active: active(peer), blocked: isBlocked, accepted, pending: pending ? { id: pending.id, incoming: pending.data().toUserId === uid } : null,
      peerRevokedAtMs: millis(peer.communicationRevokedAt?.[uid]), peerPersonRevokedAtMs: millis(peer.personCommunicationRevokedAt?.[uid]),
      identity: { uid: targetUid, name: deleted ? 'Deleted member' : text(peer.name, 80), avatar: deleted ? '' : image(peer.avatar), isVerified: !deleted && peer.isVerified === true }
    };
  }
  async function placeRecord(db, snap, place, auth, accounts) {
    const own = auth && await account(db, auth.uid, accounts);
    const publisher = own && await account(db, place.ownerId, accounts);
    if (own && publisher && blocked(own, publisher, auth.uid, place.ownerId)) return null;
    const disclose = active(own) && own.onboardingComplete === true;
    const record = projectPlace(snap.id, place, disclose);
    if (disclose) {
      if (publisher) {
        record.ownerName = text(publisher.name, 80);
        record.ownerAvatar = image(publisher.avatar);
        const compat = calculateCanonicalRoomCompatibility(own, { ...place, id: snap.id }, publisher || {});
        record.viewerCompatibility = {
          ...compat,
          seekerFingerprint: canonicalSeekerFingerprint(own),
        };
      }
      else delete record.ownerId;
    }
    return record;
  }
  async function read(request) {
    const db = getDb(), accounts = new Map(), data = request.data || {}, action = data.action;
    if (!['places', 'place', 'people', 'person', 'listingCompatibility', 'listingApplicantsCompatibility', 'stats'].includes(action)) fail('invalid-argument', 'Unsupported discovery operation.');
    if (action === 'stats') {
      try {
        const [usersSnap, listingsSnap] = await Promise.all([
          db.collection('users').where('status', '==', 'active').count().get(),
          db.collection('listings').where('status', '==', 'active').count().get(),
        ]);
        return {
          usersCount: usersSnap.data().count,
          listingsCount: listingsSnap.data().count,
        };
      } catch {
        fail('unavailable', 'Community statistics are temporarily unavailable. Try again later.');
      }
    }
    if (action === 'listingCompatibility' || action === 'listingApplicantsCompatibility') {
      const own = await viewer(db, request.auth, false, accounts);
      const uid = request.auth.uid;
      const listingId = id(data.listingId, 'listingId');
      const listingSnap = await db.doc(`listings/${listingId}`).get();
      if (!listingSnap.exists || listingSnap.data()?.isDeleted === true) {
        if (data.allowUnavailable === true) return { listingId, compatibility: null, applicants: {}, unavailable: true, schemaVersion: 1 };
        fail('not-found', 'Listing unavailable.');
      }
      const place = listingSnap.data();
      const ownerId = place.ownerId;
      if (!ownerId) {
        if (data.allowUnavailable === true) return { listingId, compatibility: null, applicants: {}, unavailable: true, schemaVersion: 1 };
        fail('not-found', 'Listing unavailable.');
      }
      const applicantSummaryOf = (aUid, userData) => {
        const u = userData || {};
        const deleted = ['deleting', 'deleted'].includes(u.status);
        const budgetRaw = Number(u.budget || u.housingPreferences?.budgetMax || u.budgetMax || 0);
        return {
          uid: aUid,
          name: deleted ? 'Deleted member' : text(u.name || 'Member', 80),
          avatar: deleted ? '' : image(u.avatar),
          isVerified: !deleted && u.isVerified === true,
          city: text(u.city, 64),
          locality: text(u.locality || (Array.isArray(u.localities) && u.localities[0]) || '', 80),
          occupation: text(u.occupation || u.profession || '', 64),
          budget: Number.isFinite(budgetRaw) && budgetRaw > 0 ? budgetRaw : 0,
          moveInDate: text(u.moveInDate, 64),
          gender: text(u.gender, 32),
        };
      };
      if (action === 'listingApplicantsCompatibility') {
        if (ownerId !== uid) fail('permission-denied', 'Only the listing owner may view applicant compatibility.');
        const [appSnap, connSnap] = await Promise.all([
          db.collection('applications').where('listingId', '==', listingId).get(),
          db.collection('connections').where('listingId', '==', listingId).get(),
        ]);
        const applicantIds = new Set();
        for (const docSnap of appSnap.docs) {
          const a = docSnap.data();
          if (a?.applicantId && (!a.ownerId || a.ownerId === uid)) applicantIds.add(a.applicantId);
        }
        for (const docSnap of connSnap.docs) {
          const c = docSnap.data();
          if (c?.fromUserId && c?.toUserId === uid && ['pending', 'accepted'].includes(c.status)) {
            applicantIds.add(c.fromUserId);
          }
        }
        await preloadAccounts(db, applicantIds, accounts);
        const applicants = {};
        await Promise.all([...applicantIds].map(async (applicantId) => {
          const applicantData = await account(db, applicantId, accounts);
          if (!active(applicantData) || applicantData.role === 'admin' || applicantData.isAdmin === true || blocked(own, applicantData, uid, applicantId)) return;
          const compatibility = calculateCanonicalRoomCompatibility(applicantData, { ...place, id: listingId }, own);
          applicants[applicantId] = {
            compatibility,
            applicantSummary: applicantSummaryOf(applicantId, applicantData),
          };
        }));
        return { listingId, applicants, schemaVersion: 1 };
      }
      const applicantId = data.applicantId ? id(data.applicantId, 'applicantId') : (ownerId === uid && data.peerId ? id(data.peerId, 'peerId') : uid);
      const isListingOwner = ownerId === uid;
      const isSelfApplicant = applicantId === uid;
      if (!isListingOwner && !isSelfApplicant) fail('permission-denied', 'Compatibility unavailable for this listing.');
      if (isListingOwner && !isSelfApplicant) {
        const [appQ, connQ, roomSnap] = await Promise.all([
          db.collection('applications').where('listingId', '==', listingId).where('applicantId', '==', applicantId).limit(1).get(),
          db.collection('connections').where('listingId', '==', listingId).where('fromUserId', '==', applicantId).where('toUserId', '==', uid).where('status', 'in', ['pending', 'accepted']).limit(1).get(),
          db.doc(`chatRooms/${[uid, applicantId].sort().join('___')}`).get(),
        ]);
        const roomData = roomSnap.exists ? roomSnap.data() : null;
        const hasInquiryChat = Boolean(
          roomData &&
          Array.isArray(roomData.participants) &&
          roomData.participants.includes(uid) &&
          roomData.participants.includes(applicantId) &&
          (roomData.listingId === listingId ||
            roomData.contextListingId === listingId ||
            (Array.isArray(roomData.listingContexts) && roomData.listingContexts.includes(listingId)))
        );
        const hasApplicant = appQ.docs.some(d => d.data()?.applicantId === applicantId && (!d.data().ownerId || d.data().ownerId === uid))
          || connQ.docs.some(d => d.data()?.fromUserId === applicantId && d.data()?.toUserId === uid)
          || hasInquiryChat;
        if (!hasApplicant) fail('permission-denied', 'No application found for this applicant.');
      } else if (isSelfApplicant) {
        const [visible, appQ, roomSnap] = await Promise.all([
          visiblePlace(db, listingSnap, accounts),
          db.collection('applications').where('listingId', '==', listingId).where('applicantId', '==', applicantId).limit(1).get(),
          ownerId ? db.doc(`chatRooms/${[uid, ownerId].sort().join('___')}`).get() : Promise.resolve({ exists: false, data: () => null }),
        ]);
        const roomData = roomSnap.exists ? roomSnap.data() : null;
        const hasInquiryChat = Boolean(
          roomData &&
          Array.isArray(roomData.participants) &&
          roomData.participants.includes(uid) &&
          roomData.participants.includes(ownerId) &&
          (roomData.listingId === listingId ||
            roomData.contextListingId === listingId ||
            (Array.isArray(roomData.listingContexts) && roomData.listingContexts.includes(listingId)))
        );
        const hasOwnApp = appQ.docs.some(d => d.data()?.applicantId === uid);
        if (!visible && !hasOwnApp && !hasInquiryChat) {
          if (data.allowUnavailable === true) return { listingId, applicantId, compatibility: null, unavailable: true, schemaVersion: 1 };
          fail('not-found', 'Listing unavailable.');
        }
      }
      const [applicantData, ownerData] = await Promise.all([
        account(db, applicantId, accounts),
        account(db, ownerId, accounts),
      ]);
      if (!active(applicantData) || !active(ownerData) || applicantData.isAdmin === true || applicantData.role === 'admin'
          || blocked(applicantData, ownerData, applicantId, ownerId)) {
        fail('permission-denied', 'Compatibility unavailable.');
      }
      const compatibility = calculateCanonicalRoomCompatibility(applicantData, { ...place, id: listingId }, ownerData);
      return {
        listingId,
        applicantId,
        compatibility,
        applicantSummary: applicantSummaryOf(applicantId, applicantData),
        schemaVersion: 1,
      };
    }
    const isPeople = action === 'people' || action === 'person';
    // Active signed-in members can browse opted-in Roommates read-only even before finishing onboarding prefs;
    // Connect/Message and publishing one's own card still enforce full eligibility and consent separately.
    const own = isPeople ? await viewer(db, request.auth, false, accounts) : null;
    const viewerProfile = (own && request.auth) ? { ...own, uid: request.auth.uid } : null;
    const viewerListings = viewerProfile ? (await residentListings(db, request.auth.uid, viewerProfile)).filter(l => publishedFor(l, own) && !isDemoRecord(l, l.id)) : [];
    const viewerListingId = viewerProfile && resolveUserHousingIntent(viewerProfile, viewerListings).associatedListingId;
    const viewerListing = viewerListings.find(l => l.id === viewerListingId && l.isLiveInRoom === true) || null;
    if (action === 'place') {
      const snap = await db.doc(`listings/${id(data.id)}`).get(), place = await visiblePlace(db, snap, accounts);
      const record = place && await placeRecord(db, snap, place, request.auth, accounts);
      if (!record) {
        if (data.allowUnavailable === true) return { record: null, unavailable: true, schemaVersion: 1 };
        fail('not-found', 'Listing unavailable.');
      }
      return { record, schemaVersion: 1 };
    }
    if (action === 'person') {
      const uid = id(data.id), candidate = await account(db, uid, accounts);
      if (uid === request.auth?.uid) {
        if (data.allowUnavailable === true) return { record: null, unavailable: true, schemaVersion: 1 };
        fail('not-found', 'Member unavailable.');
      }
      const isBlocked = (own && candidate && request.auth) ? blocked(own, candidate, request.auth.uid, uid) : false;
      const eligible = candidate && !isBlocked ? await eligiblePerson(db, uid, candidate) : null;
      if (eligible) {
        const ctx = resolvePersonContextListing(viewerListing, eligible);
        return { record: projectPerson(uid, candidate, eligible.resolved, viewerProfile, ctx.candidateListing, ctx.viewerListing), schemaVersion: 1 };
      }
      if (!request.auth) {
        if (data.allowUnavailable === true) return { record: null, unavailable: true, schemaVersion: 1 };
        fail('not-found', 'Member unavailable.');
      }
      const context = await resolveInteraction({ auth: request.auth, data: { targetUid: uid } }, accounts);
      return { record: context.identity, schemaVersion: 1 };
    }
    const SEEDED_UIDS = new Set(['user_ananya_chennai', 'user_karthik_chennai', 'user_rohit_bengaluru']);
    const size = Math.min(24, Math.max(1, Number.isInteger(data.limit) ? data.limit : 12));
    const collection = isPeople ? 'users' : 'listings';
    let baseQuery = isPeople ? db.collection('users').where('roommateDiscoveryEnabled', '==', true) : db.collection('listings').where('status', '==', 'active');
    // Status eligibility for users is enforced via active()/eligiblePerson() because legacy signups may omit status.
    const rawCity = typeof data.city === 'string' ? data.city.trim() : '';
    const trimmedCity = text(rawCity, 64);
    const hasCityFilter = Boolean(trimmedCity) && !/^(all|all cities|all india)$/i.test(trimmedCity);
    const CITY_GROUPS = [
      ['Bengaluru', 'bengaluru', 'Bangalore', 'bangalore', 'BENGALURU', 'BANGALORE'],
      ['Mumbai', 'mumbai', 'Bombay', 'bombay', 'MUMBAI'],
      ['Chennai', 'chennai', 'Madras', 'madras', 'CHENNAI'],
      ['Kolkata', 'kolkata', 'Calcutta', 'calcutta', 'KOLKATA'],
      ['Pune', 'pune', 'Poona', 'poona', 'PUNE'],
      ['Kochi', 'kochi', 'Cochin', 'cochin', 'KOCHI'],
      ['Thiruvananthapuram', 'thiruvananthapuram', 'Trivandrum', 'trivandrum'],
      ['Gurugram', 'gurugram', 'Gurgaon', 'gurgaon', 'GURUGRAM', 'GURGAON'],
      ['Delhi', 'delhi', 'New Delhi', 'new delhi', 'Delhi NCR', 'delhi ncr', 'NCR', 'Noida', 'noida', 'Greater Noida', 'greater noida', 'Faridabad', 'faridabad', 'Ghaziabad', 'ghaziabad', 'Gurugram', 'gurugram', 'Gurgaon', 'gurgaon'],
    ];
    const cityVariantsForQuery = (cityName) => {
      const lower = cityName.toLowerCase();
      const matched = CITY_GROUPS.find(g => g.some(v => v.toLowerCase() === lower));
      const set = new Set([cityName, lower, cityName.charAt(0).toUpperCase() + cityName.slice(1).toLowerCase(), ...(matched || [])]);
      return [...set].filter(Boolean).slice(0, 30);
    };
    const cityVariants = hasCityFilter ? cityVariantsForQuery(trimmedCity) : [];
    const cityVariantSet = hasCityFilter ? new Set(cityVariants.map(c => c.toLowerCase())) : null;
    // For people, evaluate city match after resolving preferredCities and active live-in listings
    // so hosts/seekers whose top-level `city` differs or is empty are never dropped silently.
    if (hasCityFilter && !isPeople) baseQuery = cityVariants.length > 1 ? baseQuery.where('city', 'in', cityVariants) : baseQuery.where('city', '==', trimmedCity);
    baseQuery = isPeople ? baseQuery.orderBy('__name__') : baseQuery.orderBy('createdAt', 'desc');
    let startCursor = null;
    if (data.cursor) {
      const cursor = await db.doc(`${collection}/${id(data.cursor, 'cursor')}`).get();
      // A guessed private/draft cursor must not become a private-record or account-status oracle.
      if (!cursor.exists || (!isPeople && cursor.data().status !== 'active') || (isPeople && cursor.data().roommateDiscoveryEnabled !== true) || (!isPeople && hasCityFilter && !cityVariants.includes(cursor.data().city))) fail('failed-precondition', 'Refresh discovery to continue.');
      startCursor = cursor;
    }
    let records = [];
    let lastPage = { docs: [], size: 0 };
    let scannedTotal = 0;
    const maxBatchLoops = isPeople ? (hasCityFilter ? 8 : 4) : 1;
    for (let batchIdx = 0; batchIdx < maxBatchLoops; batchIdx++) {
      let query = startCursor ? baseQuery.startAfter(startCursor) : baseQuery;
      const page = await query.limit(size).get();
      lastPage = page;
      scannedTotal += page.size;
      if (!page.docs.length) break;
      // Limit parallel database work and preserve the query order/cursor. Account
      // reads are shared only within this request, never between members/requests.
      if (!isPeople) {
        const owners = page.docs.filter(snap => availableInventory(snap.data()) && !isDemoRecord(snap.data(), snap.id))
          .map(snap => snap.data().ownerId).filter(Boolean);
        if (owners.length && request.auth) owners.push(request.auth.uid);
        await preloadAccounts(db, owners, accounts);
      }
      const projected = new Array(page.docs.length); let next = 0;
      await Promise.all(Array.from({ length: Math.min(6, page.docs.length) }, async () => {
        while (next < page.docs.length) {
          const index = next++, snap = page.docs[index], candidate = snap.data();
          if (isPeople) {
            if (SEEDED_UIDS.has(snap.id) || snap.id.startsWith('demo_') || snap.id.startsWith('mock_')) continue;
            if (candidate.role === 'admin' || candidate.isAdmin === true) continue;
            if ((request.auth && snap.id === request.auth.uid) || (own && request.auth && blocked(own, candidate, request.auth.uid, snap.id))) continue;
            const eligible = await eligiblePerson(db, snap.id, candidate);
            if (eligible) {
              const ctx = resolvePersonContextListing(viewerListing, eligible);
              const personRecord = projectPerson(snap.id, candidate, eligible.resolved, viewerProfile, ctx.candidateListing, ctx.viewerListing);
              if (cityVariantSet) {
                const candCities = [
                  personRecord.city,
                  ...(Array.isArray(candidate.housingPreferences?.preferredCities) ? candidate.housingPreferences.preferredCities : []),
                  ...eligible.listings.filter(l => l.isLiveInRoom === true).map(l => l.city),
                ].map(c => String(c || '').trim().toLowerCase()).filter(Boolean);
                if (!candCities.some(c => cityVariantSet.has(c))) continue;
              }
              projected[index] = personRecord;
            }
          } else {
            const place = await visiblePlace(db, snap, accounts);
            if (place) projected[index] = await placeRecord(db, snap, place, request.auth, accounts);
          }
        }
      }));
      records = records.concat(projected.filter(Boolean));
      startCursor = page.docs.at(-1);
      if (records.length > 0 || page.size < size) break;
    }

    return { records, cursor: lastPage.docs.at(-1)?.id || null, hasMore: lastPage.size === size, scanned: scannedTotal, schemaVersion: 1 };
  }
  const interaction = request => resolveInteraction(request, new Map());
  return { read, interaction };
}
module.exports = { createDiscoveryGateway, projectPlace, projectPerson, isDemoRecord };
