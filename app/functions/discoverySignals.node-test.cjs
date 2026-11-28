const {test}=require('node:test'),assert=require('node:assert/strict');
const {signalPaths}=require('./discoverySignals');
test('private profile and bookmark changes never broadcast to all discovery members',()=>{
 const p={city:'Pune',status:'active',roommateDiscoveryEnabled:false};
 assert.deepEqual(signalPaths('users','a',p,{...p,budget:20000}),['privateDiscoverySignals/a']);
 const published={...p,roommateDiscoveryEnabled:true};
 assert.deepEqual(signalPaths('users','a',published,{...published,savedRoomIds:['room']}),['privateDiscoverySignals/a']);
});
test('published changes notify relevant old/new cities and an all-cities feed without source fields',()=>{
 const paths=signalPaths('users','a',{city:'Pune',roommateDiscoveryEnabled:true},{city:'Mumbai',roommateDiscoveryEnabled:true});
 assert.deepEqual(new Set(paths),new Set(['privateDiscoverySignals/a','discoverySignals/people_all','discoverySignals/people_pune','discoverySignals/people_mumbai']));
});
test('relationship and block changes notify only affected private principals',()=>{
 assert.deepEqual(signalPaths('connections','request',null,{fromUserId:'a',toUserId:'b'}),['privateDiscoverySignals/a','privateDiscoverySignals/b']);
 assert.deepEqual(signalPaths('users','a',{blockedUserIds:['old']},{blockedUserIds:['new']}),['privateDiscoverySignals/a','privateDiscoverySignals/old','privateDiscoverySignals/new']);
});
