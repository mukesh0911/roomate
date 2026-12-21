const test = require('node:test');
const assert = require('node:assert/strict');
const { publishedFor } = require('./listingEligibility');
const now = 1800000000000;
const approved = { status: 'active', publicationVersion: 2, contentApprovedVersion: 'one' };
const owner = { isVerified: true };
const day = 86400000;
for (const [name, change, expected] of [
  ['approved', {}, true],
  ['deleted', {isDeleted:true}, false],
  ['paused', {status:'paused'}, false],
  ['withdrawn approval', {ownerVerified:false}, false],
  ['waiting for review', {contentApprovedVersion:null}, false],
  ['expires now', {expiresAt:{seconds:now/1000}}, false],
  ['expires later', {expiresAt:{toMillis:()=>now+1}}, true],
  ['14 days since confirmation (room), newer edit', {lastConfirmedAt:{seconds:(now-14*day)/1000},updatedAt:{seconds:now/1000}}, false],
  ['13 days since creation (room)', {createdAt:{seconds:(now-13*day)/1000}}, true],
  ['26 days since confirmation (PG)', {roomType:'PG / Coliving',lastConfirmedAt:{seconds:(now-26*day)/1000}}, true],
  ['30 days since confirmation (PG)', {roomType:'PG / Coliving',lastConfirmedAt:{seconds:(now-30*day)/1000}}, false],
  ['full PG', {roomType:'PG / Coliving',bedCapacity:1,pgOccupants:['member']}, false]
]) test('Inventory gate - '+name,()=>assert.equal(publishedFor({...approved,...change},owner,now),expected));
test('Legacy inventory can lack review metadata while current publications require identity',()=>{
  assert.equal(publishedFor({status:'active'}, {}, now),true);
  assert.equal(publishedFor(approved, {}, now),false);
});
