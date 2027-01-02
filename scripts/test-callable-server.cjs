// Isolated HTTP host for the actual exported Firebase onCall wrappers.
// Authorization is performed by firebase-functions + the real Auth emulator.
const {createRequire}=require('node:module'),path=require('node:path');
const requireFunctions=createRequire(path.resolve('app/functions/package.json'));
const project=process.env.GCLOUD_PROJECT;
if(!project?.startsWith('demo-'))throw Error('Explicit demo project required.');
for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_STORAGE_EMULATOR_HOST'])if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key]||''))throw Error('Loopback emulators required.');
process.env.FIREBASE_CONFIG=JSON.stringify({projectId:project,storageBucket:project+'.appspot.com'});
process.env.NESTMATE_ACCOUNT_DELETION_ENABLED='true';
const express=requireFunctions('express'),handlers=require('../app/functions/index.js');
const app=express();app.use(express.json({limit:'1mb'}));
for(const name of ['readDiscovery','readDiscoveryV2','readDashboardV2','getInteractionContext','submitRoomApplication','decideRoomApplication','sendConnectionRequestV2','decideConnectionRequestV2','getRequestAllowance','manageListingV2','reviewListingV2','updateSupportTicket','updatePreferencesV2','reviewPublisherIdentityV2','submitSupportTicketV2','requestAccountExport','queueBroadcast','requestAccountDeletion','manageNewsletterSubscription'])if(typeof handlers[name]==='function')app.all('/'+project+'/us-central1/'+name,handlers[name]);
const server=app.listen(Number(process.env.WORKFLOW_CALLABLE_PORT || 19501),'127.0.0.1');
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));

// Local event dispatch uses the actual worker factory. This does not verify deployed triggers.
const {getFirestore,FieldValue,FieldPath}=requireFunctions('firebase-admin/firestore');
const {getAuth}=requireFunctions('firebase-admin/auth');
const {getStorage}=requireFunctions('firebase-admin/storage');
const {HttpsError}=requireFunctions('firebase-functions/v2/https');
const jobs=require('../app/functions/accountJobs').createAccountJobs({getDb:getFirestore,getBucket:()=>getStorage().bucket(),HttpsError,fieldValue:FieldValue,documentId:FieldPath.documentId()});
const deletion=require('../app/functions/accountDeletionService').createAccountDeletionService({available:true,getDb:getFirestore,getAuth,getBucket:()=>getStorage().bucket(),HttpsError,fieldValue:FieldValue,FieldPath});
let polling=false;
const workers = [
 ['identityReviewJobs',require('../app/functions/identityService').createIdentityService({getDb:getFirestore,getBucket:()=>getStorage().bucket(),fieldValue:FieldValue,HttpsError}).process,['queued']],
  ['accountDeletionJobs', deletion.processJob, ['queued', 'failed']],
  ['accountExports', jobs.runExport, ['queued']],
  ['broadcasts', jobs.runBroadcast, ['queued']],
];
const timer = setInterval(async () => {
  if (polling) return;
  polling = true;
  try {
    for (const [collection, run, statuses] of workers) {
      const queued = await getFirestore().collection(collection).where('status', 'in', statuses).limit(10).get();
      for (const job of queued.docs) {
        await run(job.id).catch(error => console.error('Local job failed', collection, error.message));
      }
    }
  } catch (error) {
    console.error('Local job poll failed', error.message);
  } finally {
    polling = false;
  }
}, 1000);
server.on('close',()=>clearInterval(timer));
