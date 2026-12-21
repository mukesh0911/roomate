const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const table=name=>{
  const [first,...rows]=read(name).replace(/\r?\n$/,'').split(/\r?\n/);
  const keys=first.split('\t');
  return rows.map(line=>{
    const parts=line.split('\t');
    assert.equal(parts.length,keys.length,line);
    return Object.fromEntries(keys.map((k,i)=>[k,parts[i]]));
  });
};
const f=table('../features.tsv'),h=table('historical.tsv');
assert.deepEqual(h.map(r=>r.id),f.filter(r=>r.relatedWorkflow==='unmapped').map(r=>r.id));
const observations=['browser','follow-up','recovery','edges'].map(name=>JSON.parse(read(name+'.json')));
const all=observations.flatMap(r=>r.samples);
const controls=Object.keys(JSON.parse(read('../controls.json')));
const captured=new Set(all.map(s=>s.name));
const paths=[...new Set(controls.map(k=>k.split(' ')[0]))];
for(const i of paths.keys()) for(const w of [390,1440]) assert(captured.has('route-'+i+'-'+w));
const fit=JSON.parse(read('fit.json'));
assert.equal(fit.cases.length,42);
for(const t of fit.thresholds){
  for(const k of ['include','incomplete','avoid','review'])
    assert.equal(t[k],fit.cases.filter(c=>c.expectation===k&&c.score!==null&&c.score>=t.min).length);
}
for(const doc of ['README.md','CONTRACTS.md','MATCHING.md','UX.md','../DECISIONS.md','../README.md']){
  for(const hit of read(doc).matchAll(/\]\(([^)]+)\)/g)){
    if(hit[1].startsWith('https://'))continue;
    assert(fs.existsSync(path.resolve(__dirname,path.dirname(doc),hit[1])),hit[1]);
  }
}
const issues=read('../DECISIONS.md');
const contracts=read('CONTRACTS.md');
const trace=table('trace.tsv');
for(const row of trace){
  for(const id of row.issues.match(/G\d+/g)||[])assert(issues.includes(id),id);
  for(const id of row.acceptance.match(/A\d+/g)||[])assert(contracts.includes('| '+id+' '),id);
  for(const id of row.features.match(/F\d+/g)||[])assert(f.some(x=>x.id===id),id);
}
for(let i=1;i<=17;i++){
  const key='G'+String(i).padStart(2,'0');
  assert(trace.some(r=>r.issues.includes(key)),key);
}
console.log({historical:h.length,routePairs:paths.length,samples:all.length,trace:trace.length,probeErrors:observations.flatMap(r=>r.errors).map(x=>x.id),businessAcceptance:'OPEN'});
