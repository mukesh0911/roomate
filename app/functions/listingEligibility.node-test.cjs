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
  ['45 days since confirmation, newer edit', {lastConfirmedAt:{seconds:(now-45*day)/1000},updatedAt:{seconds:now/1000}}, false],
  ['44 days since creation', {createdAt:{seconds:(now-44*day)/1000}}, true],
  ['full PG', {roomType:'PG / Coliving',bedCapacity:1,pgOccupants:['member']}, false]
]) test('Inventory gate - '+name,()=>assert.equal(publishedFor({...approved,...change},owner,now),expected));
test('Legacy inventory can lack review metadata while current publications require identity',()=>{
  assert.equal(publishedFor({status:'active'}, {}, now),true);
  assert.equal(publishedFor(approved, {}, now),false);
});
