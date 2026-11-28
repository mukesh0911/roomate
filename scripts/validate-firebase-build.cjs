// Validate CI's public client configuration before any cloud mutations.
const REQUIRED = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID'];
function validateFirebaseBuild(env) {
  const missing = REQUIRED.map(key => 'VITE_FIREBASE_' + key).filter(key => typeof env[key] !== 'string' || !env[key].trim());
  if (missing.length) throw Error('Missing public Firebase build configuration: ' + missing.join(', '));
  if (!env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID !== env.FIREBASE_PROJECT_ID) throw Error('The client build and deployment must target the same explicit Firebase project.');
  if (env.VITE_USE_FIREBASE_EMULATORS === 'true') throw Error('A deployed build cannot use emulator configuration.');
  if (env.VITE_APP_CHECK_ENFORCED === 'true' && !env.VITE_FIREBASE_APP_CHECK_KEY?.trim()) throw Error('App Check enforcement requires the environment public site key.');
  return true;
}
if (require.main === module) {
  try { validateFirebaseBuild(process.env); console.log('Public Firebase build configuration matches the selected deployment project.'); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { validateFirebaseBuild };
