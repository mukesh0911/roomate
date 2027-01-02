// Keep destinations local. A notice can be authored by another member.
const categories = new Map([
  ['message', 'msg'], ['connect', 'req'], ['application', 'app'], ['verification', 'ver'],
  ['listing', 'listing'], ['listing_approved', 'listing'], ['listing_rejected', 'listing'],
  ['freshness_reminder', 'listing'], ['freshness', 'listing'], ['match', 'match'],
  ['safety', 'safe'], ['support_reply', 'support'], ['support', 'support'], ['welcome', 'welcome'],
]);

export function noticeKind(type: unknown) {
  return typeof type === 'string' ? categories.get(type) ?? 'info' : 'info';
}

type Application = { id?: string; listingId?: string; roomId?: string; ownerId?: string; hostUid?: string };
export function applicationForNotice<T extends Application>(
  notice: {applicationId?: string; listingId?: string}, applications: T[]
) {
  if (notice.applicationId) return applications.find(a => a?.id === notice.applicationId);
  if (!notice.listingId) return undefined;
  const matches = applications.filter(a => a?.listingId === notice.listingId);
  return matches.length === 1 ? matches[0] : undefined;
}
