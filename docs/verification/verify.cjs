/* Verify synthetic local records. This is not a hosted release gate. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const read = file => fs.readFileSync(path.join(__dirname,
  fs.existsSync(path.join(__dirname,'dec18',file)) ? 'dec18' : '',file), 'utf8');
const load = file => JSON.parse(read(file + '.json'));
const runs = ['browser', 'follow-up', 'edges', 'recovery'].map(load);
const errors = runs.flatMap(r => r.errors);
const samples = runs.flatMap(r => r.samples);
const timings = runs.flatMap(r => r.timings);
const checks = [];
function check(name, condition, detail) {
  checks.push({ name, pass: !!condition });
  if (!condition) console.error('FAIL', name, detail || '');
}
check('Browser trials', errors.length === 0, errors);
check('First DOM frame samples', runs.slice(0,2).every(run =>
  run.timings.every(row=>Number.isFinite(row.firstDomFrameMs) && row.firstDomFrameMs >= 0)));
check('Identity review cycle', ['pending-0','returned','pending-1','approved'].every(stage =>
  runs[2].samples.some(s => s.name === 'identity-' + stage + '-390')));
const suites = load('tests');
check('Release copy', suites.releaseBundle.conditionalCopy && suites.releaseBundle.scriptCount > 0);
const catalogue = read('historical.tsv').trim().split(/\r?\n/).slice(1).map(line=>line.split('\t'));
const acceptance = read('UAT.md');
check('Historical acceptance links', catalogue.length === 43 &&
  new Set(catalogue.map(row=>row[0])).size === 43 &&
  catalogue.every(([,evidence,boundary,uat])=>evidence && boundary && /^U\d\d$/.test(uat) && acceptance.includes('[ ] '+uat+' ')));
for (const [kind, minimum] of [['frontend',686],['rules',87]]) {
  check(kind, Object.values(suites[kind]).reduce((sum,n)=>sum+n,0) >= minimum);
}
for (const [key, test] of [
  ['Page width', s => s.overflow === 0],
  ['Selected tab', s => s.clippedTab === false]
]) {
  const failing = samples.filter(s => !test(s)).map(s => s.name);
  check(key, failing.length === 0, failing);
}
check('Route matrix', [390,1440].every(width =>
  Array.from({length:34},(_,i) => 'route-'+i+'-'+width).every(name => samples.some(s => s.name === name))));
check('Draft survives rejected save', load('requests').some(o => o.draftRetained === true));
for (const action of ['Connect','Accept','Message','Send','Save profile','Preferences','Apply','Delivery','Pause','Resume','Create listing','Edit listing']) {
  const t = timings.find(row => row.action === action);
  check(action, Number.isFinite(t?.feedbackMs) && Number.isFinite(t?.confirmedMs), t);
}
const { cases } = load('fit');
check('42 matching scenarios', cases.length === 42 && cases.every(c =>
  (c.kind !== 'room' || c.card === c.score) &&
  (c.expectation !== 'incomplete' || c.score === null) &&
  (c.expectation !== 'include' || c.meetsRequirements) &&
  (!['incomplete','avoid'].includes(c.expectation) || !c.meetsRequirements)));
const observed = load('observations');
check('Consent', !observed.legacy.detail && !observed.optedOut.people && observed.optedIn.people === 1);
check('Inquiry isolation and accounting', observed.used === 1 && observed.sameContextReused &&
  !observed.otherListingWhilePending.sameId && observed.otherListingAfterAcceptance.status === 'pending');
const matrix = read('visibility.csv').trim().split(/\r?\n/).slice(1).map(line => line.split(','));
check('72 visibility cases', matrix.length === 72 &&
  new Set(matrix.map(row => row.slice(0,3).join(','))).size === 72 &&
  matrix.every(([goals,listing,flag,count,detail]) => {
    const intents = goals.split('+');
    const visible = flag === 'true' && (intents.includes('team_up') ||
      (listing === 'resident' && intents.includes('have_room')));
    return count === String(Number(visible)) && detail === String(visible);
  }));
const follow = runs[1].samples.map(s => s.name);
check('Live inventory without navigation',['after-pause-390','after-resume-390'].every(name=>follow.includes(name)));
check('Publisher review and submission',['create-review','created','edit-review','edited'].every(stage=>follow.includes(stage+'-1440')));
const market = load('market-after');
check('Market load', !market.failures.length && ['connect','accept','acceptReplay'].every(action =>
  market.serviceMs[action].length === 12) && market.serviceMs.resume.length === 2);
const landing = load('landing-after');
check('Deferred preview', [390,1440].every(width => {
  const row = landing.find(x => x.width === width);
  const backend = f => f.file.startsWith('nestmateBackend-');
  return row && !row.initial.some(backend) && row.afterScroll.some(backend);
}));
const workflow = load('integrated');
check('Integrated workflows', workflow.sourceChangedDuringRun === false && workflow.results.length >= 41 &&
  workflow.results.some(r=>r.name.includes('second tab')) &&
  workflow.results.every(r => r.status === 'PASS'));
const changed = Object.entries(workflow.sourceHashes).filter(([p,hash]) => {
  const bytes = fs.readFileSync(path.resolve(__dirname,'../..',p));
  // Text files can be checked out with either Git line-ending policy.
  const lf = bytes.toString('utf8').replace(/\r\n/g,'\n');
  return ![bytes,lf,lf.replace(/\n/g,'\r\n')].some(body => createHash('sha256').update(body).digest('hex') === hash);
}).map(([p]) => p);
check('Integrated source snapshot', !changed.length, changed);
console.table(timings.map(({action,feedbackMs,confirmedMs})=>({action,feedbackMs,confirmedMs})));
console.log(samples.length, 'screens captured,', checks.filter(c=>c.pass).length, 'of', checks.length, 'local checks passed');
process.exitCode = checks.some(c=>!c.pass) ? 1 : 0;
