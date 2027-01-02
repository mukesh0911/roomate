// Keep a single current grant for the existing Firestore rules. Retain the
// other sources by ID so closing one application can restore the previous one.
// The gateway still verifies the underlying document, both users and freshness.
function sources(pair) {
  if (!pair) return [];
  if (Array.isArray(pair.sources)) return pair.sources;
  if (!pair.listingId) return [];
  const { listingId, connectionId, applicationId } = pair;
  return [
    ...(applicationId ? [{ listingId, applicationId }] : []),
    ...(connectionId ? [{ listingId, connectionId }] : []),
  ];
}

function changeGrant(pair, source, remove = false) {
  const key = source.applicationId ? "applicationId" : "connectionId";
  const retained = sources(pair).filter(item => item[key] !== source[key]);
  if (!remove) retained.push(source);
  return retained.length ? { ...retained.at(-1), sources: retained } : null;
}

module.exports = { sources, changeGrant };
