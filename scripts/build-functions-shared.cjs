const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
process.chdir(path.resolve(__dirname,'..'));
const {transformSync,buildSync}=require('../app/node_modules/esbuild');
for(const [name,out] of [['matching','sharedMatching'],['userIntent','sharedUserIntent'],['compatibilityV3','sharedCompatibilityV3'],['preferenceSchema','sharedPreferenceSchema']]){
 const source=fs.readFileSync(`app/src/lib/${name}.ts`,'utf8').replace(/\r\n/g,'\n');
 const output=(`// Generated from src/lib/${name}.ts (${crypto.createHash('sha256').update(source).digest('hex')}).\n`+(name==='preferenceSchema'?buildSync({entryPoints:[`app/src/lib/${name}.ts`],bundle:true,platform:'node',format:'cjs',target:'node22',write:false,legalComments:'none'}).outputFiles[0].text:transformSync(source,{loader:'ts',format:'cjs',target:'node22',legalComments:'none' }).code.replace('require("./preferenceSchema")','require("./sharedPreferenceSchema")').replace('require("./compatibilityV3")','require("./sharedCompatibilityV3")'))).replace(/\r\n/g,'\n');
 const file=`app/functions/${out}.js`;
 if(process.argv.includes('--check')){if(!fs.existsSync(file)||fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==output)throw Error('Regenerate shared Functions contracts: node scripts/build-functions-shared.cjs');}
 else fs.writeFileSync(file,output);
}
