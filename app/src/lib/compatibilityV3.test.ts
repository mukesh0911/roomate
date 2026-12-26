import { describe, expect, it } from 'vitest';
import { confirmedHabits, roomFit, teamUpFit, FIT_VERSION } from './compatibilityV3';
const answers = { diet: 'veg', smoking: 'never', pets: 'no', sleep: 'early', cleanliness: 'high', guests: 'rarely' };
const person = { city: 'Chennai', localities: ['Adyar'], budget: 20000, gender: 'Female', preferredRoomTypes: ['Private room'], occupancyPreference: 'single', personalLifestyle: { version: 1, answers } };
const room = { city: 'Chennai', locality: 'Adyar', monthlyRent: 15000, preferredGender: 'Any', roomType: 'Private room', occupancyPreference: 'single' };
describe('versioned evidence-based fit', () => {
  it('uses null for insufficient evidence and preserves actual zero mismatches', () => {
    expect(roomFit({}, room).score).toBeNull();
    const mismatch = roomFit({ ...person, city: 'Pune', budget: 100, gender: 'Male', occupancyPreference:'shared', preferredRoomTypes:['Studio'] }, { ...room, isLiveInRoom:false, preferredGender: 'Female' });
    expect(mismatch.score).toBe(0); expect(mismatch.conflicts).toContain('Listing gender requirement differs');
  });
  it('withholds percentages without mandatory answers', () => {
    expect(roomFit({ city: 'Chennai', budget: 20000 }, room).score).toBeNull();
    const two = roomFit({ city: 'Chennai', budget: 20000 }, { ...room, preferredGender: '' });
    expect(two.score).toBeNull(); expect(two.coverage).toBe(45);
  });
  it('never treats unconfirmed legacy answers or owner personality as household evidence', () => {
    expect(confirmedHabits({ quizAnswers: answers })).toEqual({});
    const a = roomFit(person, room), b = roomFit(person, { ...room, ownerQuizAnswers: answers, quizAnswers: answers });
    expect(a).toEqual(b); expect(a.factors.find(f => f.key === 'household')?.known).toBe(false);
  });
  it('counts lifestyle only after five actual comparisons', () => {
    const partial = teamUpFit(person, { ...person, personalLifestyle: { version: 1, answers: { diet: 'veg' } } });
    expect(partial.factors.find(f => f.key === 'lifestyle')?.known).toBe(false);
    expect(teamUpFit(person, person).score).toBe(100);
  });
  it('compares household facts separately from personal habits', () => {
    const fit = roomFit({ ...person, personalLifestyle:{version:1, answers:{...answers,petsOwnership:'none'}} }, { ...room, houseRules: ['Vegetarian', 'No smoking', 'No pets'], householdLifestyle: { answers: { sleep: 'early', cleanliness: 'high', guests: 'rarely' } } });
    expect(fit.score).toBe(100); expect(fit.coverage).toBe(100);
  });
  it('keeps person fit symmetric and verification-independent', () => {
    const b = { ...person, budget: 14000, city: 'Pune', isVerified: true };
    expect(teamUpFit(person, b).score).toBe(teamUpFit(b, person).score);
    expect(teamUpFit(person, b).score).toBe(teamUpFit({ ...person, isVerified: true }, b).score);
    expect(teamUpFit(person, b).conflicts).toContain('Different cities');
  });
  it('normalizes supported city aliases and produces no raw answers in output', () => {
    const fit = teamUpFit({ ...person, city: 'Bangalore' }, { ...person, city: 'Bengaluru' });
    expect(fit.engineVersion).toBe(FIT_VERSION); expect(fit.conflicts).toEqual([]);
    expect(JSON.stringify(fit)).not.toContain('quizAnswers'); expect(JSON.stringify(fit)).not.toContain('personalLifestyle');
  });
  it('compares every declared search city independently of selection order', () => {
    const searching = (cities: string[]) => ({ ...person, preferencesV2: { schemaVersion: 2, revision: 1, answers: {
      'search.cities': { state: 'answered', value: cities },
      'search.budgetMax': { state: 'answered', value: 20000 },
    } } });
    const first = searching(['Pune', 'Chennai']), reordered = searching(['Chennai', 'Pune']);
    const fit = roomFit(first, room);
    expect(fit.conflicts).not.toContain('Different cities');
    expect(fit.factors.find(f => f.key === 'location')?.points).toBe(14);
    expect(fit.score).toBe(roomFit(reordered, room).score);
    const other = searching(['Mumbai', 'Chennai']);
    expect(teamUpFit(first, other).conflicts).toEqual([]);
    expect(teamUpFit(first, other).score).toBe(teamUpFit(other, first).score);
    expect(teamUpFit(first, searching(['Delhi'])).conflicts).toContain('Different cities');
  });
  it('keeps unanswered search cities unknown and uses the actual listing location', () => {
    const seeker = { ...person, preferencesV2: { schemaVersion: 2, answers: { 'search.cities': { state: 'skipped' } } } };
    expect(roomFit(seeker, room).factors.find(f => f.key === 'location')?.known).toBe(false);
    expect(roomFit(person, { ...room, housingPreferences: { preferredCities: ['Pune'] } }).conflicts).toEqual([]);
    expect(roomFit({ ...person, housingPreferences: { preferredCities: ['Pune', 'Madras'] } }, room).conflicts).toEqual([]);
  });
  it('changes evidence revisions for preference saves and timestamps within the same second', () => {
    const base = { ...person, preferencesV2: { schemaVersion: 2, revision: 2, answers: {} }, updatedAt: { seconds: 100, nanoseconds: 1 } };
    const first = roomFit(base, room).sourceRevision;
    expect(roomFit({ ...base, preferencesV2: { ...base.preferencesV2, revision: 3 } }, room).sourceRevision).not.toBe(first);
    expect(roomFit({ ...base, updatedAt: { seconds: 100, nanoseconds: 2 } }, room).sourceRevision).not.toBe(first);
  });
  it('scales non-resident commercial listings without penalizing absent household habits', () => {
    const commercial = { ...room, isLiveInRoom: false };
    const fit = roomFit(person, commercial);
    expect(fit.score).toBe(100);
    expect(fit.factors.find(f => f.key === 'household')).toBeUndefined();
    expect(fit.meetsRequirements).toBe(true);
    expect(roomFit(person,{...commercial,houseRules:['No pets']})).toMatchObject({score:null, meetsRequirements:false});
    expect(roomFit(person,{...commercial,monthlyRent:20001})).toMatchObject({score:94,meetsRequirements:false});
  });
  it('supports expanded city aliases and desired.pets vs petsOwnership in team-up fit', () => {
    const ncrA = { ...person, city: 'Gurgaon' };
    const ncrB = { ...person, city: 'Gurugram' };
    expect(teamUpFit(ncrA, ncrB).conflicts).toEqual([]);
    const hasPet = { ...person, personalLifestyle: { version: 1, answers: { ...answers, petsOwnership: 'has_pets' } } };
    const allergic = { ...person, desiredRoommatePreferences: { pets: 'not_accepts' } };
    expect(teamUpFit(hasPet, allergic).score).toBeLessThan(teamUpFit(person, person).score);
  });
  it('exposes partialScore when coverage >= 50% and keeps score null until missing factors are provided', () => {
    const seekerMissingOcc = {
      ...person,
      localities: ['Velachery'],
      occupancyPreference: '',
      personalLifestyle: { version: 1, answers: { ...answers, petsOwnership: 'none' } },
    };
    const moonfall = {
      ...room,
      locality: 'Anna Nagar',
      monthlyRent: 10000,
      houseRules: ['Vegetarian', 'No smoking', 'No pets'],
      householdLifestyle: { answers: { sleep: 'early', cleanliness: 'high', guests: 'rarely' } },
    };
    const fit = roomFit(seekerMissingOcc, moonfall);
    expect(fit.score).toBeNull();
    expect(fit.coverage).toBe(93);
    expect(fit.knownPoints).toBe(87);
    expect(fit.knownWeight).toBe(93);
    expect(fit.partialScore).toBe(94);
    expect(fit.missingFactors).toContain('Occupancy preferences');
    // Setting occupancyPreference: 'any' unlocks the full score
    const unlocked = roomFit({ ...seekerMissingOcc, occupancyPreference: 'any' }, moonfall);
    expect(unlocked.score).toBe(94);
    expect(unlocked.meetsRequirements).toBe(true);
    // Low coverage keeps partialScore null
    expect(roomFit({ city: 'Chennai', budget: 20000 }, { ...room, preferredGender: '' }).partialScore).toBeNull();
  });
});

it('uses confirmed legacy declarations for absent v2 keys but respects explicit skips', () => {
  const profile = {
    housingPreferences: { preferredCities: ['Chennai'], preferredLocalities: ['Adyar'], preferredRoomTypes: ['Private room'] },
    occupancyPreference: 'single',
    personalLifestyle: { version: 1, answers: { diet: 'veg', smoke: 'never', clean: 'high', sleep: 'early', guests: 'rarely' } },
    preferencesV2: { schemaVersion: 2, answers: { budget: { state: 'answered', value: { max: 20000 } } } },
  };
  const listing = { ...room, isLiveInRoom: true, householdLifestyle: { answers } };
  const fit = roomFit(profile, listing);
  expect(fit.score).toBe(100);
  // Firestore rejects even nested undefined values when persisting application cards.
  expect(JSON.parse(JSON.stringify(fit))).toStrictEqual(fit);
  const skipped = { ...profile, preferencesV2: { schemaVersion: 2, answers: {
    ...profile.preferencesV2.answers, 'personal.smoking': { state: 'skipped' },
    'search.budgetMax': { state: 'unanswered' },
  } } };
  expect(confirmedHabits(skipped)).not.toHaveProperty('smoking');
  expect(roomFit(skipped, listing).score).toBeNull();
  expect(roomFit(skipped, listing).factors.find(f => f.key === 'budget')?.known).toBe(false);
});
