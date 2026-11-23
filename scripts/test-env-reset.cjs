#!/usr/bin/env node
/**
 * Test Environment Reset Gateway
 * Idempotently purges auth and firestore databases on running local emulators.
 */
const { assertTestEnvironment } = require('../tests/helpers/environmentGuard.cjs');

assertTestEnvironment('test:env:reset');

const candidateHosts = [
  { auth: '127.0.0.1:19099', firestore: '127.0.0.1:18080' }, // Isolated E2E ports
  { auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080' },   // Default ports
];

const PROJECT_ID = 'demo-nestmate';

async function resetHost({ auth, firestore }) {
  try {
    const authRes = await fetch(`http://${auth}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
    const fsRes = await fetch(`http://${firestore}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
    if (authRes.ok && fsRes.ok) {
      console.log(`[TEST-ENV-RESET] Successfully purged emulator at Auth=${auth}, Firestore=${firestore}`);
      return true;
    }
  } catch (err) {
    // Port not listening
  }
  return false;
}

async function main() {
  console.log('[TEST-ENV-RESET] Resetting emulator databases...');
  let anyReset = false;
  for (const host of candidateHosts) {
    const success = await resetHost(host);
    if (success) anyReset = true;
  }
  if (!anyReset) {
    console.log('[TEST-ENV-RESET] Note: No active emulator was reachable. If emulators are offline, no reset was required.');
  }
}

main().catch(err => {
  console.error('[TEST-ENV-RESET-ERROR]', err);
  process.exit(1);
});
