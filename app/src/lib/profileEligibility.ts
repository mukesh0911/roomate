import type { UserProfile } from '@/hooks/useAuth';

type ProfileLike = Partial<Pick<UserProfile,
  'name' | 'city' | 'localities' | 'bio' | 'housingPreferences' | 'quizAnswers' | 'personalLifestyle' | 'preferencesV2' | 'roommateDiscoveryEnabled' | 'roommateDiscoveryConsentVersion' | 'role'
>>;

/**
 * The minimum shared profile required to use authenticated marketplace actions.
 * It deliberately does not depend on a permanent seeker/owner account mode.
 */
export function hasSharedProfileEssentials(profile: ProfileLike | null | undefined): boolean {
  if (!profile) return false;
  const name = typeof profile.name === 'string' ? profile.name.trim() : '';
  const city = typeof profile.city === 'string' ? profile.city.trim() : '';
  const localities = Array.isArray(profile.localities)
    ? profile.localities.filter((locality): locality is string => typeof locality === 'string' && locality.trim().length > 0)
    : [];
  return name.length > 0 && city.length > 0 && localities.length > 0;
}

export function hasCompatibilityAnswers(profile: ProfileLike | null | undefined): boolean {
  const answers = profile?.quizAnswers;
  if (answers && typeof answers === 'object' && !Array.isArray(answers) && Object.keys(answers).length >= 5) return true;
  const v2 = profile?.personalLifestyle?.version === 1 ? profile.personalLifestyle.answers : null;
  if (v2 && typeof v2 === 'object' && Object.keys(v2).filter(k => Boolean(v2[k])).length >= 5) return true;
  const prefAnswers = profile?.preferencesV2?.schemaVersion === 2 ? profile.preferencesV2.answers : null;
  if (prefAnswers && typeof prefAnswers === 'object') {
    const personalCount = Object.entries(prefAnswers).filter(([k, v]) => k.startsWith('personal.') && (v as any)?.state === 'answered').length;
    if (personalCount >= 5) return true;
  }
  return false;
}

/**
 * Roommate discovery always requires a deliberate opt-in. Legacy seeker data
 * is retained privately but is never interpreted as consent to publish it.
 */
export function isRoommateDiscoverable(profile: ProfileLike | null | undefined): boolean {
  if (!hasSharedProfileEssentials(profile) || !hasCompatibilityAnswers(profile)) return false;
  return profile?.roommateDiscoveryEnabled === true;
}

/**
 * Matches server-side discoveryGateway.js & discoveryV2.js consent enforcement:
 * a profile is only live in Roommates when BOTH enabled AND consentVersion === 1.
 */
export function hasConfirmedRoommateConsent(profile: ProfileLike | null | undefined): boolean {
  return profile?.roommateDiscoveryEnabled === true && profile?.roommateDiscoveryConsentVersion === 1;
}

/**
 * True for legacy accounts where visibility was enabled before explicit
 * consent-version tracking (enabled === true, consentVersion !== 1).
 */
export function needsRoommateConsentConfirmation(profile: ProfileLike | null | undefined): boolean {
  return profile?.roommateDiscoveryEnabled === true && profile?.roommateDiscoveryConsentVersion !== 1;
}

export type MissingRoommatePublishField = 'name' | 'city' | 'localities' | 'bio' | 'goal';

/**
 * Mirrors preferenceService.js publish preconditions exactly so the UI can
 * guide users directly to the missing field instead of showing a generic error.
 */
export function getMissingRoommatePublishFields(
  profile: ProfileLike | null | undefined,
  extraIntents?: string[] | null,
): MissingRoommatePublishField[] {
  const missing: MissingRoommatePublishField[] = [];
  const name = typeof profile?.name === 'string' ? profile.name.trim() : '';
  const city = typeof profile?.city === 'string' ? profile.city.trim() : '';
  const localities = Array.isArray(profile?.localities)
    ? profile.localities.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
    : [];
  const bio = typeof profile?.bio === 'string' ? profile.bio.trim() : '';
  const profileIntents = Array.isArray(profile?.housingPreferences?.activeIntents)
    ? profile.housingPreferences.activeIntents
    : [];
  const intents = [...new Set([...(Array.isArray(extraIntents) ? extraIntents : []), ...profileIntents])];
  if (!name) missing.push('name');
  if (!city) missing.push('city');
  if (localities.length === 0) missing.push('localities');
  if (!bio) missing.push('bio');
  if (!intents.some(i => i === 'team_up' || i === 'have_room')) missing.push('goal');
  return missing;
}
