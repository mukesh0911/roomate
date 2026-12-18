/* Run at repository root with the frontend Vitest JSON and rules Vitest JSON paths. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function summarize(file) {
  const data = read(file);
  assert.ok(data.success && data.numTotalTests > 0 && data.numTotalTests === data.numPassedTests);
  return Object.fromEntries(data.testResults.map(suite => {
    const tests = suite.assertionResults;
    assert.ok(tests.every(t => t.status === 'passed'));
    return [path.basename(suite.name), tests.length];
  }));
}
const frontend = summarize(process.argv[2]);
const rules = summarize(process.argv[3]);
const files = fs.readdirSync('app/dist/assets').filter(name => name.endsWith('.js'));
assert.ok(files.length);
const labels = ['Continue as Seeker','Continue as Owner','match % on every room'];
let conditionalCopy = false;
for(const file of files) {
  const content = fs.readFileSync(path.join('app/dist/assets', file),'utf8');
  for(const label of labels) assert.ok(!content.includes(label), 'Unexpected text in '+file+': '+label);
  if (content.includes('see match scores when enough details are available')) conditionalCopy = true;
}
assert.ok(conditionalCopy, 'Conditional guest match explanation missing');
const result = {frontend, rules, releaseBundle: {scriptCount:files.length, excludedLabels:labels, conditionalCopy}};
fs.writeFileSync(path.join(__dirname,'dec18','tests.json'),JSON.stringify(result,null,2)+'\n');
for (const [type, counts] of Object.entries({frontend, rules})) console.log(type,Object.values(counts).reduce((a,b)=>a+b,0));
