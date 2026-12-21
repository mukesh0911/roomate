import { answerValue, preferenceAnswers } from './preferenceSchema';
import { resolveUserHousingIntent } from './userIntent';

export const verificationCopy = 'Identity verified. Your listing appears in Explore once listing review is approved and availability is active.';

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

function instant(t: any) {
  return t?.toMillis?.() || (Number.isFinite(t?.seconds) ? t.seconds * 1000 : 0);
}
export function inventoryCopy(p: RecordData, now = Date.now()) {
  const anchor = instant(p.lastConfirmedAt) || instant(p.updatedAt) || instant(p.createdAt);
  const age = anchor ? Math.floor((now - anchor) / 86400000) : null;
  const expiry = instant(p.expiresAt);
  const full = Number.isInteger(p.bedCapacity) && (p.pgOccupants?.length || 0) >= p.bedCapacity;
  const expired = Boolean(expiry && expiry <= now);
  const stale = age !== null && age >= 45;
  const active = p.status === 'active' && !p.isDeleted && !full && !expired;
  const review = p.contentApprovedVersion ? 'Approved' : p.status === 'rejected' ? 'Rejected'
    : p.status === 'draft' ? 'Draft' : p.status === 'pending_verification' || p.publicationVersion === 2 ? 'In review' : 'Legacy listing';
  const freshness = age === null ? 'Confirmation date unknown' : stale ? 'Confirmation overdue' : 'Day ' + Math.max(0, age) + ' of 45';
  return {
    review, freshness, available: active && !stale && p.ownerVerified !== false && (p.publicationVersion !== 2 || !!p.contentApprovedVersion),
    availability: expired ? 'Expired' : p.status !== 'active' ? '' : full ? 'Full' : stale ? 'Stale' : 'Active',
    // Offer a reminder in the last week. Only the existing server action changes the clock.
    confirm: active && (age === null || age >= 38),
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
