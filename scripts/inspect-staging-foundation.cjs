// Read-only metadata verification for the isolated staging project. No user data reads.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
let firebaseRoot;
try { firebaseRoot = path.dirname(require.resolve('firebase-tools/package.json')); }
catch {
  const root = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32', windowsHide: true }).trim();
  firebaseRoot = path.join(root, 'firebase-tools');
}
const cli = name => require(path.join(firebaseRoot, 'lib', name));
async function main() {
  const project = 'nestmate-staging-20261126';
  await cli('requireAuth').requireAuth({ ...cli('auth').getGlobalDefaultAccount(), project, nonInteractive: true });
  const Client = cli('apiv2').Client, options = { skipLog: { reqBody: true, resBody: true } };
  const billing = (await new Client({ urlPrefix: 'https://cloudbilling.googleapis.com', apiVersion: 'v1' }).get('/projects/' + project + '/billingInfo', options)).body;
  const firestore = new Client({ urlPrefix: 'https://firestore.googleapis.com', apiVersion: 'v1' }), rules = new Client({ urlPrefix: 'https://firebaserules.googleapis.com', apiVersion: 'v1' });
  const actual = []; let pageToken;
  do {
    const response = (await firestore.get('/projects/' + project + '/databases/(default)/collectionGroups/-/indexes', { ...options, ...(pageToken ? { queryParams: { pageToken } } : {}) })).body;
    actual.push(...(response.indexes || [])); pageToken = response.nextPageToken;
  } while (pageToken);
  const key = (group, scope, fields) => JSON.stringify([group, scope, fields.filter(f => f.fieldPath !== '__name__').map(f => [f.fieldPath, f.order || f.arrayConfig])]);
  const expected = JSON.parse(fs.readFileSync('app/firestore.indexes.json', 'utf8')).indexes;
  const definitions = expected.map(index => {
    const match = actual.find(row => key(row.name.split('/collectionGroups/')[1].split('/')[0], row.queryScope, row.fields) === key(index.collectionGroup, index.queryScope, index.fields));
    return { collectionGroup: index.collectionGroup, state: match?.state || 'MISSING', definitionHash: crypto.createHash('sha256').update(JSON.stringify(index)).digest('hex') };
  });
  let release;
  try {
    const current = (await rules.get('/projects/' + project + '/releases/cloud.firestore', options)).body;
    const set = (await rules.get('/' + current.rulesetName, options)).body;
    const file = set.source.files.find(f => f.name.endsWith('firestore.rules'));
    const digest = source => crypto.createHash('sha256').update(source.replace(/\r\n/g, '\n')).digest('hex');
    release = { release: current.name, updatedAt: current.updateTime, normalizedSourceHash: file ? digest(file.content) : null, matchesCurrent: file ? digest(file.content) === digest(fs.readFileSync('app/firestore.rules', 'utf8')) : false };
  } catch { release = { status: 'Not verified' }; }
  let ttl;
  try { const field = (await firestore.get('/projects/' + project + '/databases/(default)/collectionGroups/operationLimits/fields/expiresAt', options)).body; ttl = { state: field.ttlConfig?.state || 'NOT_ENABLED' }; }
  catch { ttl = { state: 'Not verified' }; }
  let authentication;
  try {
    const config = (await new Client({ urlPrefix: 'https://identitytoolkit.googleapis.com', apiVersion: 'admin/v2' }).get('/projects/' + project + '/config', options)).body;
    authentication = { configuration: 'Present', emailPasswordEnabled: config.signIn?.email?.enabled === true, stagingDomainsAuthorized: [project + '.web.app', project + '.firebaseapp.com'].every(domain => config.authorizedDomains?.includes(domain)), googleOAuth: 'Not verified', emailDelivery: 'Not verified' };
  } catch (error) { authentication = { configuration: String(error.message).includes('CONFIGURATION_NOT_FOUND') ? 'CONFIGURATION_NOT_FOUND' : 'Not verified' }; }
  const report = { project, checkedAt: new Date().toISOString(), billingEnabled: billing.billingEnabled === true, rules: release, indexes: { expected: expected.length, ready: definitions.filter(i => i.state === 'READY').length, building: definitions.filter(i => i.state === 'CREATING').length, missing: definitions.filter(i => i.state === 'MISSING').length, definitions }, ttl, authentication, writes: 'None; metadata inspection only', coreDeployedAcceptance: 'Not verified' };
  fs.mkdirSync('.artifacts/production-readiness-v2', { recursive: true });
  fs.writeFileSync('.artifacts/production-readiness-v2/staging-foundation.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, indexes: { ...report.indexes, definitions: undefined } }, null, 2));
}
main().catch(() => { console.error('Staging metadata could not be verified. Check the Firebase CLI login and metadata-read permissions; no user records were modified.'); process.exitCode = 1; });
