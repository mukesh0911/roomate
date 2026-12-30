import { expect, it } from 'vitest';
import { roomScore, roomFactorRows } from './roomScore';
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
