function isPgListing(listing) {
  return /pg|coliving|hostel/i.test([listing?.roomType, listing?.flatType, listing?.propertyType].filter(Boolean).join(' '));
}

function pgOccupants(listing) {
  return Array.isArray(listing?.pgOccupants) ? listing.pgOccupants : [];
}

function isPgFull(listing) {
  return isPgListing(listing) && Number.isInteger(listing.bedCapacity) && pgOccupants(listing).length >= listing.bedCapacity;
}

module.exports = { isPgListing, pgOccupants, isPgFull };
