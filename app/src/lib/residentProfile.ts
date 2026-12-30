import { inventoryCopy } from './discoveryCopy';

type Profile = {
  uid?: string;
  ownerType?: string;
  isVerified?: boolean;
  associatedListingId?: string;
  housingPreferences?: { activeIntents?: string[]; associatedListingId?: string };
};
type Home = { id: string; f: Record<string, unknown>; st: string; t?: string; loc?: string };

export function residentHomes<T extends Home>(profile: Profile | null, listings: T[], now = Date.now()) {
  const choices = listings.filter(item => profile?.uid && profile.ownerType !== 'landlord'
    && item.st === 'Active' && item.f?.ownerId === profile.uid && item.f.isLiveInRoom === true
    && (item.f.publicationVersion !== 2 || profile.isVerified === true)
    && inventoryCopy(item.f, now).available);
  const id = profile?.housingPreferences?.associatedListingId || profile?.associatedListingId;
  const selected = id ? choices.find(item => item.id === id) : choices.length === 1 ? choices[0] : undefined;
  return { choices, selected };
}

type Consent = { goal: 'team_up' | 'have_room'; listingId?: string; name?: string; city?: string; localities?: string[]; bio?: string };

// Keep profile publication separate from saved search criteria and the onboarding goal.
export function consentChange(profile: Profile, input: Consent, listings: Home[]) {
  if (input.goal === 'have_room' && !residentHomes(profile, listings).choices.some(home => home.id === input.listingId)) {
    return null;
  }
  const activeIntents = Array.from(new Set([...(profile.housingPreferences?.activeIntents ?? []), input.goal]));
  return {
    roommateDiscoveryEnabled: true,
    ...(input.name?.trim() && { name: input.name.trim() }),
    ...(input.city?.trim() && { city: input.city.trim() }),
    ...(input.localities?.length && { localities: input.localities.slice(0, 3) }),
    ...(input.bio?.trim() && { bio: input.bio.trim() }),
    housingPreferences: {
      activeIntents,
      ...(input.goal === 'have_room' && { associatedListingId: input.listingId }),
    },
  };
}
