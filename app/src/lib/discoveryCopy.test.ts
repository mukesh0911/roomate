import { describe, expect, it } from 'vitest';
import { buildMatchingPreferencesUpdate } from './profileEditor';
import { conflictCopy, genderChoice, inventoryCopy, missingMatchCopy, preferenceControls, visibilityCopy } from './discoveryCopy';
import { preferenceAnswers, preferenceMirrors } from './preferenceSchema';
import { roomFit } from './compatibilityV3';

const profile = { uid: 'e', name: 'Nila', city: 'Pune', localities: ['Baner'], bio: 'Hello', housingPreferences: { activeIntents: ['find_room'] } };
const draft = { b: [0, 11999] as [number, number], city: 'Pune', areas: ['Baner'], types: ['Private room'], gd: 'Any', mv: 'Flexible' };
const listing = { id: 'home', ownerId: 'e', city: 'Pune', locality: 'Baner', status: 'active', isLiveInRoom: true };
describe('discovery explanations', () => {
  it.each(['Single','Shared','Any'])('round trips %s independently of pet answers', occupancy => {
    const controls = { occupancy, petOwner: 'No', petComfort: 'Any' };
    const update = buildMatchingPreferencesUpdate({ ...draft, ...controls });
    const answers = preferenceAnswers(update);
    expect(preferenceControls({ preferencesV2: { schemaVersion: 2, answers } })).toEqual(controls);
    expect(preferenceMirrors(answers, {}).personalLifestyle.answers.petsOwnership).toBe('none');
    expect(answers['search.occupancy']).toEqual({ state: 'answered', value: occupancy.toLowerCase() });
  });
  it('keeps an allergy and never infers ownership from pet friendliness', () => {
    expect(preferenceControls({ quizAnswers: { pets: 'yes' } }).petOwner).toBe('');
    const update = buildMatchingPreferencesUpdate({ ...draft, petComfort: 'No' }, { desiredRoommatePreferences: { pets: 'allergy' } });
    expect(update.desiredRoommatePreferences.pets).toBe('allergy');
    expect(update.personalLifestyle.answers.petsOwnership).toBeUndefined();
  });
  it('prompts for missing evidence without promising scores for other people', () => {
    expect(missingMatchCopy({ ...profile, budget:11999 }, draft)).toContain('Add occupancy to unlock Room Match scores.');
    expect(missingMatchCopy(profile, draft)).toContain('a maximum budget');
    expect(missingMatchCopy(profile, { ...draft, occupancy: 'Any' })).not.toContain('occupancy');
    expect(missingMatchCopy({}, draft)).toBe('');
  });
  it('supports lower-case saved gender choices when editing occupancy', () => {
    const update = buildMatchingPreferencesUpdate({ ...draft, ug:genderChoice('female'), gd:genderChoice('any'), occupancy:'Shared' });
    expect(update.gender).toBe('Female');
    expect(update.occupancyPreference).toBe('shared');
  });
  it('keeps over-budget rooms below the high match threshold', () => {
    const habits = { diet:'veg', smoking:'never', sleep:'early', cleanliness:'high', guests:'rarely' };
    const fit = roomFit({ ...profile, budget:11999, preferredRoomTypes:draft.types, occupancyPreference:'single', personalLifestyle:{version:1,answers:habits} },
      { ...listing, monthlyRent:12000, roomType:'Private room', preferredGender:'any', occupancy:'single', householdLifestyle:{answers:habits} });
    expect(fit.score).toBe(69);
    expect(fit.meetsRequirements).toBe(false);
    expect(conflictCopy(fit)).toBe('Over budget');
    expect(conflictCopy({ caveats: ['Smoking conflicts with house rules', 'Pets conflict with house rules'] })).toBe('Smoke-free rule · No pets rule');
    expect(conflictCopy({ caveats: ['Budget: not enough information'] })).toBe('');
  });
  it('previews both paths without changing consent or publishing a nonresident', () => {
    expect(visibilityCopy(profile, [], true, false)).toMatch(/^Hidden/);
    expect(visibilityCopy(profile, [], true, true)).toMatch(/^Visible.*Team Up/);
    const host = { ...profile, housingPreferences: { activeIntents:['have_room'] } };
    expect(visibilityCopy(host, [listing], true, false)).toMatch(/^Visible.*Live-in Host/);
    expect(visibilityCopy(host, [{ ...listing, isLiveInRoom:false }], true, false)).toMatch(/^Hidden/);
    expect(profile.housingPreferences.activeIntents).toEqual(['find_room']);
  });
  it('distinguishes reminders, stale listings, expired inventory and unapproved revisions', () => {
    const p = { ...listing, createdAt:{seconds:1} };
    const at = (days:number) => 1000 + days*86400000;
    expect(inventoryCopy(p, at(9)).confirm).toBe(false);
    expect(inventoryCopy(p, at(10))).toMatchObject({ confirm:true, available:true });
    expect(inventoryCopy(p, at(14))).toMatchObject({ confirm:true, available:false });
    expect(inventoryCopy({ ...p, expiresAt:{seconds:2} }, at(14)).confirm).toBe(false);
    expect(inventoryCopy({ ...p, status:'paused' }, at(14)).confirm).toBe(false);
    expect(inventoryCopy({ ...p, publicationVersion:2 }, at(1)).available).toBe(false);
    const pg = {...p, propertyType:'PG'};
    expect(inventoryCopy(pg, at(24))).toMatchObject({confirm:false,available:true});
    expect(inventoryCopy(pg, at(25))).toMatchObject({confirm:true,available:true});
    expect(inventoryCopy(pg, at(30))).toMatchObject({confirm:true,available:false});
    expect(inventoryCopy({...pg, bedCapacity:1, pgOccupants:['a']}, at(1)).available).toBe(false);
    expect(inventoryCopy(listing).freshness).toMatch(/unknown/);
  });
  it('distinguishes availability confirmation from a listing edit', () => {
    const day = 86400;
    const now = 10 * day * 1000;
    expect(inventoryCopy({ updatedAt: { seconds: 9 * day } }, now).freshness).toBe('Updated yesterday');
    expect(inventoryCopy({ lastConfirmedAt: { seconds: 7 * day }, updatedAt: { seconds: 9 * day } }, now).freshness).toBe('Confirmed 3 days ago');
    expect(inventoryCopy({ lastConfirmedAt: { seconds: 10 * day } }, now).freshness).toBe('Confirmed today');
  });
});

it('never advertises an unapproved or expired home as active or renewable', () => {
  for (const change of [{ownerVerified:false}, {publicationVersion:2}]) {
    expect(inventoryCopy({status:'active', lastConfirmedAt:1, ...change})).toMatchObject({
      available:false, confirm:false, availability:'Awaiting approval'
    });
  }
  for (const expiresAt of [1, new Date(1), 0, 'invalid']) {
    expect(inventoryCopy({status:'active', expiresAt})).toMatchObject({
      available:false, confirm:false, availability:'Expired'
    });
  }
});
