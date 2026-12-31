// Offline preflight. Run after building, with the intended web and Functions
// release variables in the shell. Never log values or contact a live provider.
const { readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { deploymentOptions } = require('./notificationConfig');

function assessRelease(env, root = join(__dirname, '..')) {
  const missing = [];
  const present = key => Boolean(env[key]?.trim());
  const config = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
  const pkg = JSON.parse(readFileSync(join(root, config.functions.source, 'package.json'), 'utf8'));
  if (config.functions.runtime !== 'nodejs' + pkg.engines.node) missing.push('Functions runtime mismatch');
  for (const path of [config.firestore.rules, config.firestore.indexes, config.storage.rules,
    join(config.functions.source, pkg.main), join(config.hosting.public, 'index.html'), join(config.hosting.public, 'sw.js')]) {
    if (!statSync(join(root, path), {throwIfNoEntry:false})?.size) missing.push('Missing asset ' + path);
  }
  if (!config.hosting.rewrites?.some(r => r.source === '**' && r.destination === '/index.html')) {
    missing.push('Missing SPA deep link rewrite');
  }
  const options = deploymentOptions({...env, FUNCTIONS_CONTROL_API:'false'});
  for (const key of ['API_KEY','AUTH_DOMAIN','PROJECT_ID','STORAGE_BUCKET','MESSAGING_SENDER_ID','APP_ID']) {
    if (!present('VITE_FIREBASE_' + key)) missing.push('VITE_FIREBASE_' + key);
  }
  if (env.VITE_USE_FIREBASE_EMULATORS === 'true' || env.VITE_FIREBASE_PROJECT_ID?.startsWith('demo-')) {
    missing.push('Local Firebase target');
  }
  if (!options.chatPush) missing.push('NESTMATE_CHAT_PUSH_ENABLED');
  if (!present('VITE_FIREBASE_VAPID_KEY')) missing.push('VITE_FIREBASE_VAPID_KEY');
  if (!options.enforceAppCheck) missing.push('NESTMATE_ENFORCE_APP_CHECK');
  if (!present('VITE_FIREBASE_APP_CHECK_SITE_KEY')) missing.push('VITE_FIREBASE_APP_CHECK_SITE_KEY');
  if (!options.resend && !present('NESTMATE_EMAIL_WEBHOOK_URL') && env.NESTMATE_MAIL_COLLECTION_ENABLED !== 'true') {
    missing.push('Email provider');
  }
  return missing;
}

if (require.main === module) {
  const gaps = assessRelease(process.env);
  console.log(JSON.stringify({scope:'local release inputs only', gaps}, null, 2));
  if (gaps.length) process.exitCode = 1;
}
module.exports = { assessRelease };
