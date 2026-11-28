const { test } = require('node:test'), assert = require('node:assert/strict');
const { validateFirebaseBuild } = require('./validate-firebase-build.cjs');
const config = {
  FIREBASE_PROJECT_ID: 'test-staging', VITE_FIREBASE_PROJECT_ID: 'test-staging',
  VITE_FIREBASE_API_KEY: 'public-key', VITE_FIREBASE_AUTH_DOMAIN: 'test-staging.firebaseapp.com',
  VITE_FIREBASE_STORAGE_BUCKET: 'test-staging.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123', VITE_FIREBASE_APP_ID: '1:123:web:test',
};
test('deployment configuration requires every public Firebase field without echoing their values', () => {
  for (const key of Object.keys(config).filter(k => k.startsWith('VITE_'))) {
    assert.throws(() => validateFirebaseBuild({ ...config, [key]: ' ' }), error => error.message.includes(key) && !error.message.includes('public-key'));
  }
});
test('deployment rejects a client project mismatch and emulator flags', () => {
  assert.throws(() => validateFirebaseBuild({ ...config, VITE_FIREBASE_PROJECT_ID: 'production' }), /same explicit/);
  assert.throws(() => validateFirebaseBuild({ ...config, VITE_USE_FIREBASE_EMULATORS: 'true' }), /emulator/);
  assert.throws(() => validateFirebaseBuild({ ...config, VITE_APP_CHECK_ENFORCED: 'true' }), /site key/);
  assert.equal(validateFirebaseBuild({ ...config, VITE_APP_CHECK_ENFORCED: 'true', VITE_FIREBASE_APP_CHECK_KEY: 'environment-site-key' }), true);
  assert.equal(validateFirebaseBuild(config), true);
});
