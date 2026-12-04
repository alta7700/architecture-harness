// Consume the actual application and architecture verdicts against one shared Git history.
import assert from 'node:assert/strict';
import { execFileSync,spawn,spawnSync } from 'node:child_process';
import { copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { dirname,join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const out = resolve(process.argv[2]), project = join(out,'project'), reports = join(out,'reports');
const test = dirname(fileURLToPath(import.meta.url)), kit = resolve(test,'..');
const file = (name)=>join(reports,name+'.json');
const read = path=>JSON.parse(readFileSync(path,'utf8'));
const record = (path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n');
const rows = read(join(out,'checkpoints.json'));
const remote = join(out,'deployment.git');
const env = {...process.env,DATABASE_URL:process.env.DATABASE_URL ?? process.env.HARNESS_POSTGRES_URL,
  HARNESS_RELEASE_ACTOR:'trial-owner',HARNESS_RELEASE_OWNERS:'trial-owner',HARNESS_DEPLOY_PROVIDER:join(test,'adapter.mjs')};
const git = (...args)=>execFileSync('git',args,{cwd:project,env,encoding:'utf8'}).trim();
const call = (path,args,expected=0)=>{
  const result = spawnSync(process.execPath,[join(kit,path),...args],{env,encoding:'utf8',maxBuffer:32*1024*1024});
  assert.equal(result.status,expected, (result.stderr+'\n'+result.stdout).slice(-1800));
  return result.stdout.trim();
};
const control = (action,args,exit=0)=>{
  const raw = call('release.mjs',[action,'--project',project,...Object.entries(args).flatMap(([k,v])=>['--'+k,v])],exit);
  return raw ? JSON.parse(raw) : null;
};
function application(name,base,source,full=false) {
  const path=file('application-'+name);
  call('nx/run.mjs',['--project',project,'--base',base,'--policy',rows.baseline,'--head',source,'--report',path,...(full?['--full']:[])]);
  const report=read(path);
  assert.equal(report.tree,git('rev-parse',source+'^{tree}'));
  assert.equal(report.head,source);
  return path;
}
const service = spawn(process.execPath,[join(test,'service.mjs'),join(out,'target.sqlite'),join(out,'trial-url')],{stdio:'inherit'});
try {
  while (!existsSync(join(out,'trial-url'))) {assert.equal(service.exitCode,null);await delay(50);}
  env.HARNESS_TRIAL_URL=readFileSync(join(out,'trial-url'),'utf8');
  git('init','--bare','--quiet',remote);
  git('remote','set-url','origin',remote);
  function stage(name,ref,source) {
    git('push','--quiet','origin',source+':refs/heads/'+ref);
    const {applicationBase}=control('baseline',{ref,source});
    const app=application(name,applicationBase,source,source===applicationBase);
    const archive=join(out,name+'.tar');
    call('package.mjs',[project,source,archive]);
    const candidate=control('register',{ref,composition:file(name),application:app,artifact:archive});
    control('deploy',{candidate:candidate.key,target:candidate.target});
    return candidate;
  }
  function authorize(id,candidate) {
    const intent=join(out,id+'.json');
    record(intent,{id,baseline:candidate.baseline,features:candidate.features,candidate:candidate.key});
    control('authorize',{intent});
    control('auto',{candidate:candidate.key,target:'prod'});
  }
  async function observe(target,features,candidate) {
    const base=env.HARNESS_TRIAL_URL+'/'+target;
    const live=await (await fetch(base+'/features')).json();
    assert.equal(live.digest,candidate.digest);
    assert.equal(live.source,candidate.source);
    assert.deepEqual(live.features.sort(),features.sort());
    assert.match(await (await fetch(base+'/desk')).text(),/Workshop repair desk/);
    return live;
  }
  control('adopt',{baseline:rows.baseline,policy:rows.baseline});
  const firstRef=rows.mode==='simple'?'dev':'release/initial';
  const first=stage('bootstrap',firstRef,rows.baseline);
  authorize('initial',first);
  await observe('prod',[],first);
  const a=rows.features.a.id, b=rows.features.b.id;
  const mixed=stage('ab','dev',rows.heads.ab);
  const dev=await observe('dev',[a,b],mixed);
  const intent=join(out,'select-b.json');
  record(intent,{id:'select-b',baseline:rows.baseline,features:[{id:b,revision:rows.features.b.implementation}]});
  control('authorize',{intent});
  control('deploy',{candidate:mixed.key,target:'prod',grant:'select-b'},2);
  if (rows.mode==='release') {
    const selected=stage('b','release/selected',rows.heads.b);
    const testLive=await observe('test',[b],selected);
    assert.equal(control('eligible',{candidate:selected.key}).eligible,true);
    control('auto',{candidate:selected.key,target:'prod'});
    const prod=await observe('prod',[b],selected);
    const handoff=join(out,'handoff');mkdirSync(handoff);
    copyFileSync(join(out,'b.tar'),join(handoff,'release.tar'));
    record(join(handoff,'authorization.json'),{source:selected.source,sha256:selected.digest.slice(7),environment:'test',productionAuthorized:true});
    record(file('deployment'),{dev,test:testLive,prod,ledger:control('status',{})});
  } else {
    authorize('all-approved',mixed);
    const prod=await observe('prod',[a,b],mixed);
    record(file('deployment'),{dev,prod,ledger:control('status',{})});
  }
  for(const [name,exit] of [['foreign',1],['unknown',2]]) {
    application(name,rows.baseline,rows.heads[name]);
    const arch=read(file(name));
    assert.equal(arch.source,rows.heads[name]);
    assert.equal(arch.verdict.exit,exit);
  }
  console.log('Verified actual application, architecture, built artifacts and observed releases on '+rows.mode);
} finally {service.kill('SIGTERM');}
