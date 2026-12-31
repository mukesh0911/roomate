import { expect, it } from 'vitest';
import { roomScore, roomFactorRows, resolveRoomDisplayCompatibility } from './roomScore';
import { roomFit } from './compatibilityV3';
import { resolveCanonicalRoomCompatibility } from './matching';

it.each([0,30,70,90,100])('shows a final %i percent score including zero', score => {
  expect(roomScore({score, calibrated:true})).toEqual({value:score,partial:false,label:score+'% match'});
});
it('only displays a clearly labelled partial when at least half the weight is known', () => {
  const partial = {score:0,calibrated:false,partialScore:72,knownWeight:50};
  expect(roomScore(partial)?.label).toBe('≈ 72% match');
  expect(roomScore({...partial,knownWeight:49})).toBeNull();
  expect(roomScore({...partial,partialScore:null})).toBeNull();
  expect(roomScore({score:NaN,calibrated:true})).toBeNull();
});
it('honours real room evidence and rejects stale profile results', () => {
  const seeker = {budget:16000,city:'Chennai',localities:['Adyar']};
  const listing = {city:'Chennai',locality:'Adyar',monthlyRent:12000,preferredGender:'Any'};
  const fit = roomFit(seeker, listing);
  const resolve = (seekerFingerprint?:string) => resolveCanonicalRoomCompatibility(seeker,{viewerCompatibility:{...fit,seekerFingerprint}});
  expect(roomScore(resolve())?.partial).toBe(true);
  expect(roomScore(resolve('stale'))).toBeNull();
});

it('omits the household row for a nonresident and uses only the known room preference weight', () => {
  const fit = roomFit({preferredRoomTypes:['Private room']},{roomType:'Private room',isLiveInRoom:false});
  const rows = roomFactorRows(fit.factors);
  expect(rows.find(row=>row.id==='rules')?.visible).toBe(false);
  expect(rows.find(row=>row.id==='pref')).toMatchObject({text:'8 / 8 pts',percent:100});
});

const flat = {
  city:'Chennai', locality:'Adyar', roomType:'Entire flat', occupancy:'single',
  preferredGender:'Any', monthlyRent:12000, isLiveInRoom:false,
};
const seeker = {
  city:'Chennai', localities:['Adyar'], preferredRoomTypes:['Entire flat'],
  budget:15000, occupancyPreference:'single',
  personalLifestyle:{version:1,answers:{smoking:'regular'}},
};

it.each([false,true])('keeps smoking conflicts below high match, live-in=%s', isLiveInRoom => {
  const fit = roomFit(seeker,{...flat,isLiveInRoom,houseRules:['No smoking']});
  expect(fit.conflicts).toContain('Smoking conflicts with house rules');
  expect(fit.score ?? fit.partialScore).toBe(40);
  const projected = resolveCanonicalRoomCompatibility(seeker,{...flat,viewerCompatibility:fit});
  expect(roomScore(projected)?.value).toBe(40);
  expect(roomScore(projected)?.partial).toBe(isLiveInRoom);
});

it('does not pass a room costing twice the budget through the match filter', () => {
  const fit = roomFit({...seeker,budget:6000},flat);
  expect(fit.score).toBe(35);
  expect(fit.meetsRequirements).toBe(false);
});

it('preserves untouched legacy searches while respecting privacy and explicit skips', () => {
  const answers = {'search.cities':{state:'answered',value:['Chennai']}};
  const profile = {...seeker,housingPreferences:{preferredLocalities:['Adyar']},preferencesV2:{schemaVersion:2,answers}};
  expect(roomFit(profile,flat).score).toBe(100);
  expect(roomFit(profile,{...flat,houseRules:['No smoking']}).missingFactors).toContain('smoking');
  for (const state of ['skipped','unanswered','not_applicable']) {
    const v2={schemaVersion:2,answers:{...answers,'search.occupancy':{state}}};
    const fit=roomFit({...profile,preferencesV2:v2},flat);
    expect(fit.score).toBeNull();
    expect(fit.missingFactors).toEqual(['Your occupancy preference']);
  }
  expect(roomFit(seeker,{...flat,occupancy:''}).missingFactors).toEqual(['Listing occupancy']);
  expect(roomFit(seeker,{...flat,isLiveInRoom:null}).missingFactors).toContain('Host residence not confirmed');
});


it('shows a labelled room estimate when an older or stale server response lacks current compatibility', () => {
  const priorFit = { ...roomFit(seeker, flat), score: 99, seekerFingerprint: 'stale' };
  for (const viewerCompatibility of [undefined, priorFit]) {
    const fit = resolveRoomDisplayCompatibility({...seeker,budget:6000},{...flat,viewerCompatibility});
    expect(fit.calibrated).toBe(false);
    expect(roomScore(fit)).toMatchObject({partial:true,value:35});
  }
  expect(roomScore(resolveRoomDisplayCompatibility(seeker,{monthlyRent:12000}))).toBeNull();
  const currentFit = roomFit(seeker, flat);
  expect(roomScore(resolveRoomDisplayCompatibility(seeker,{...flat,viewerCompatibility:currentFit})))
    .toMatchObject({partial:false,value:currentFit.score});
});
