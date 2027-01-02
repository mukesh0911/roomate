import { describe, expect, it } from 'vitest';
import { managedType, pgHasMeals, pgOccupancy, candidateListingId, searchBudget, stayDetails, visibleAlerts } from './discoveryDisplay';
import { buildManageListingFields, mapFirestorePG, mapFirestoreUser } from './nestmateBackend';

describe('discovery, preferences and inbox display', () => {
  it('never sends a seeker request to the viewer’s own compatibility listing', () => {
    const row: unknown[] = [];
    row[17] = { compatibilityListingId: 'viewer-home' };
    expect(candidateListingId(row)).toBe('');
    row[17] = { listingId: 'candidate-home', compatibilityListingId: 'viewer-home' };
    expect(candidateListingId(row)).toBe('candidate-home');
  });

  it('preserves exact bounds including zero without inventing a range', () => {
    expect(searchBudget({})).toBeNull();
    expect(searchBudget({ budget: 7200, housingPreferences: { budgetMin: 0, budgetMax: 12550 } }))
      .toEqual({ min: 0, max: 12550 });
    expect(searchBudget({ budgetMin: 12000, budget: 5000 })).toBeNull();
  });

  it('uses rent for a host, never an email as a public name', () => {
    const person = mapFirestoreUser({ uid: 'p', email: 'personal@example.com', budget: 20000, listingRent: 12345 });
    expect(person.name).toBe('Roommate');
    expect(person.budgetStr).toBe('₹12,345');
  });

  it('does not infer meals or gender when missing on a hostel', () => {
    const pg = mapFirestorePG({ id: 'pg1', propertyType: 'Hostel' });
    expect(pg.tag).toBe('Hostel');
    expect(pg.foodAmenities).toBe('');
    expect(pg.residentsGender).toBe('Not specified');
  });

  it('combines property details without duplicating items', () => {
    expect(stayDetails({ amenities: ['Wi-Fi', 'Meals'], facilities: [' Wi-Fi ', null], rules: ['No smoking'] }, 'Meals'))
      .toEqual({ amenities: ['Meals', 'Wi-Fi'], rules: ['No smoking'] });
  });

  it('selects only unread incoming alerts in the visible thread history', () => {
    const msg = { roomId: 'a', ty: 'msg', raw: { messageId: 'seen' } };
    const alerts = [msg, { ...msg, roomId: 'b' }, { ...msg, r: 1 }, { ...msg, ty: 'app' },
      { ...msg, raw: { messageId: 'new' } }, { ...msg, raw: { messageId: 'mine' } }];
    expect(visibleAlerts(alerts, 'a', [['t', '', '', '', '', 'seen'], ['me', '', '', '', '', 'mine']])).toEqual([msg]);
  });
});

describe('PG publishing and discovery', () => {
  it('does not assume single occupancy or coliving for the combined category', () => {
    const pg = buildManageListingFields({type:'PG / Coliving', bedCapacity:3});
    expect(pg.occupancy).toBe('');
    expect(managedType(pg)).toBe('');
    expect(pg.mealsIncluded).toBeUndefined();
  });
  it('round trips the host declarations through the listing mapper', () => {
    const pg = buildManageListingFields({type:'PG / Coliving', pgKind:'Hostel', occupancy:'Shared', pgFood:'Not included', bedCapacity:10});
    expect(pg).toMatchObject({flatType:'Hostel', occupancy:'shared', mealsIncluded:false, priceUnit:'bed'});
    expect(mapFirestorePG({...pg, foodAmenities:'Meals included'})).toMatchObject({tag:'Hostel', sharingType:'Shared', foodAmenities:'Meals not included'});
    expect(pgHasMeals(false, 'Meals included')).toBe(false);
    expect(pgHasMeals(true, '')).toBe(true);
  });
  it('matches explicit legacy meal and sharing labels only', () => {
    for (const label of ['Meals not included', 'No meals', 'Food extra', 'Wi-Fi included', 'Self cooking', '']) {
      expect(pgHasMeals(undefined, label)).toBe(false);
    }
    expect(pgHasMeals(undefined, 'Food included')).toBe(true);
    expect(pgOccupancy('Twin sharing')).toBe('Shared');
    expect(pgOccupancy('Triple sharing')).toBe('Shared');
    expect(pgOccupancy('Ask about sharing')).toBe('');
  });
});
