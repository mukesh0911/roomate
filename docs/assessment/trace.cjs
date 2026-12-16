// Link the November catalogue to named workflow evidence. Related does not mean fully covered.
const fs = require('node:fs');
const features = require('../master-product-blueprint/feature-target-map.json');
const results = require('./workflow-run.json').results;
const baseline = require('../master-product-blueprint/source-baseline.json');
const crypto = require('node:crypto');
const sources = {
  7:[23],8:[23],14:[39],22:[2,3,22],24:[30],25:[2],27:[24,25,30,36,37,38],
  29:[29],30:[26],31:[23],33:[23],34:[4,10,15,24],35:[5,9,12,24],36:[27],
  37:[5,10,25],38:[6,26,27],39:[16],42:[18],43:[11],44:[11],45:[2,29],
  46:[2,3],48:[2,3,29],49:[28],50:[7,17,28],52:[7,8,29],54:[33],
  58:[32],60:[21,31],61:[20,40],64:[2,3],65:[18],66:[19],68:[21],69:[13],
  72:[1],74:[20,40],80:[34]
};
const gaps={25:'G03',30:'G01 G02',34:'G02',35:'G02',37:'G02',38:'G02',55:'G03 G04 G05',58:'G01 G05'};
const write=(name,rows)=>fs.writeFileSync(__dirname+'/'+name+'.tsv',rows.map(row=>row.join('\t')).join('\n')+'\n');
const rows=[['id','feature','historicalPages','historicalTransitions','historicalSource','fileStatus','relatedWorkflow','gap']];
for(const f of features){
  const n=Number(f.id.slice(1));
  const hash=fs.existsSync(f.file)?crypto.createHash('sha256').update(fs.readFileSync(f.file)).digest('hex'):null;
  const status=!hash?'absent':!baseline[f.file]?'uncompared':baseline[f.file]===hash?'same hash':'different hash';
  rows.push([f.id,f.name,f.targetPages,f.targetTransitions,f.file,status,(sources[n]||[]).map(i=>'C'+i).join(' ')||'unmapped',gaps[n]||'-']);
}
write('features',rows);
write('workflows',[['id','scope','outcome','scenario'],...results.map((r,i)=>['C'+(i+1),i<21?'backend':'browser',r.status,r.name])]);
console.log(rows.length-1,'historical features,',rows.filter(r=>r[6]==='unmapped').length,'without a mapped workflow');
