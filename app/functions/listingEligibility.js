const { isPgListing, isPgFull } = require('./pgInventory');

const DAY_MS = 86400000;
const FRESHNESS_POLICY = {
  ROOM_STALE_DAYS: 10,
  ROOM_EXPIRE_DAYS: 14,
  PG_STALE_DAYS: 25,
  PG_EXPIRE_DAYS: 30,
};

function freshnessDaysFor(place) {
  return isPgListing(place)
    ? { staleDays: FRESHNESS_POLICY.PG_STALE_DAYS, expireDays: FRESHNESS_POLICY.PG_EXPIRE_DAYS }
    : { staleDays: FRESHNESS_POLICY.ROOM_STALE_DAYS, expireDays: FRESHNESS_POLICY.ROOM_EXPIRE_DAYS };
}

function instant(value) {
  if (Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value?.toMillis === 'function') return value.toMillis();
  return Number.isFinite(value?.seconds) ? value.seconds * 1000 : 0;
}

function expiredDeadline(place, now = Date.now()) {
  if (place.expiresAt == null) return false;
  const deadline = instant(place.expiresAt);
  return !Number.isFinite(deadline) || deadline <= now;
}

// Shared inventory gates. Callers separately authorize the viewer and owner.
// Rooms/flats expire after 14 days without confirmation; PG/coliving after 30 days.
function availableInventory(place, now = Date.now()) {
  if (!place || place.status !== 'active' || place.isDeleted || place.ownerVerified === false || isPgFull(place)) return false;
  const anchor = instant(place.lastConfirmedAt) || instant(place.updatedAt) || instant(place.createdAt);
  const { expireDays } = freshnessDaysFor(place);
  return (!anchor || now - anchor < expireDays * DAY_MS) && !expiredDeadline(place, now)
    && (place.publicationVersion !== 2 || Boolean(place.contentApprovedVersion));
}

function publishedFor(place, owner, now) {
  return availableInventory(place, now) && (place.publicationVersion !== 2 || owner?.isVerified === true);
}

// Explicit selections must not depend on the order or size of the owner's inventory.
// The caller still applies publication, freshness and viewer-specific checks.
async function residentListings(db, uid, profile, transaction) {
  const read = ref => transaction ? transaction.get(ref) : ref.get();
  const selected = profile.housingPreferences?.associatedListingId || profile.associatedListingId;
  if (selected) {
    if (typeof selected !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(selected)) return [];
    const doc = await read(db.doc('listings/' + selected));
    const listing = doc.exists ? doc.data() : null;
    if (listing?.ownerId !== uid || listing.isLiveInRoom !== true) return [];
    return [{ ...listing, id: doc.id }];
  }
  // A canonical seeker without a selected home cannot contribute a household
  // to matching. Legacy profiles still require the live-in lookup.
  const goals = profile.housingPreferences?.activeIntents;
  if (Array.isArray(goals) && goals.length && goals.every(goal => goal === 'team_up' || goal === 'find_room')
      && profile.ownerType !== 'owner_flatmate') return [];
  const snapshots = await read(db.collection('listings').where('ownerId', '==', uid)
    .where('status', '==', 'active').where('isLiveInRoom', '==', true).limit(31));
  // Never infer a unique residence from truncated results. Explicit lookup above
  // still works regardless of how many properties the owner manages.
  if (snapshots.docs.length > 30) return [];
  return snapshots.docs.map(doc => ({ ...doc.data(), id: doc.id }));
}

module.exports = { instant, expiredDeadline, residentListings, availableInventory, publishedFor, freshnessDaysFor, FRESHNESS_POLICY, DAY_MS };
