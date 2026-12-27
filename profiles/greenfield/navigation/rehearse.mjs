import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { verifyPair } from '../astro/join.mjs';
import { schemaReceipt } from '../start/schema.mjs';
import { artifactDigest } from '../delivery/nx/artifact.mjs';
import { prepareNavigation } from './qualification-project.mjs';
import { checkBytes, privateMarkers, scanOutput } from './privacy.mjs';

const {values} = parseArgs({options:{
  out:{type:'string'},checker:{type:'string'},layout:{type:'string'},stage:{type:'string'},cases:{type:'string'},
}});
assert.ok(values.out && values.checker && ['react','mixed'].includes(values.layout),
  'Supply --out DIR --checker DIR --layout react|mixed');
const stage = values.stage ?? 'all';
assert.ok(['all','prepare','verify','join'].includes(stage));
const out=resolve(values.out), checker=resolve(values.checker), layout=values.layout;
const here=dirname(fileURLToPath(import.meta.url)), project=join(out,'consumer');
const publicDir=join(out,'public'), evidence=join(publicDir,'evidence');
const historyFile=join(evidence,'history.json');
const read = file => JSON.parse(readFileSync(file));
const write = (file,data) => { mkdirSync(dirname(file),{recursive:true}); writeFileSync(file,JSON.stringify(data,null,2)+'\n'); };
const canaries=privateMarkers(layout);
const clean=bytes=>checkBytes(bytes,canaries);
function exec(file,args,options={}) {
  const result=spawnSync(file,args,{cwd:project,encoding:'utf8',maxBuffer:96<<20,env:process.env,...options});
  clean(result.stdout??'');clean(result.stderr??'');
  if (result.error) throw result.error;
  return result;
}
function checked(file,args,options) {
  const r=exec(file,args,options);
  assert.equal(r.status,0,(r.stderr||r.stdout).slice(-2000));
  return r.stdout;
}
function browserDriver() {
  const browser=join(out,'browser'), fixture=join(here,'fixture');
  if(!existsSync(join(browser,'node_modules/playwright/package.json'))) {
    for(const f of ['package-lock.json','package.json','apps/admin/package.json']) {
      mkdirSync(dirname(join(browser,f)),{recursive:true});cpSync(join(fixture,f),join(browser,f));
    }
    checked('npm',['ci','--ignore-scripts','--no-fund','--no-audit','--prefer-offline'],{cwd:browser});
  }
  return join(browser,'node_modules/playwright');
}

function browserCache(driver) {
  // Nx gives each application a fresh HOME. Use Playwright's installed browser in that environment too.
  const { chromium } = createRequire(import.meta.url)(driver);
  let directory = dirname(chromium.executablePath());
  while (dirname(directory) !== directory) {
    if (/[/\\]chromium-\d+$/.test(directory)) return dirname(directory);
    directory = dirname(directory);
  }
  throw Error('Cannot locate the installed Playwright Chromium cache');
}

process.env.HARNESS_CHECKER=checker;
process.env.HARNESS_GREENFIELD_TOOLS=join(checker,'node_modules/architecture-harness-greenfield-tools');
mkdirSync(evidence,{recursive:true});
if (!existsSync(historyFile)) {
  assert.notEqual(stage,'join','Download the original history before join');
  write(historyFile,prepareNavigation(project,layout,checker));
  checked('git',['bundle','create',join(evidence,'consumer.bundle'),'--branches']);
}
const history=read(historyFile);
assert.equal(history.layout,layout);
assert.equal(history.producer,read(join(checker,'runner.json')).producer.revision);
if (!existsSync(join(project,'.git'))) checked('git',['clone','--quiet',join(evidence,'consumer.bundle'),project],{cwd:out});
const available=layout==='react'?['legacy','passing','violation','failing']:['passing','violation','failing'];
const cases=values.cases?values.cases.split(','):available;
assert.ok(cases.length && new Set(cases).size===cases.length && cases.every(k=>available.includes(k)));
const pair=id=>({base:id==='legacy'?history.legacy:history.base,head:history[id]});
const expected=id=>id==='violation'?1:id==='failing'?2:0;

function verify(id,db) {
  const {base,head}=pair(id), dir=join(evidence,id);
  mkdirSync(dir,{recursive:true});
  const browser = browserDriver();
  const env={...process.env,DATABASE_URL:db,HARNESS_POSTGRES_URL:db,
    WORKSHOP_BROWSER_MODULE:browser,PLAYWRIGHT_BROWSERS_PATH:browserCache(browser),
    HARNESS_NAV_USER:canaries[0],HARNESS_NAV_PASSWORD:canaries[1]};
  const previous=process.env.HARNESS_POSTGRES_URL;
  process.env.HARNESS_POSTGRES_URL=db;
  try { schemaReceipt('prepare',project,base,head,checker); }
  finally { process.env.HARNESS_POSTGRES_URL=previous; }
  const flags=['--project',project,'--base',base,'--head',head];
  const driver=exec(process.execPath,[join(here,'../start/run.mjs'),id==='legacy'?'baseline':'check',
    ...flags,'--checker',checker,...(id==='legacy'?[]:['--change',history.change])],{env});
  const architecture=JSON.parse(driver.stdout);
  write(join(dir,'architecture.json'),architecture);
  writeFileSync(join(dir,'architecture.log'),driver.stderr);
  assert.equal(driver.status,0,JSON.stringify(architecture.verdict));
  assert.equal(architecture.verdict.exit,0);
  assert.equal(!!architecture.evidence.navigation,id!=='legacy');
  if(id!=='legacy') {
    assert.deepEqual(architecture.evidence.navigation.violations,[]);
    assert.deepEqual(architecture.evidence.navigation.gaps,[]);
  }
  const appFile=join(out,id+'-application.json');
  const appRun=exec(process.execPath,[join(here,'../delivery/nx/run.mjs'),...flags,'--full','--report',appFile],{env});
  writeFileSync(join(dir,'application.log'),appRun.stdout+appRun.stderr);
  clean(readFileSync(appFile));const app=read(appFile);
  write(join(dir,'application.json'),app);
  assert.equal(appRun.status,expected(id),JSON.stringify({verdict:app.verdict,tasks:app.tasks.map(t=>[t.id,t.status])}));
  assert.equal(app.verdict.exit,expected(id));
  assert.equal(app.mode,'full');
  assert.equal(!!app.navigation,id!=='legacy');
  for(const [role,needed] of [['admin',id!=='legacy'],['site',layout==='mixed']]) {
    const built=appFile+'.'+role;
    assert.equal(existsSync(built),needed,role+' transfer');
    if(needed) {
      const transfer=join(publicDir,role,id);assert.ok(!existsSync(transfer));
      cpSync(built,transfer,{recursive:true});
      const proof=role==='admin'?app.navigation:app.storefront;
      assert.equal(artifactDigest(transfer),proof.artifactSha256);
    }
  }
  if(id!=='legacy') {
    assert.equal(app.uncached,true);
    const target = app.tasks.find(t=>t.id==='library-checks:admin-navigation');
    assert.ok(Number.isInteger(target?.buildExit));
    assert.equal(target.buildExit===0,id!=='failing','Expected the seeded Nx build result');
    const rows=app.navigation.probes;
    assert.ok(rows.some(r=>r.status==='pass'));
    if(id==='passing') assert.ok(rows.every(r=>r.status==='pass'));
    else {
      assert.ok(rows.some(r=>r.id==='missing-asset' && r.status==='violation' && r.reason==='asset-response'));
      assert.equal(rows.some(r=>r.status==='gap'),id==='failing');
    }
  }
  console.log(layout,id,'driver',driver.status,'application',appRun.status);
}

function joinCase(id) {
  const dir=join(evidence,id), {base,head}=pair(id);
  const a=read(join(dir,'application.json')), h=read(join(dir,'architecture.json'));
  const site=layout==='mixed'?join(publicDir,'site',id):undefined;
  const admin=id==='legacy'?undefined:join(publicDir,'admin',id);
  const check=(app=a,report=h,artifact=admin,siteArtifact=site)=>verifyPair(project,base,head,app,report,siteArtifact,id==='legacy',artifact);
  const reject=(call,code,validate=()=>{})=>{
    let err;try{call();}catch(e){err=e;}
    assert.ok(err,'Expected independent join to reject this control');
    assert.equal(err.exitCode??2,code,err.message);
    validate(err);
  };
  if(id==='violation'||id==='failing'){
    reject(()=>check(),expected(id),e=>{
      assert.ok(e.navigation.probes.some(p=>p.status==='violation'));
      assert.equal(e.navigation.probes.some(p=>p.status==='gap'),id==='failing');
      write(join(dir,'join.json'),{exit:e.exitCode,navigation:e.navigation});
    });
    if(layout==='mixed' && id==='violation') {
      const controls=[];
      for (const [label,siteArtifact] of [['missing-site',''],['admin-as-site',admin]]) {
        reject(()=>check(a,h,admin,siteArtifact),2,e=>{
          assert.equal(e.exitCode,2);
          assert.equal(e.storefront?.status,'gap');
          assert.ok(e.navigation.probes.some(p=>p.id==='missing-asset' && p.status==='violation'));
        });
        controls.push(label);
      }
      write(join(dir,'join-controls.json'),{controls});
    }
  }else{
    const good=check();assert.equal(good.exit,0);write(join(dir,'join.json'),good);
    if(id==='passing') {
      const controls=[];
      for(const [label,edit] of Object.entries({
        'missing-target':x=>{x.tasks=x.tasks.filter(t=>!t.id.endsWith(':admin-navigation'));},
        'missing-probe':x=>{x.navigation.probes.pop();},
        'duplicate-probe':x=>{x.navigation.probes.push(x.navigation.probes[0]);},
        'foreign-workspace':x=>{x.navigation.scope.workspace='apps/unrelated';},
        'stale-revision':x=>{x.navigation.scope.head=base;},
      })) {
        const copy=structuredClone(a);edit(copy);reject(()=>check(copy),2);controls.push(label);
      }
      reject(()=>check(a,h,join(out,'absent-artifact')),2);controls.push('missing-admin');
      const other=site??join(out,'unrelated-build');
      if(!site) { mkdirSync(other,{recursive:true});writeFileSync(join(other,'index.html'),'Another build'); }
      reject(()=>check(a,h,other),2);controls.push(site?'site-as-admin':'foreign-admin');
      write(join(dir,'join-controls.json'),{controls});
    }
  }
  console.log(layout,id,'join',expected(id));
}

if(stage==='all'||stage==='verify') {
  const connection=new URL(process.env.HARNESS_POSTGRES_URL);
  assert.match(connection.pathname,/^\/[a-zA-Z0-9_]+_test$/);
  const admin=new URL(connection);admin.pathname='/postgres';
  const sql=s=>checked('psql',[admin.href,'-Xqw','-v','ON_ERROR_STOP=1','-c',s]);
  for(const id of cases) {
    const name='navigation_'+randomBytes(8).toString('hex')+'_test';
    sql('CREATE DATABASE '+name+' TEMPLATE template0');
    try{const db=new URL(connection);db.pathname='/'+name;verify(id,db.href);}
    finally{sql('DROP DATABASE '+name+' WITH (FORCE)');}
  }
}
if(stage==='all'||stage==='join')for(const id of cases)joinCase(id);
scanOutput(publicDir,canaries);
