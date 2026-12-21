// Verify evidence structure independently of business outcomes.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const read=name=>fs.readFileSync(__dirname+'/'+name,'utf8');
const rows=(name,delimiter='\t')=>{
  const [header,...body]=read(name).replace(/\r?\n$/,'').split(/\r?\n/);
  const columns=header.split(delimiter);
  return body.map((row,i)=>{
    const values=row.split(delimiter);
    assert.equal(values.length,columns.length,name+' row '+(i+2));
    return Object.fromEntries(columns.map((k,j)=>[k,values[j]]));
  });
};
const checks=rows('workflows.tsv');
const features=rows('features.tsv');
const remaining=rows('reconciliation.tsv');
const units=rows('unit.tsv');
const visibility=rows('visibility.csv',',');
const screens=rows('surfaces.tsv');
const controls=JSON.parse(read('controls.json'));
const gaps=read('DECISIONS.md');
const unique=(records,key,count)=>{
  assert.equal(records.length,count);
  assert.equal(new Set(records.map(key)).size,count);
};
unique(features,x=>x.id,81);
unique(units,x=>x.id,679);
assert.deepEqual(remaining.map(x=>x.feature),features.filter(x=>x.relatedWorkflow==='unmapped').map(x=>x.id));
for(const r of remaining) {
  for(const id of r.currentEvidence.match(/U\d{3}/g)||[]) assert.ok(units.some(u=>u.id===id && u.status==='passed'),id);
}
unique(checks,x=>x.id,40);
unique(visibility,x=>[x.intents,x.listing,x.visibility].join(':'),72);
unique(screens,x=>x.requested+' '+x.width,34*7);
for(const row of features){
  for(const id of row.relatedWorkflow.match(/C\d+/g)||[]) assert.ok(checks.some(c=>c.id===id),id);
  for(const id of row.gap.match(/G\d+/g)||[]) assert.ok(gaps.includes('### '+id),id);
}
for (const s of screens) {
  if(['390','1440'].includes(s.width)) assert.equal(controls[s.requested+' '+s.width].length,Number(s.visibleControls));
}
const o=JSON.parse(read('observations.json'));
const issues={
  failedWorkflows:checks.filter(c=>c.outcome!=='PASS').length,
  featuresWithoutMappedWorkflow:features.filter(f=>f.relatedWorkflow==='unmapped').length,
  visibilityExceptions:visibility.filter(v=>v.visibility!=='true' && (v.inPeople!=='0'||v.detailReturned==='true')).length,
  distinctRequestMissing:o.otherListingWhilePending.sameId||o.otherListingAfterAcceptance.sameId,
  viewportOverflow:screens.filter(s=>Number(s.overflowPx)>0).length
};
console.log('Evidence references checked. Open review items:',issues);
if(process.argv.includes('--gate') && Object.values(issues).some(Boolean))process.exitCode=1;
