import { describe, expect, it } from 'vitest';
import {
  countPersonalHabitAnswers,
  getMissingRoommatePublishFields,
  getRoommateVisibilityStatus,
  hasConfirmedRoommateConsent,
  hasSharedProfileEssentials,
  isRoommateDiscoverable,
  needsRoommateConsentConfirmation,
} from './profileEligibility';

const shared = {
  name: 'Asha Rao',
  city: 'Bengaluru',
  localities: ['Indiranagar'],
  quizAnswers: { sleep: 'early', food: 'veg', smoking: 'never', guests: 'sometimes', work: 'hybrid' },
};

describe('shared profile and roommate-discovery eligibility', () => {
  it('requires name, city, and a preferred locality for shared completion', () => {
    expect(hasSharedProfileEssentials(shared)).toBe(true);
    expect(hasSharedProfileEssentials({ ...shared, localities: [] })).toBe(false);
    expect(hasSharedProfileEssentials({ ...shared, city: ' ' })).toBe(false);
  });

  it('requires an explicit opt-in for a new profile', () => {
    expect(isRoommateDiscoverable({ ...shared, role: null })).toBe(false);
    expect(isRoommateDiscoverable({ ...shared, role: null, roommateDiscoveryEnabled: true })).toBe(false);
    expect(isRoommateDiscoverable({ ...shared, role: null, roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1 })).toBe(true);
  });

  it('keeps completed legacy seeker profiles private until consent is recorded', () => {
    expect(isRoommateDiscoverable({ ...shared, role: 'seeker' })).toBe(false);
    expect(isRoommateDiscoverable({ ...shared, role: 'owner' })).toBe(false);
  });

  it('never makes a listing owner discoverable merely because they own a listing', () => {
    expect(isRoommateDiscoverable({ ...shared, role: 'owner' })).toBe(false);
  });

  it('requires consentVersion === 1 for server-live roommate visibility', () => {
    expect(hasConfirmedRoommateConsent({ roommateDiscoveryEnabled: true })).toBe(false);
    expect(hasConfirmedRoommateConsent({ roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1 })).toBe(true);
    expect(hasConfirmedRoommateConsent({ roommateDiscoveryEnabled: false, roommateDiscoveryConsentVersion: 1 })).toBe(false);

    expect(needsRoommateConsentConfirmation({ roommateDiscoveryEnabled: true })).toBe(true);
    expect(needsRoommateConsentConfirmation({ roommateDiscoveryEnabled: true, roommateDiscoveryConsentVersion: 1 })).toBe(false);
    expect(needsRoommateConsentConfirmation({ roommateDiscoveryEnabled: false })).toBe(false);
  });

  it('lists exact missing publish fields matching preferenceService preconditions', () => {
    expect(getMissingRoommatePublishFields({
      name: 'Asha',
      city: 'Chennai',
      localities: ['Anna Nagar'],
      bio: '',
      housingPreferences: { activeIntents: ['have_room'] },
    })).toEqual(['bio']);

    expect(getMissingRoommatePublishFields({
      name: 'Asha',
      city: 'Chennai',
      localities: ['Anna Nagar'],
      bio: 'Working professional looking for a chill flatmate.',
      housingPreferences: { activeIntents: ['find_room'] },
    })).toEqual(['goal']);

    expect(getMissingRoommatePublishFields({
      name: 'Asha',
      city: 'Chennai',
      localities: ['Anna Nagar'],
      bio: 'Working professional looking for a chill flatmate.',
      housingPreferences: { activeIntents: ['team_up'] },
    })).toEqual([]);
  });

  it('counts personal habits across legacy, v1, and v2 schemas', () => {
    expect(countPersonalHabitAnswers({
      quizAnswers: { diet: 'Vegetarian', food_pref: 'veg', smoke: 'Non-smoker', smoking: 'never' },
      personalLifestyle: { version: 1, answers: { sleep: 'early' } },
      preferencesV2: { schemaVersion: 2, revision: 1, answers: { 'personal.guests': { state: 'answered', value: 'rarely' } } },
    })).toBe(4);
  });

  it('computes dynamic visibility status with draft overrides and live-in host auto-goal', () => {
    const findOnly = {
      name: 'Asha',
      city: 'Chennai',
      localities: ['Anna Nagar'],
      bio: '',
      roommateDiscoveryEnabled: false,
      housingPreferences: { activeIntents: ['find_room' as const] },
    };
    const withoutLiveIn = getRoommateVisibilityStatus(findOnly);
    expect(withoutLiveIn.missingFields).toEqual(['bio', 'goal']);
    expect(withoutLiveIn.canPublishNow).toBe(false);
    expect(withoutLiveIn.summaryText).toContain('short intro');
    expect(withoutLiveIn.summaryText).toContain('roommate goal');

    const withLiveIn = getRoommateVisibilityStatus(findOnly, { hasActiveLiveInListing: true });
    expect(withLiveIn.missingFields).toEqual(['bio']);
    expect(withLiveIn.canPublishNow).toBe(false);

    const withDraftBio = getRoommateVisibilityStatus(findOnly, {
      hasActiveLiveInListing: true,
      draftOverrides: { bio: 'Calm software engineer living in Anna Nagar.' },
    });
    expect(withDraftBio.missingFields).toEqual([]);
    expect(withDraftBio.canPublishNow).toBe(true);

    const legacyEnabled = getRoommateVisibilityStatus({
      ...findOnly,
      bio: 'Calm software engineer living in Anna Nagar.',
      roommateDiscoveryEnabled: true,
      housingPreferences: { activeIntents: ['team_up' as const] },
    });
    expect(legacyEnabled.isVisible).toBe(false);
    expect(legacyEnabled.needsConsentConfirm).toBe(true);

    const live = getRoommateVisibilityStatus({
      ...findOnly,
      bio: 'Calm software engineer living in Anna Nagar.',
      roommateDiscoveryEnabled: true,
      roommateDiscoveryConsentVersion: 1,
      housingPreferences: { activeIntents: ['have_room' as const] },
    }, { hasActiveLiveInListing: true });
    expect(live.isVisible).toBe(true);
    expect(live.summaryText).toContain('hidden from your own feed');
  });
  it('separates listing ownership, Team Up, consent and a paused search', () => {
    const host = { ...shared, bio: 'Working nearby', roommateDiscoveryEnabled: true,
      roommateDiscoveryConsentVersion: 1, housingPreferences: {activeIntents:['have_room' as const]} };
    expect(getRoommateVisibilityStatus(host)).toMatchObject({isVisible:false, canPublishNow:false});
    expect(getRoommateVisibilityStatus(host, {hasActiveLiveInListing:true}).isVisible).toBe(true);
    expect(getRoommateVisibilityStatus(host, {draftOverrides:{intents:["team_up"]}}).isVisible).toBe(false);
    const team = { ...host, housingPreferences:{activeIntents:['team_up' as const]} };
    expect(getRoommateVisibilityStatus(team).isVisible).toBe(true);
    expect(getRoommateVisibilityStatus({...team, status:'suspended'}).isVisible).toBe(false);
    expect(getRoommateVisibilityStatus({...team, housingPreferences:{...team.housingPreferences, isActivelySearching:false}}).isVisible).toBe(false);
    expect(getRoommateVisibilityStatus({...team, roommateDiscoveryEnabled:false}).isVisible).toBe(false);
  });
});
