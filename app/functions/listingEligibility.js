const { isPgFull } = require('./pgInventory');

function instant(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  return Number.isFinite(value?.seconds) ? value.seconds * 1000 : 0;
}

// Shared inventory gates. Callers separately authorize the viewer and owner.
// Older listings can lack a confirmation date or predate content review.
function availableInventory(place, now = Date.now()) {
  if (!place || place.status !== 'active' || place.isDeleted || place.ownerVerified === false || isPgFull(place)) return false;
  const anchor = instant(place.lastConfirmedAt) || instant(place.updatedAt) || instant(place.createdAt);
  const expiry = instant(place.expiresAt);
  return (!anchor || now - anchor < 45 * 86400000) && (!expiry || now < expiry)
    && (place.publicationVersion !== 2 || Boolean(place.contentApprovedVersion));
}

function publishedFor(place, owner, now) {
  return availableInventory(place, now) && (place.publicationVersion !== 2 || owner?.isVerified === true);
}

module.exports = { availableInventory, publishedFor };
