const test = require('node:test');
const assert = require('node:assert/strict');
const { assessRelease } = require('./releaseReadiness.cjs');

test('preflight distinguishes missing release inputs from unavailable build output without printing values',()=>{
  const env = {VITE_FIREBASE_API_KEY:'private-fixture',VITE_FIREBASE_PROJECT_ID:'demo-audit'};
  const gaps = assessRelease(env);
  assert.ok(gaps.includes('Local Firebase target'));
  assert.ok(gaps.includes('Email provider'));
  assert.ok(gaps.includes('VITE_FIREBASE_VAPID_KEY'));
  assert.ok(!JSON.stringify(gaps).includes('private-fixture'));
  assert.ok(!gaps.some(gap=>gap.startsWith('Missing asset') && !gap.includes('dist/')));
  const ready = assessRelease({...env, VITE_FIREBASE_PROJECT_ID:'example',
    VITE_FIREBASE_AUTH_DOMAIN:'example.test', VITE_FIREBASE_STORAGE_BUCKET:'example.test',
    VITE_FIREBASE_MESSAGING_SENDER_ID:'123', VITE_FIREBASE_APP_ID:'example',
    NESTMATE_CHAT_PUSH_ENABLED:'true',VITE_FIREBASE_VAPID_KEY:'fixture',
    NESTMATE_ENFORCE_APP_CHECK:'true',VITE_FIREBASE_APP_CHECK_SITE_KEY:'fixture',
    NESTMATE_MAIL_COLLECTION_ENABLED:'true'});
  assert.deepEqual(ready.filter(gap=>!gap.startsWith('Missing asset dist/')),[]);
});
