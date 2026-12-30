import { getAvailabilityState, getFreshnessAnchorMs, hasExplicitExpiry, formatRelativeDays } from './listingFreshness';
import { answerValue, preferenceAnswers } from './preferenceSchema';
import { resolveUserHousingIntent } from './userIntent';

export const verificationCopy = 'ID verified. Your room appears in Explore once approved and set to active.';

export function genderChoice(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ['Male', 'Female', 'Non-binary', 'Prefer not to say', 'Any'].find(label => label.toLowerCase() === normalized) || '';
}

type RecordData = Record<string, any>;
export function preferenceControls(profile: RecordData | null) {
  const a = preferenceAnswers(profile);
  const choice = (key: string, labels: Record<string, string>) => labels[answerValue(a, key)] || '';
  return {
    occupancy: choice('search.occupancy', { single: 'Single', shared: 'Shared', any: 'Any' }),
    petOwner: choice('personal.petsOwnership', { has_pets: 'Yes', none: 'No' }),
    petComfort: choice('desired.pets', { accepts: 'Yes', not_accepts: 'No', allergy: 'No', any: 'Any' }),
  };
}

export function missingMatchCopy(profile: RecordData, d: RecordData) {
  if (!profile?.name?.trim() || !profile.city?.trim() || !profile.localities?.length) return '';
  const fields = [];
  if (!d.b?.[1] || !(profile.housingPreferences?.budgetMax || profile.budget || answerValue(preferenceAnswers(profile), 'search.budgetMax'))) fields.push('a maximum budget');
  if (!d.types?.length && answerValue(preferenceAnswers(profile), 'search.roomTypes') !== 'any') fields.push('place type');
  if (!d.occupancy) fields.push('occupancy');
  const habits = [['diet','diet'],['smoke','smoking'],['sleep','sleep schedule'],['guests','guest habits'],['clean','cleanliness']];
  const missing = habits.filter(([key]) => !d[key]).map(([, label]) => label);
  const hints = [];
  if (fields.length) hints.push('Add ' + fields.join(', ') + ' to unlock Room Match scores.');
  if (missing.length) hints.push('For live-in homes, complete ' + missing.join(', ') + '.');
  if (!d.petOwner) hints.push('No-pets homes need your pet ownership answer.');
  if (!d.ug) hints.push('Gender-restricted homes need your gender.');
  return hints.join(' ');
}

const labels: Record<string, string> = {
  'Rent exceeds budget': 'Over budget',
  'Different cities': 'Different city',
  'Listing gender requirement differs': 'Gender requirement',
  'Diet conflicts with kitchen rules': 'Veg-only rule',
  'Smoking conflicts with house rules': 'Smoke-free rule',
  'Pets conflict with house rules': 'No pets rule',
  'Different room type': 'Different room type',
  'Different occupancy': 'Different occupancy',
};
export function conflictCopy(fit?: RecordData | null) {
  const reasons: string[] = fit?.conflicts ?? fit?.caveats ?? [];
  return [...new Set(reasons.map(reason => labels[reason]).filter(Boolean))].join(' · ');
}

export function inventoryCopy(p: RecordData, now = Date.now()) {
  const anchor = getFreshnessAnchorMs(p);
  const status = getAvailabilityState(p, now);
  const expired = hasExplicitExpiry(p, now);
  const stale = status === 'expired' && !expired;
  const pending = p.ownerVerified === false || (p.publicationVersion === 2 && !p.contentApprovedVersion);
  const active = !pending && p.status === 'active' && !p.isDeleted && status !== 'closed' && !expired;
  const review = p.contentApprovedVersion ? 'Approved' : p.status === 'rejected' ? 'Rejected'
    : p.status === 'draft' ? 'Draft' : p.status === 'pending_verification' || p.publicationVersion === 2 ? 'In review' : 'Legacy listing';
  const activity = p.lastConfirmedAt ? 'Confirmed' : 'Updated';
  const freshness = !anchor ? 'Confirmation date unknown' : stale ? 'Confirmation overdue'
    : activity + ' ' + formatRelativeDays(anchor, now);
  return {
    review, freshness, available: active && !stale,
    availability: expired ? 'Expired' : p.status !== 'active' ? '' : status === 'closed' ? (p.isDeleted ? 'Removed' : 'Full') : pending ? 'Awaiting approval' : stale ? 'Stale' : 'Active',
    confirm: active && (status === 'needs_confirmation' || stale),
  };
}

export function visibilityCopy(profile: RecordData, listings: RecordData[], show: boolean, join: boolean) {
  const prefs = profile.housingPreferences || {};
  const proposed = join ? { ...profile, housingPreferences: { ...prefs, activeIntents: [...resolveUserHousingIntent(profile).activeIntents, 'team_up'] } } : profile;
  const homes = listings.filter(p => inventoryCopy(p).available && (p.publicationVersion !== 2 || profile.isVerified === true));
  const intent = resolveUserHousingIntent({ ...proposed, roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1 }, homes as Parameters<typeof resolveUserHousingIntent>[1], { allowFindRoomSeekers: false });
  const roles = [intent.isTeamUpSeeker && 'Team Up', intent.isLiveInHost && 'Live-in Host'].filter(Boolean);
  if (!intent.isDiscoveryEligible || !roles.length) {
    if (['admin','banned','suspended','inactive_search'].includes(intent.discoveryIneligibilityReason || '')) return 'Hidden — this account is not eligible for discovery.';
    return 'Hidden — enable Team Up or link a live-in room to appear.';
  }
  if (!show) return 'Hidden — turn on visibility to appear as ' + roles.join(' and ') + '.';
  if (!profile.name?.trim() || !profile.bio?.trim() || (!intent.isLiveInHost && (!profile.city || !profile.localities?.length))) return 'Hidden — complete your name, city, locality and short intro before sharing.';
  return 'Visible in Roommates as ' + roles.join(' and ') + '.';
}
