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
  if (typeof value?.toMillis === 'function') return value.toMillis();
  return Number.isFinite(value?.seconds) ? value.seconds * 1000 : 0;
}

// Shared inventory gates. Callers separately authorize the viewer and owner.
// Rooms/flats expire after 14 days without confirmation; PG/coliving after 30 days.
function availableInventory(place, now = Date.now()) {
  if (!place || place.status !== 'active' || place.isDeleted || place.ownerVerified === false || isPgFull(place)) return false;
  const anchor = instant(place.lastConfirmedAt) || instant(place.updatedAt) || instant(place.createdAt);
  const expiry = instant(place.expiresAt);
  const { expireDays } = freshnessDaysFor(place);
  return (!anchor || now - anchor < expireDays * DAY_MS) && (!expiry || now < expiry)
    && (place.publicationVersion !== 2 || Boolean(place.contentApprovedVersion));
}

function publishedFor(place, owner, now) {
  return availableInventory(place, now) && (place.publicationVersion !== 2 || owner?.isVerified === true);
}

module.exports = { availableInventory, publishedFor, freshnessDaysFor, FRESHNESS_POLICY, DAY_MS };
