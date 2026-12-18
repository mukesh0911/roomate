// Run after both browser modes finish. The comparison preserves each run's original observations.
const fs=require('node:fs');
const path=require('node:path');
const rows=(prefix)=>['browser','follow-up'].flatMap(name=>require(prefix+name+'.json').timings);
const prior=rows('../');
const current=rows('./');
const ms=value=>Number.isFinite(value)?value:'—';
const text=[
  '# Browser action timings',
  '',
  'All values are milliseconds. Each row compares one observation on 17 December with one on 18 December. Machines were under varying load. No distribution or production speedup can be inferred.',
  '',
  '| Action | Earlier UI | Earlier confirmation | Current first DOM frame | Current UI | Current confirmation |',
  '|---|---:|---:|---:|---:|---:|',
  ...current.map(row=>{
    const last=prior.find(item=>item.action===row.action);
    return '| '+row.action+' | '+[last?.feedbackMs,last?.confirmedMs,row.firstDomFrameMs,row.feedbackMs,row.confirmedMs].map(ms).join(' | ')+' |';
  }),
  '',
  'The first DOM frame records the first animation frame after a DOM change following the click. It may reflect an unrelated update. UI is the observed button state, text, thread or composer change. Confirmation checks persistence except for Message, which waits for the composer. These timers include Playwright dispatch and polling overhead. UI and confirmation are observed concurrently. Missing observations are marked with a dash.',
  '',
  'Create and Edit measure the final submit click through the pending review record, including photo staging for creation. The separate moderator and public visibility steps are covered by the market cycle. Create and Edit had no prior browser baseline. The [earlier recipient delivery test](../recovery.json) observed delivery after 1,065 ms separately from the sender’s local message.',
  ''
];
fs.writeFileSync(path.join(__dirname,'timings.md'),text.join('\n'));
