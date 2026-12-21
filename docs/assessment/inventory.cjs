// Run from repository root. Inventory source declarations, not runtime instances.
const fs = require('node:fs');
const ts = require('../../app/node_modules/typescript');
const files = require('node:child_process').execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const tables = {};
function add(table, columns, ...row) {
  const rows = tables[table] ||= [columns.split(' ')];
  if (row.length !== rows[0].length) throw Error(table);
  rows.push(row);
}
const read = file => fs.readFileSync(file,'utf8');
for (const file of files.filter(f=>/^(app\/|scripts\/|tests\/|\.github\/|playwright|package)/.test(f))) {
  const test = /(?:\.test\.|\.spec\.|node-test|^tests\/|^scripts\/test-|\.attacks\.test)/.test(file);
  const kind = test?'test':file.startsWith('app/src/')?'client':file.startsWith('app/functions/')?'functions':file.startsWith('app/public/')?'public':'infrastructure';
  add('files','file category',file,kind);
  if (file.endsWith('.rules')) {
    read(file).split('\n').forEach((s,i)=>{
      if (/^\s*(match |allow |function )/.test(s)) add('rules','source declaration',file+':'+(i+1),s.trim());
    });
  }
  if (!/\.(js|ts|cjs|tsx|jsx)$/.test(file)) continue;
  const src=read(file);
  const sf=ts.createSourceFile(file,src,ts.ScriptTarget.Latest,true);
  const loc = pos => file+':'+(sf.getLineAndCharacterOfPosition(pos).line+1);
  const short = n=>n?.getText(sf).replace(/\s+/g,' ').slice(0,110)||'';
  function visit(n,owner='module') {
    const at=loc(n.getStart(sf));
    if (ts.isImportDeclaration(n)) add('imports','source dependency',at,n.moduleSpecifier.text);
    if (ts.isFunctionLike(n) && n.body) {
      const name=short(n.name)||short(n.parent.name);
      if (name) {
        owner=name;
        if(!test) add('functions','source name',at,name);
      }
    }
    if(ts.isCallExpression(n)){
      const name=short(n.expression);
      const arg=n.arguments[0];
      if(name==='require' && arg && ts.isStringLiteral(arg)) add('imports','source dependency',at,arg.text);
      if(test && /^(it|describe|test|check|scenario|step)(\.|$)/.test(name)) add('tests','source kind title',at,name,short(arg));
      if(!test && /(^|\.)(collection|collectionGroup|doc|onSnapshot|getDoc|getDocs|setDoc|updateDoc|deleteDoc|runTransaction|httpsCallable|onCall|onRequest|onSchedule|onDocument\w+|uploadBytes|getDownloadURL|signIn\w+|addEventListener|useState|useEffect|useStore|navigate|createUser\w+)$/.test(name))
        add('operations','source owner call inputs',at,owner,name,n.arguments.slice(0,2).map(short).join(', '));
    }
    if(!test && ts.isBinaryExpression(n) && /^exports\./.test(short(n.left))) add('exports','source endpoint',at,short(n.left));
    if(!test && (ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n))){
      const tag=short(n.tagName);
      const attrs=n.attributes.properties.map(x=>short(x.name));
      if(tag==='Route') add('routes','source path element',at,...['path','element'].map(k=>short(n.attributes.properties.find(x=>short(x.name)===k)?.initializer)));
      add('jsx','source owner tag attributes',at,owner,tag,attrs.join(' '));
    }
    if(!test && ts.isPropertyAccessExpression(n) && /^(process\.env|import\.meta\.env)$/.test(short(n.expression))) add('environment','source key',at,short(n.name));
    ts.forEachChild(n,c=>visit(c,owner));
  }
  visit(sf);
  if(file.endsWith('exploreEngine.js')){
    let owner='module';
    src.split('\n').forEach((line,i)=>{
      owner=line.match(/^\s*(?:async )?function\s+(\w+)/)?.[1]||owner;
      for(const m of line.matchAll(/<(button|input|textarea|select|form|a|dialog|section|nav)\b([^>]{0,800})>/gi))
        add('html','source column nearestFunction tag bindings',file+':'+(i+1),m.index+1,owner,m[1],(m[2].match(/(?:data-[\w-]+|role|id|type|aria-label)\b(?:="[^"]*")?/g)||[]).join(' '));
      for(const m of line.matchAll(/data-[a-z][\w-]*/gi))
        add('bindings','source column nearestFunction attribute usage',file+':'+(i+1),m.index+1,owner,m[0],line.slice(Math.max(0,m.index-1),m.index)==='['?'selector':'reference');
    });
  }
}
const counts={};
for(const [name,rows] of Object.entries(tables)){
  const content=rows.map(r=>r.map(x=>JSON.stringify(String(x))).join('\t')).join('\n')+'\n';
  fs.writeFileSync(__dirname+'/'+name+'.tsv',content);
  counts[name]=rows.length-1;
}
console.log(counts);
