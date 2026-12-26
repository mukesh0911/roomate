const crypto = require('node:crypto');
const { projectPlace, isDemoRecord } = require('./discoveryGateway');
const { resolveUserHousingIntent } = require('./sharedUserIntent');
const { canonicalSeekerFingerprint } = require('./sharedMatching');
const { roomFit, teamUpFit } = require('./sharedCompatibilityV3');
const { isPgListing, isPgFull } = require('./pgInventory');
const { availableInventory, publishedFor, freshnessDaysFor, DAY_MS } = require('./listingEligibility');
const CITY_ALIAS_CANON = {
  bangalore: 'bengaluru',
  madras: 'chennai',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  poona: 'pune',
  cochin: 'kochi',
  trivandrum: 'thiruvananthapuram',
  gurgaon: 'gurugram',
  'new delhi': 'delhi',
};
const canonical = v => {
  const s = String(v || '').trim().toLowerCase();
  return CITY_ALIAS_CANON[s] || s;
};
const roomTypeKey = v => canonical(v).replace(/^full flat$/, 'entire flat');
const slug = v => canonical(v).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ms = v => v?.toMillis?.() || (v?.seconds ? v.seconds * 1000 : 0);
const active = u => !!u && (u.status || 'active') === 'active';
const positive = v => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0;
function normalizePlace(p = {}) {
  const pg = isPgListing(p);
  const anchor = ms(p.lastConfirmedAt) || ms(p.updatedAt) || ms(p.createdAt);
  return {
    cityId: slug(p.city), localityId: slug(p.locality), category: pg ? 'pg' : 'rooms',
    rentAmount: positive(p.partnerShare || p.monthlyRent || p.totalRent),
    priceUnit: ['room', 'bed', 'property'].includes(p.priceUnit) ? p.priceUnit : 'unknown',
    roomType: p.roomType || '', furnishing: p.furnishing || '', eligibility: p.preferredGender || p.genderPreference || '',
    availableFromDay: /^\d{4}-\d{2}-\d{2}$/.test(p.availableFrom || '') ? p.availableFrom : /^(now|immediate|immediately)$/i.test(p.availableFrom || '') ? '0000-01-01' : '',
    createdAtMs: ms(p.createdAt), confirmedAtMs: anchor,
    public: p.status === 'active' && !isPgFull(p) && !isDemoRecord(p, p.id) && p.isDeleted !== true && p.ownerVerified !== false && (p.publicationVersion !== 2 || !!p.contentApprovedVersion),
    sourceRevision: ms(p.updatedAt), schemaVersion: 2,
  };
}
function personLocation(p) {
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const list = values => Array.isArray(values) ? values.map(clean).filter(Boolean) : [];
  const prefs = p.housingPreferences;
  const city = clean(p.city) || list(prefs?.preferredCities)[0] || '';
  const localities = [list(p.localities), list(prefs?.preferredLocalities), list([p.locality])].find(items => items.length) || [];
  return { city, localities };
}
function normalizePerson(p = {}) {
  const { city, localities } = personLocation(p);
  return { cityId: slug(city), localityIds: localities.map(slug).filter(Boolean),
    createdAtMs: ms(p.createdAt), public: active(p) && p.roommateDiscoveryConsentVersion === 1 && p.roommateDiscoveryEnabled === true,
    sourceRevision: ms(p.updatedAt), schemaVersion: 2 };
}
function createDiscoveryV2({ getDb, HttpsError, now = Date.now }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && !/[\/\s]/.test(id) && id !== '.' && id !== '..';
  async function project(collection, id) {
    const db = getDb(), source = db.doc(`${collection}/${id}`);
    const dest = db.doc(`${collection === 'listings' ? 'discoveryPlacesV2' : 'discoveryPeopleV2'}/${id}`);
    await db.runTransaction(async tx => {
      const snap = await tx.get(source);
      const data = snap.exists ? snap.data() : null;
      if (!snap.exists || (collection === 'users' && ['deleting', 'deleted'].includes(data?.status))) tx.delete(dest);
      else tx.set(dest, collection === 'listings' ? normalizePlace({ ...data, id: snap.id }) : normalizePerson(data));
    });
  }
  async function read(request) {
    const db = getDb(), data = request.data || {}, uid = request.auth?.uid;
    const [readiness, ownSnap] = await Promise.all([
      db.doc('discoveryConfig/v2').get(),
      uid ? db.doc(`users/${uid}`).get() : null,
    ]);
    if (readiness.data()?.operations?.discovery === false) fail('failed-precondition', 'Discovery is temporarily unavailable. Please try again later.');
    const action = data.action || 'places', people = action === 'people' || action === 'person';
    if (!['places', 'place', 'people', 'person'].includes(action)) fail('invalid-argument', 'Unsupported discovery action.');
    const own = ownSnap?.data();
    if (people && !uid) fail('unauthenticated', 'Sign in to browse people. Personal profiles are visible to members only.');
    if (people && !active(own)) fail('permission-denied', 'An active account is required to browse people.');
    const blocked = target => !!uid && ((own?.blockedUserIds || []).includes(target.uid) || (target.blockedUserIds || []).includes(uid));
    const readAt = now();
    const owners = new Map();
    let viewerHome;
    function getViewerHome() {
      viewerHome ??= db.collection('listings').where('ownerId', '==', uid).where('status', '==', 'active').limit(30).get().then(snapshot => {
        const places = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
          .filter(p => publishedFor(p, own, readAt) && !isDemoRecord(p, p.id));
        const resolved = resolveUserHousingIntent({ ...own, uid }, places);
        return places.find(p => p.id === resolved.associatedListingId && p.isLiveInRoom === true);
      });
      return viewerHome;
    }
    async function record(id) {
      if (!validId(id)) fail('invalid-argument', 'Invalid record ID.');
      const snap = await db.doc(`${people ? 'users' : 'listings'}/${id}`).get();
      if (!snap.exists) return null;
      const source = snap.data();
      if (people) {
        const { city, localities } = personLocation(source);
        if (!active(source) || source.roommateDiscoveryConsentVersion !== 1 || source.roommateDiscoveryEnabled !== true || typeof source.name !== 'string' || !source.name.trim() || !city || !localities.length || source.isAdmin === true || blocked({ ...source, uid: id }) || source.role === 'admin' || isDemoRecord(source, id)) return null;
        const listings = await db.collection('listings').where('ownerId', '==', id).where('status', '==', 'active').limit(30).get();
        const validListings = listings.docs.map(s => ({ ...s.data(), id: s.id })).filter(p => {
          const n = normalizePlace(p);
          return n.public && n.confirmedAtMs && publishedFor(p, source, readAt);
        });
        const resolved = resolveUserHousingIntent({ ...source, uid: id }, validListings);
        if (!resolved.isDiscoveryEligible) return null;
        const household = resolved.isLiveInHost ? validListings.find(p => p.id === resolved.associatedListingId) : null;
        const home = !household && uid !== id ? await getViewerHome() : null;
        const fit = uid === id ? null : household ? roomFit(own, household) : home ? roomFit(source, home) : teamUpFit(own, source);
        return { uid: id, name: source.name.slice(0, 80), avatar: safeImage(source.avatar), city, localities: localities.slice(0, 3),
          bio: String(source.bio || '').slice(0, 280), profession: String(source.profession || '').slice(0, 64),
          budget: positive(source.housingPreferences?.budgetMax || source.budget) || null,
          residentListingRent: household ? positive(household.partnerShare || household.monthlyRent || household.totalRent) || null : null,
          moveInDate: source.moveInDate || source.housingPreferences?.moveInTimeline || source.moveInTimeline || '',
          isVerified: source.isVerified === true, activeIntents: resolved.activeIntents,
          residentListingId: household?.id || null, compatibilityListingId: household?.id || home?.id || null, sourceRevision: ms(source.updatedAt), fit, schemaVersion: 2 };
      }
      const n = normalizePlace(source);
      if (!n.public || isDemoRecord(source, id) || !validId(source.ownerId) || !n.confirmedAtMs || !availableInventory(source, readAt)) return null;
      if (!owners.has(source.ownerId)) {
        owners.set(source.ownerId, db.doc('users/' + source.ownerId).get().then(snap => snap.data()));
      }
      const owner = await owners.get(source.ownerId);
      if (!active(owner) || isDemoRecord(owner, source.ownerId) || !publishedFor(source, owner, readAt)) return null;
      return { ...projectPlace(id, source, !!uid), ...n, availability: readAt - n.confirmedAtMs >= freshnessDaysFor(source).staleDays * DAY_MS ? 'needs_confirmation' : 'available',
        fit: uid && active(own) ? { ...roomFit(own, source), seekerFingerprint: canonicalSeekerFingerprint(own) } : null, schemaVersion: 2 };
    }
    if (['place', 'person'].includes(action)) {
      const result = await record(data.id);
      if (!result) fail('not-found', 'This listing or profile is unavailable. It may have been removed or made private.');
      return { record: result, schemaVersion: 2 };
    }
    if (readiness.data()?.ready !== true) fail('failed-precondition', 'Discovery is being prepared for this environment. Please try again shortly.');
    const input = data.filters || {};
    const f = {
      cityId: slug(input.cityId || input.city), localityId: slug(input.localityId || input.locality),
      category: ['rooms', 'pg'].includes(input.category) ? input.category : '',
      min: Number(input.min || 0), max: input.max == null || input.max === '' ? null : Number(input.max),
      priceUnit: ['room', 'bed', 'property'].includes(input.priceUnit) ? input.priceUnit : '',
      availableBy: input.availableBy || '', roomType: input.roomType || '', furnishing: input.furnishing || '', eligibility: input.eligibility || '',
      sort: ['rent_asc', 'rent_desc'].includes(input.sort) && !people ? input.sort : 'newest',
    };
    if (!Number.isFinite(f.min) || f.min < 0 || f.max !== null && (!Number.isFinite(f.max) || f.max < f.min) || f.availableBy && !/^\d{4}-\d{2}-\d{2}$/.test(f.availableBy)) fail('invalid-argument', 'Check your search filters.');
    if (f.sort !== 'newest' && !f.priceUnit) fail('invalid-argument', 'Choose a price unit before sorting by rent.');
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify([2, uid || '', action, f])).digest('hex').slice(0, 24);
    const size = Math.min(24, Math.max(1, Number.isInteger(data.limit) ? data.limit : 12));
    const order = f.sort === 'newest' ? 'createdAtMs' : 'rentAmount', direction = f.sort === 'rent_asc' ? 'asc' : 'desc';
    let query = db.collection(people ? 'discoveryPeopleV2' : 'discoveryPlacesV2').where('public', '==', true);
    if (f.cityId) query = query.where('cityId', '==', f.cityId);
    query = query.orderBy(order, direction).orderBy('__name__', direction);
    let cursor = null;
    if (data.cursor) {
      try { cursor = JSON.parse(Buffer.from(data.cursor, 'base64url').toString()); } catch { fail('failed-precondition', 'Refresh results to continue.'); }
      if (!Array.isArray(cursor) || cursor[0] !== fingerprint || !Number.isFinite(cursor[1]) || !validId(cursor[2])) fail('failed-precondition', 'Your search changed. Refresh results to continue.');
      query = query.startAfter(cursor[1], cursor[2]);
    }
    // Bounded server scan applies all filters before forming an output page.
    // Sparse pages retain a continuation, so missing matches never imply exhaustion.
    const records = []; let scanned = 0, last = null, exhausted = false;
    while (records.length < size && scanned < 240) {
      const batchSize = Math.min(24, 240 - scanned);
      const page = await query.limit(batchSize).get();
      if (!page.size) { exhausted = true; break; }
      // Hydrate at most four candidates at once. Consume in index order,
      // advancing the cursor only across records actually considered.
      for (let i = 0; i < page.docs.length && records.length < size;) {
        const batch = page.docs.slice(i, i + Math.min(4, size - records.length));
        i += batch.length;
        const projected = await Promise.all(batch.map(s => {
          const index = s.data();
          let matches = true;
          if (!people) matches = (!f.category || index.category === f.category) && (!f.localityId || index.localityId === f.localityId)
            && (!f.priceUnit || index.priceUnit === f.priceUnit) && index.rentAmount >= f.min && (f.max === null || index.rentAmount <= f.max)
            && (!f.availableBy || !!index.availableFromDay && index.availableFromDay <= f.availableBy)
            && (!f.roomType || roomTypeKey(index.roomType) === roomTypeKey(f.roomType)) && (!f.furnishing || canonical(index.furnishing) === canonical(f.furnishing)) && (!f.eligibility || canonical(index.eligibility) === canonical(f.eligibility));
          else matches = !f.localityId || (index.localityIds || []).includes(f.localityId);
          return matches && !(people && s.id === uid) ? record(s.id) : null;
        }));
        for (const [offset, result] of projected.entries()) {
          const s = batch[offset], index = s.data();
          scanned++;
          last = s;
          if (people) {
            // `record()` always re-reads authoritative users/{uid} state (consent, status, blocks, intent),
            // so allow fresh records even if sequential writes momentarily drift ahead of projectPersonV2.
            if (result && (!f.localityId || (result.localities || []).map(slug).includes(f.localityId))) {
              const effectiveBudget = result.budget || result.residentListingRent || 0;
              if ((!f.min || effectiveBudget >= f.min) && (f.max === null || (effectiveBudget > 0 && effectiveBudget <= f.max))) records.push(result);
            }
          } else if (result && result.sourceRevision === index.sourceRevision) {
            // Do not serve a stale place projection under old rent filters or ordering.
            records.push(result);
          }
        }
      }
      if (page.size < batchSize && last === page.docs.at(-1)) { exhausted = true; break; }
      if (records.length === size) break;
      query = query.startAfter(last.data()[order], last.id);
    }
    return { records, hasMore: !exhausted, cursor: !exhausted && last ? Buffer.from(JSON.stringify([fingerprint, last.data()[order], last.id])).toString('base64url') : null,
      scanned, schemaVersion: 2, scope: 'server-filtered', sort: f.sort };
  }
  return { read, project };
}
function safeImage(value) { return typeof value === 'string' && /^https?:\/\//.test(value) && value.length <= 4096 ? value : ''; }
module.exports = { createDiscoveryV2, normalizePlace, normalizePerson, slug };
