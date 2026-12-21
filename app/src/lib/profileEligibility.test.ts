import { describe, expect, it } from 'vitest';
import {
  getMissingRoommatePublishFields,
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
    expect(isRoommateDiscoverable({ ...shared, role: null, roommateDiscoveryEnabled: true })).toBe(true);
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
});
