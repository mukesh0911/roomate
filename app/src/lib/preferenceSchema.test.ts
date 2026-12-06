import {describe,it,expect} from 'vitest';
import {isCalendarDay,validatePreferencePatch,preferenceAnswers,preferenceMirrors,preferenceCompleteness} from './preferenceSchema';
import {preferencePrompt,DISMISS_MS,SKIP_MS} from './preferencePrompts';
import {roomFit,teamUpFit} from './compatibilityV3';
describe('explicit preference evidence and invitation policy',()=>{
 it('rejects unknown fields, invalid enum values, impossible dates and invented applicability',()=>{
  for(const patch of [{'private.secret':{state:'answered',value:1}},{'personal.smoking':{state:'answered',value:'maybe'}},{'search.moveIn':{state:'answered',value:'2026-02-30'}},{'personal.diet':{state:'not_applicable'}}])expect(()=>validatePreferencePatch(patch,['find_room'],0)).toThrow();
  expect(isCalendarDay('2028-02-29')).toBe(true);expect(isCalendarDay('2026-02-29')).toBe(false);
 });
 it('preserves No preference as an explicit answer and stamps skips on the server',()=>{
  const patch=validatePreferencePatch({'desired.diet':{state:'answered',value:'any'},'personal.smoking':{state:'skipped',skippedAt:999999}},[],123);
  expect(patch['desired.diet']).toEqual({state:'answered',value:'any'});expect(patch['personal.smoking']).toEqual({state:'skipped',skippedAt:123});
  expect(preferenceCompleteness(patch,[]).answered).toBe(1);
  expect(preferenceMirrors(patch,{}).desiredRoommatePreferences).toEqual({diet:'any'});
 });
 it('does not turn residence location, unconfirmed quiz or ambiguous pets into search or personal evidence',()=>{
  expect(preferenceAnswers({city:'Pune',localities:['Baner'],quizAnswers:{diet:'veg'},personalLifestyle:{version:1,answers:{pets:'yes',diet:'invalid'}}})).toEqual({});
 });
 it('keeps search and personal locations independent',()=>{
  const p={city:'Mumbai',localities:['Bandra'],housingPreferences:{preferredCities:['Pune'],preferredLocalities:['Baner']}};
  const mirrored=preferenceMirrors(preferenceAnswers(p),p);
  expect(mirrored.housingPreferences.preferredCities).toEqual(['Pune']);expect(mirrored).not.toHaveProperty('city');expect(mirrored).not.toHaveProperty('localities');
 });
 it('suppresses optional invitations for a session, seven-day dismissal and thirty-day per-question skip',()=>{
  const base={answers:{},intents:['find_room'],now:100000};const question=preferencePrompt(base).question!;
  expect(preferencePrompt({...base,sessionUsed:true}).question).toBeNull();expect(preferencePrompt({...base,modalOpen:true}).question).toBeNull();
  expect(preferencePrompt({...base,profileReady:false}).question).toBeNull();expect(preferencePrompt({...base,profileReady:false}).suppressionReason).toBe('profile_loading');
  expect(preferencePrompt({...base,history:{dismissedAt:base.now},now:base.now+DISMISS_MS-1}).question).toBeNull();
  expect(preferencePrompt({...base,history:{dismissedAt:base.now},now:base.now+DISMISS_MS}).question).not.toBeNull();
  const answers={[question.key]:{state:'skipped' as const,skippedAt:base.now}};
  expect(preferencePrompt({...base,answers}).question?.key).not.toBe(question.key);
  expect(preferencePrompt({...base,answers,now:base.now+SKIP_MS}).question?.key).toBe(question.key);
 });
 it('reports only known room/occupancy coverage without changing factor weights',()=>{
  const fit=roomFit({preferredRoomTypes:['Private room']},{roomType:'Private room'});
  expect(fit.score).toBeNull();expect(fit.coverage).toBe(8);expect(fit.missingFactors).toContain('Occupancy preferences');expect(fit.factors.find(f=>f.key==='preferences')?.weight).toBe(15);
 });
 it('requires explicit ownership before declaring a no-pets conflict',()=>{
  const room={houseRules:['No pets']};
  expect(roomFit({personalLifestyle:{version:1,answers:{pets:'yes'}}},room).conflicts).toEqual([]);
  expect(roomFit({personalLifestyle:{version:1,answers:{petsOwnership:'none'}}},room).conflicts).toEqual([]);
  expect(roomFit({personalLifestyle:{version:1,answers:{petsOwnership:'has_pets'}}},room).conflicts).toContain('Pets conflict with house rules');
 });
 it('uses canonical states instead of stale mirrors and honours explicit unrestricted room choices',()=>{
  const profile={city:'Mumbai',budget:50000,preferencesV2:{schemaVersion:2,answers:{'search.cities':{state:'answered',value:['Pune']},'search.budgetMax':{state:'skipped'},'search.roomTypes':{state:'answered',value:'any'},'search.occupancy':{state:'answered',value:'any'}}}};
  const fit=roomFit(profile,{city:'Pune',monthlyRent:20000,roomType:'Private room',occupancy:'shared'});
  expect(fit.conflicts).not.toContain('Different cities');expect(fit.factors.find(f=>f.key==='budget')?.known).toBe(false);expect(fit.factors.find(f=>f.key==='preferences')?.points).toBe(15);
 });
 it('does not score an explicit No preference as a lifestyle mismatch',()=>{
  const habits={diet:'veg',smoking:'never',sleep:'early',cleanliness:'high',guests:'rarely'};
  const a={personalLifestyle:{version:1,answers:habits},desiredRoommatePreferences:{diet:'any'}},b={personalLifestyle:{version:1,answers:{...habits,diet:'non_veg'}}};
  expect(teamUpFit(a,b).factors.find(f=>f.key==='lifestyle')?.points).toBe(30);
 });
});
