const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

const project = process.argv[2];
const bucket = process.argv[3];
if (!project || !/^[a-z][a-z0-9-]{4,29}$/.test(project)) {
  throw new Error('Pass one explicit Firebase project ID.');
}

const privateFields = ['email', 'phone', 'phoneNumber', 'address', 'exactAddress', 'quizAnswers', 'documentPath', 'verificationDoc'];
const inventory = {
  users: ['status', 'onboardingComplete', 'roommateDiscoveryEnabled', 'preferencesV2', ...privateFields],
  publicProfiles: privateFields,
  privateUserData: ['email', 'phone'],
  userContacts: ['email', 'phone'],
  listings: ['status', 'ownerId', 'publicationVersion', 'contentApprovedVersion', 'ownerVerified', 'flatType', 'propertyType', 'bedCapacity', ...privateFields],
  publicListings: [...privateFields, 'ownerEmail', 'ownerPhone'],
  applications: ['status', 'applicationId', 'listingId', 'originConnectionId'],
  connections: ['status', 'listingId', 'applicationId', 'screeningAnswers'],
  chatRooms: ['participants', 'participantProfiles'],
};

function string(doc, key) { return doc?.[key]?.stringValue || ''; }
function present(doc, key) { return key in doc && !('nullValue' in doc[key]); }
function tally(report, key) { report[key] = (report[key] || 0) + 1; }

async function main() {
  const globalModules = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], {
    shell: process.platform === 'win32', encoding: 'utf8', windowsHide: true,
  }).trim();
  const cli = join(globalModules, 'firebase-tools', 'lib');
  const { getGlobalDefaultAccount } = require(join(cli, 'auth'));
  const { requireAuth } = require(join(cli, 'requireAuth'));
  const { getAccessToken } = require(join(cli, 'apiv2'));
  await requireAuth({ ...getGlobalDefaultAccount(), project });
  const api = async (url, options = {}) => {
    const response = await fetch(url, { ...options, headers: {
      'Content-Type': 'application/json', Authorization: `Bearer ${await getAccessToken()}`,
    }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Cloud inventory request returned HTTP ${response.status}.`);
    return response.json();
  };
  const root = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  if (bucket && ![`${project}.firebasestorage.app`, `${project}.appspot.com`].includes(bucket)) {
    throw new Error('Pass the default bucket of the selected Firebase project.');
  }
  const collections = {};
  for (const [collection, fields] of Object.entries(inventory)) {
    const counts = { documents: 0, fieldPresent: {} };
    let pageToken = '';
    do {
      const query = new URLSearchParams({ pageSize: '300' });
      if (pageToken) query.set('pageToken', pageToken);
      for (const field of fields) query.append('mask.fieldPaths', field);
      const result = await api(`${root}/${collection}?${query}`);
      for (const { fields: doc = {} } of result.documents || []) {
        counts.documents++;
        for (const field of fields) if (present(doc, field)) tally(counts.fieldPresent, field);
        if (collection === 'listings' && string(doc, 'status') === 'active') {
          tally(counts, 'active');
          if (!present(doc, 'ownerId')) tally(counts, 'activeWithoutOwner');
          if (doc.publicationVersion?.integerValue === '2' && !present(doc, 'contentApprovedVersion')) tally(counts, 'activeV2WithoutReview');
          if (doc.publicationVersion?.integerValue !== '2') tally(counts, 'activeLegacy');
          if (/pg|coliving|hostel/i.test(string(doc, 'flatType') + ' ' + string(doc, 'propertyType')) && !present(doc, 'bedCapacity')) tally(counts, 'activePgWithoutCapacity');
        }
      }
      pageToken = result.nextPageToken;
    } while (pageToken);
    collections[collection] = counts;
  }
  const otherCollections = [];
  let pageToken = '';
  do {
    const page = await api(`${root}:listCollectionIds`, {
      method: 'POST', body: JSON.stringify({ pageSize: 300, ...(pageToken ? { pageToken } : {}) }),
    });
    otherCollections.push(...(page.collectionIds || []).filter(collection => !Object.hasOwn(inventory, collection)));
    pageToken = page.nextPageToken;
  } while (pageToken);
  const operations = {};
  const database = root.slice(0, -'/documents'.length);
  try {
    const billing = await api(`https://cloudbilling.googleapis.com/v1/projects/${project}/billingInfo`);
    operations.billingEnabled = billing.billingEnabled === true;
  } catch (error) { operations.billingCheck = error.message; }
  try {
    const backup = await api(`${database}/backupSchedules`);
    operations.firestoreBackupSchedules = (backup.backupSchedules || []).length;
  } catch (error) { operations.firestoreBackupScheduleCheck = error.message; }
  try {
    const repo = await api(`https://artifactregistry.googleapis.com/v1/projects/${project}/locations/us-central1/repositories/gcf-artifacts`);
    operations.artifactCleanupPolicies = Object.keys(repo.cleanupPolicies || {}).length;
    operations.artifactCleanupDryRun = repo.cleanupPolicyDryRun === true;
  } catch (error) { operations.artifactCleanupCheck = error.message; }
  if (bucket) {
    const storageRoot = `https://storage.googleapis.com/storage/v1/b/${bucket}`;
    try {
      const config = await api(`${storageRoot}?fields=cors,lifecycle,softDeletePolicy`);
      const counts = {};
      const ownedPrefixes = new Set(['profiles', 'verificationDocs', 'verifications', 'listings', 'chats', 'accountExports', 'agreements']);
      let next = '';
      do {
        const query = new URLSearchParams({ maxResults: '500', fields: 'items(name),nextPageToken', ...(next ? { pageToken: next } : {}) });
        const page = await api(`${storageRoot}/o?${query}`);
        for (const item of page.items || []) {
          const prefix = item.name.split('/')[0];
          tally(counts, ownedPrefixes.has(prefix) ? prefix : 'other');
        }
        next = page.nextPageToken;
      } while (next);
      operations.storage = {
        corsRules: (config.cors || []).length, lifecycleRules: (config.lifecycle?.rule || []).length,
        softDeleteRetentionSeconds: Number(config.softDeletePolicy?.retentionDurationSeconds || 0), objectsByPrefix: counts,
      };
    } catch (error) { operations.storageCheck = error.message; }
  }
  console.log(JSON.stringify({ project, checkedAt: new Date().toISOString(), collections, otherCollections: otherCollections.sort(), operations }, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
