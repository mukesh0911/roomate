const { createRequire } = require('node:module'), path = require('node:path');
const fromFunctions = createRequire(path.resolve('app/functions/package.json'));
const { initializeApp, cert, deleteApp } = fromFunctions('firebase-admin/app');
const { getFirestore } = fromFunctions('firebase-admin/firestore');
async function main() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_SERVICE_ACCOUNT) throw Error('Environment-specific Firebase project and service account are required. No production fallback exists.');
  const reviewedCommit=process.env.GITHUB_SHA||process.env.NESTMATE_REVIEWED_COMMIT;
  if(!/^[a-f0-9]{40}$/.test(reviewedCommit||''))throw Error('An exact reviewed commit is required for production promotion.');
  let credential;try{credential=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);}catch{throw Error('The environment service-account credential is not valid JSON.');}
  if (credential.project_id !== process.env.FIREBASE_PROJECT_ID) throw Error('Service account and deployment project do not match.');
  const app = initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID, credential: cert(credential) });
  try {
    const marker = (await getFirestore(app).doc('discoveryConfig/v2').get()).data();
    if (marker?.ready !== true || marker.backendReleaseVersion !== 'marketplace-v2' || marker.deployedAcceptance !== true) throw Error('V2 backend, indexes, restricted rules, migration and deployed acceptance must be reviewed before hosting promotion.');
    if(marker.approvedCommit!==reviewedCommit||marker.stagingAcceptance?.commit!==reviewedCommit||marker.stagingAcceptance?.projectId!=='nestmate-staging-20261126'||marker.stagingAcceptance?.status!=='Pass')throw Error('This exact commit needs reviewed staging acceptance and an explicit production approval record.');
    console.log('Reviewed V2 deployment readiness confirmed for the configured environment.');
  } finally { await deleteApp(app); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
