import type { UserProfile } from '@/hooks/useAuth';

type ProfileLike = Partial<Pick<UserProfile,
  'ownerType' | 'status' | 'name' | 'city' | 'localities' | 'bio' | 'housingPreferences' | 'quizAnswers' | 'personalLifestyle' | 'preferencesV2' | 'roommateDiscoveryEnabled' | 'roommateDiscoveryConsentVersion' | 'role'
 >> & { isActivelySearching?: boolean; isAdmin?: boolean };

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
  return hasConfirmedRoommateConsent(profile) && hasSharedProfileEssentials(profile)
    && hasCompatibilityAnswers(profile) && (!profile?.status || profile.status === 'active');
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

export const ROOMMATE_FIELD_LABELS: Record<MissingRoommatePublishField, string> = {
  name: 'Full name',
  city: 'City',
  localities: 'Locality',
  bio: 'Short intro',
  goal: 'Roommate goal',
};

/**
 * Counts distinct answered lifestyle habits across legacy quizAnswers,
 * personalLifestyle (v1), and preferencesV2 (v2).
 */
export function countPersonalHabitAnswers(profile: ProfileLike | null | undefined): number {
  const keys = new Set<string>();
  const quiz = profile?.quizAnswers;
  if (quiz && typeof quiz === 'object' && !Array.isArray(quiz)) {
    for (const [k, v] of Object.entries(quiz)) {
      if (v && !['food_pref', 'smoking'].includes(k)) keys.add(k === 'smoke' ? 'smoking' : k === 'clean' ? 'cleanliness' : k);
    }
  }
  const v1 = profile?.personalLifestyle?.version === 1 ? profile.personalLifestyle.answers : null;
  if (v1 && typeof v1 === 'object') {
    for (const [k, v] of Object.entries(v1)) {
      if (v) keys.add(k);
    }
  }
  const prefAnswers = profile?.preferencesV2?.schemaVersion === 2 ? profile.preferencesV2.answers : null;
  if (prefAnswers && typeof prefAnswers === 'object') {
    for (const [k, v] of Object.entries(prefAnswers)) {
      if (k.startsWith('personal.') && (v as any)?.state === 'answered') keys.add(k.slice('personal.'.length));
    }
  }
  return keys.size;
}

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

export interface RoommateVisibilityStatus {
  host: boolean;
  team: boolean;
  eligible: boolean;
  isVisible: boolean;
  needsConsentConfirm: boolean;
  missingFields: MissingRoommatePublishField[];
  missingHabitsCount: number;
  canPublishNow: boolean;
  hasActiveLiveInListing: boolean;
  summaryText: string;
}

/**
 * Single source of truth for whether a member's profile can appear in the
 * Roommates discovery tab, which exact prerequisites are still missing, and
 * what copy/CTA to show across Preferences, Privacy, and Explore.
 */
export function getRoommateVisibilityStatus(
  profile: ProfileLike | null | undefined,
  options?: {
    hasActiveLiveInListing?: boolean;
    extraIntents?: string[] | null;
    draftOverrides?: {
      name?: string;
      city?: string;
      localities?: string[];
      bio?: string;
      intents?: string[];
    };
  },
): RoommateVisibilityStatus {
  const hasActiveLiveInListing = options?.hasActiveLiveInListing === true && profile?.ownerType !== 'landlord';
  const overrides = options?.draftOverrides;
  const effectiveProfile: ProfileLike = {
    ...(profile || {}),
    ...(overrides?.name !== undefined ? { name: overrides.name } : {}),
    ...(overrides?.city !== undefined ? { city: overrides.city } : {}),
    ...(overrides?.localities !== undefined ? { localities: overrides.localities } : {}),
    ...(overrides?.bio !== undefined ? { bio: overrides.bio } : {}),
  };
  const extraIntents = [
    ...(Array.isArray(options?.extraIntents) ? options!.extraIntents! : []),
    ...(Array.isArray(overrides?.intents) ? overrides!.intents! : []),
    ...(hasActiveLiveInListing ? ['have_room'] : []),
  ];
  const missingFields = getMissingRoommatePublishFields(effectiveProfile, extraIntents);
  const intents = [...(profile?.housingPreferences?.activeIntents || []), ...extraIntents];
  const team = intents.includes('team_up');
  const host = hasActiveLiveInListing && intents.includes('have_room');
  const paused = profile?.isActivelySearching === false || profile?.housingPreferences?.isActivelySearching === false;
  const restricted = profile?.isAdmin === true || Boolean(profile?.status && profile.status !== 'active');
  const eligible = !paused && !restricted;
  const canPublishNow = eligible && missingFields.length === 0 && (host || team);
  const needsConsentConfirm = needsRoommateConsentConfirmation(profile);
  const isVisible = hasConfirmedRoommateConsent(profile) && canPublishNow
    && Boolean(profile?.housingPreferences?.activeIntents?.some(intent =>
      intent === 'team_up' || (host && intent === 'have_room')));
  const missingHabitsCount = Math.max(0, 5 - countPersonalHabitAnswers(profile));

  let summaryText: string;
  if (restricted) {
    summaryText = 'Your account must be active to appear in Roommates.';
  } else if (paused) {
    summaryText = 'Your search is paused. Resume it before showing your profile.';
  } else if (isVisible) {
    summaryText = host
      ? 'Your live-in host card is visible in Roommates (hidden from your own feed).'
      : 'People looking for a home together can find your Team Up profile.';
  } else if (!team && !host && intents.includes('have_room')) {
    summaryText = 'A host profile needs one active live-in listing. Check availability in My listings.';
  } else if (missingFields.length > 0) {
    const labels = missingFields.map(f => ROOMMATE_FIELD_LABELS[f].toLowerCase());
    const joined = labels.length === 1
      ? labels[0]
      : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
    summaryText = `Add ${joined} to appear in Roommates.`;
  } else if (needsConsentConfirm) {
    summaryText = 'Confirm consent once to keep your profile visible in Roommates.';
  } else {
    summaryText = host ? 'Show your host profile with your live-in listing.'
      : 'Team Up lets others find you to look for a home together.';
  }

  return {
    isVisible,
    eligible,
    host,
    team,
    needsConsentConfirm,
    missingFields,
    missingHabitsCount,
    canPublishNow,
    hasActiveLiveInListing,
    summaryText,
  };
}
