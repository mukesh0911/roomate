import { describe, expect, it } from 'vitest';
import { getSafeReturnDestination } from './roleNavigation';
import { isRoommateDiscoverable } from './profileEligibility';
import { resolveUserHousingIntent } from './userIntent';
describe('progressive setup and safe return journeys', () => {
  it.each(['//example.com', '/%2fexample.com', '/\\example.com', '/%5cexample.com', '/login?returnTo=/explore', '/onboarding/preferences', '/explore%0a', '/unknown'])('rejects unsafe or unsupported destination %s', value => {
    expect(getSafeReturnDestination(value)).toBeNull();
  });
  it('retains query parameters and encoded spaces for supported searches', () => {
    expect(getSafeReturnDestination('/explore?city=Delhi%20NCR&room=abc')).toBe('/explore?city=Delhi%20NCR&room=abc');
  });
  it('allows an opted-in profile without a quiz and never infers opt-in from a role', () => {
    const p = { name: 'Meera', city: 'Pune', localities: ['Baner'], quizAnswers: {} };
    expect(isRoommateDiscoverable({ ...p, roommateDiscoveryEnabled: true })).toBe(true);
    expect(isRoommateDiscoverable({ ...p, role: 'owner' })).toBe(false);
  });
  it('honours an explicitly empty canonical intent set instead of restoring legacy intent', () => {
    const result = resolveUserHousingIntent({ uid: 'me', housingIntent: 'team_up', housingPreferences: { activeIntents: [] } });
    expect(result.activeIntents).toEqual([]); expect(result.isDiscoveryEligible).toBe(false);
  });
});

 it('explicit residence evidence overrides an old landlord label without publishing absentee landlords', () => {
   const profile = { uid: 'host', role: 'owner', ownerType: 'landlord', roommateDiscoveryEnabled: true, housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'home' } };
   const home = { id: 'home', ownerId: 'host', status: 'active', isLiveInRoom: true };
   expect(resolveUserHousingIntent(profile, [home]).isLiveInHost).toBe(true);
   expect(resolveUserHousingIntent(profile, [home]).isDiscoveryEligible).toBe(true);
   expect(resolveUserHousingIntent(profile, [{ ...home, isLiveInRoom: false }]).isDiscoveryEligible).toBe(false);
 });
 it('clearing canonical intents cannot revive a legacy resident-host goal', () => {
   const profile = { uid: 'host', role: 'owner', ownerType: 'owner_flatmate', roommateDiscoveryEnabled: true, housingPreferences: { activeIntents: [] } };
   expect(resolveUserHousingIntent(profile, [{ id: 'home', ownerId: 'host', status: 'active', isLiveInRoom: true }]).isDiscoveryEligible).toBe(false);
 });
