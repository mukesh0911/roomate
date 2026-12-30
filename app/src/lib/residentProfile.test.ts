import { expect, it } from 'vitest';
import { consentChange, residentHomes } from './residentProfile';

const host = {uid:'a', isVerified:true, housingPreferences:{activeIntents:['find_room'],budgetMax:20000}};
const first = {id:'first', st:'Active', f:{ownerId:'a',isLiveInRoom:true,status:'active',publicationVersion:2,contentApprovedVersion:1}};
const second = {...first,id:'second'};
const homes = [first,second];

it('requires explicit selection for multiple homes and never replaces a missing choice', () => {
  expect(residentHomes(host, homes).selected).toBeUndefined();
  expect(residentHomes({...host,associatedListingId:'first'}, [second]).selected).toBeUndefined();
  expect(residentHomes({...host,associatedListingId:'second'}, homes).selected).toBe(second);
  expect(residentHomes(host, [first]).selected).toBe(first);
});
it('excludes unavailable, unverified and other owners’ inventory at confirmation', () => {
  for (const patch of [{ownerId:'other'}, {isDeleted:true}, {expiresAt:{seconds:1}}, {isLiveInRoom:false}, {status:'paused'}]) {
    expect(consentChange(host,{goal:'have_room',listingId:'first'},[{...first,f:{...first.f,...patch}}])).toBeNull();
  }
  expect(residentHomes({...host,isVerified:false},homes).choices).toEqual([]);
  expect(residentHomes({...host,ownerType:'landlord'},homes).choices).toEqual([]);
});
it('links exactly the reviewed home without changing budget or silently joining Team Up', () => {
  expect(consentChange(host,{goal:'have_room',listingId:'second'},homes)).toEqual({
    roommateDiscoveryEnabled:true,housingPreferences:{activeIntents:['find_room','have_room'],associatedListingId:'second'}
  });
  expect(consentChange(host,{goal:'team_up',listingId:'first'},homes)?.housingPreferences).toEqual({activeIntents:['find_room','team_up']});
});
