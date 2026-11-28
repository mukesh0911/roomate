const fs=require('node:fs'),path=require('node:path');
const project=process.env.FIREBASE_PROJECT_ID,target=process.env.DEPLOY_TARGET;
if(!['staging','production'].includes(target)||!project)throw Error('Choose an explicit deployment environment and project.');
if(target==='staging'&&project!=='nestmate-staging-20261126')throw Error('Staging must use its isolated project.');
if(target==='production'&&project!=='nestmate-eb562')throw Error('Production promotion must explicitly select the existing production project.');
let credential;try{credential=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'{}');}catch{throw Error('The environment service-account credential is not valid JSON.');}
if(credential.project_id!==project||!credential.private_key||!credential.client_email)throw Error('Provide the selected environment service account.');
if(!process.env.RUNNER_TEMP||!process.env.GITHUB_ENV)throw Error('This credential preparer is for the isolated CI runner.');
const file=path.join(process.env.RUNNER_TEMP,'nestmate-firebase-credentials.json');
fs.writeFileSync(file,JSON.stringify(credential),{mode:0o600});
fs.appendFileSync(process.env.GITHUB_ENV,`GOOGLE_APPLICATION_CREDENTIALS=${file}\n`);
console.log('Explicit environment and service-account project match.');
