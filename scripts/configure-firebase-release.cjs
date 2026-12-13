const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');

const { status, result } = JSON.parse(readFileSync(0, 'utf8'));
const sdk = result?.sdkConfig || result;
const project = process.env.FIREBASE_PROJECT;
if (status !== 'success' || !project || sdk?.projectId !== project || sdk?.appId !== process.env.FIREBASE_WEB_APP_ID) {
  throw new Error('Firebase Web App configuration does not match the selected release project.');
}
const hostedOrigin = `https://${project}.web.app`;
const appUrl = process.env.NESTMATE_APP_URL || hostedOrigin;
const functionOptions = {
  NESTMATE_APP_URL: appUrl,
  NESTMATE_ACCOUNT_DELETION_ENABLED: process.env.NESTMATE_ACCOUNT_DELETION_ENABLED || 'false',
  NESTMATE_ENFORCE_APP_CHECK: process.env.NESTMATE_ENFORCE_APP_CHECK || 'false',
  NESTMATE_RESEND_ENABLED: process.env.NESTMATE_RESEND_ENABLED || 'false',
  NESTMATE_EMAIL_FROM: process.env.NESTMATE_EMAIL_FROM || '',
  NESTMATE_EMAIL_WEBHOOK_URL: process.env.NESTMATE_EMAIL_WEBHOOK_URL || '',
  NESTMATE_EMAIL_WEBHOOK_SECRET_ENABLED: process.env.NESTMATE_EMAIL_WEBHOOK_SECRET_ENABLED || 'false',
  NESTMATE_MAIL_COLLECTION_ENABLED: process.env.NESTMATE_MAIL_COLLECTION_ENABLED || 'false',
};
if (functionOptions.NESTMATE_ENFORCE_APP_CHECK === 'true' && !process.env.VITE_FIREBASE_APP_CHECK_SITE_KEY) {
  throw new Error('App Check enforcement requires the registered web site key.');
}
if (functionOptions.NESTMATE_RESEND_ENABLED === 'true' && !functionOptions.NESTMATE_EMAIL_FROM) {
  throw new Error('Resend requires a verified sender in NESTMATE_EMAIL_FROM.');
}
const firebaseOptions = {
  VITE_FIREBASE_API_KEY: sdk.apiKey,
  VITE_FIREBASE_AUTH_DOMAIN: sdk.authDomain,
  VITE_FIREBASE_PROJECT_ID: sdk.projectId,
  VITE_FIREBASE_STORAGE_BUCKET: sdk.storageBucket,
  VITE_FIREBASE_MESSAGING_SENDER_ID: sdk.messagingSenderId,
  VITE_FIREBASE_APP_ID: sdk.appId,
  VITE_USE_FIREBASE_EMULATORS: 'false',
};
if (Object.values(firebaseOptions).some(value => typeof value !== 'string' || !value.trim())) {
  throw new Error('The release Web App must have all Firebase SDK values, including the default Storage bucket.');
}
const origins = [...new Set([appUrl, hostedOrigin, `https://${project}.firebaseapp.com`,
  ...(process.env.FIREBASE_STORAGE_CORS_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean)]
  .map(value => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.href !== `${url.origin}/`) {
      throw new Error('Storage CORS requires exact HTTPS origins.');
    }
    return url.origin;
  }))];
function dotenv(values) {
  return Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n';
}
mkdirSync('.firebase', { recursive: true });
writeFileSync('.env.release.local', dotenv(firebaseOptions));
writeFileSync(`functions/.env.${project}`, dotenv(functionOptions));
writeFileSync('.firebase/release.json', JSON.stringify({ storageBucket: sdk.storageBucket }));
writeFileSync('.firebase/release-cors.json', JSON.stringify([{ origin: origins, method: ['GET', 'HEAD'], responseHeader: ['Content-Type', 'Content-Disposition'], maxAgeSeconds: 3600 }]));
