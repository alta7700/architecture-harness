// One real baseline, observed in independent jobs. Only the trusted historical
// kit creates the fixture. Both consumers are untouched clones of a single ref.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [work,side,revision] = process.argv.slice(2);
assert.match(work,/^\/private\/tmp\/n7\.[a-zA-Z0-9]{8}$/);
assert(['historical','candidate'].includes(side));
const matrix = join(work,'m'), kit = join(matrix,side), p = join(kit,'profiles/greenfield');
const original = join(matrix,side+'-checker'), checker = join(work,side+'-install');
const bundle = join(work,'library.bundle'), project = join(work,side+'-project');
const packet = name => join(work,'packet',side+'-'+name);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => JSON.parse(readFileSync(path));
const git = (cwd,...args) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const head = 'f25262d87ecac2692248240f6a9e37972f74260a';
const tree = '8c4f718d502ea1c3a63c13e219ae3725512dc504';
const historical = '9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4';
const producer = '3d5f59fa27e9fe187edb179f1b20211323046a28';
const release = read(join(p,'transitions/shared-review-release.json'));
assert.equal(release.producer,producer);
assert.equal(git(kit,'rev-parse','HEAD'),revision);
if (side==='historical') {
  assert.equal(revision,historical);
  const {prepareNavigation} = await import(join(p,'navigation/qualification-project.mjs'));
  const seed = join(work,'fixture');
  const {legacy} = prepareNavigation(seed,'react',original);
  assert.equal(legacy,head);
  git(seed,'bundle','create',bundle,'refs/heads/navigation-legacy');
}
git(work,'clone','-q','-b','navigation-legacy',bundle,project);
const clean = () => {
  assert.equal(git(project,'rev-parse','HEAD'),head);
  assert.equal(git(project,'rev-parse','HEAD^{tree}'),tree);
  assert.equal(git(project,'status','--porcelain','--ignored'),'');
};
clean();
git(project,'fsck','--full','--strict');
git(project,'diff','--exit-code','dee9f806b678cadf68465ccc08edc81aa3ab995a',head,'--',
  'apps','scripts','db','test','contracts');
const other = git(project,'rev-parse',head+'^');
const exits = {};
function run(name, script, args, env=process.env, expected=0) {
  const disk = statfsSync(work);
  console.log(name,'free bytes',disk.bavail*disk.bsize);
  const child = spawnSync(process.execPath,[join(p,script),...args],
    {cwd:project,env,encoding:'utf8',maxBuffer:96<<20});
  if (child.error) throw child.error;
  exits[name] = child.status;
  writeFileSync(join(work,side+'-'+name+'.log'),child.stdout+'\n'+child.stderr);
  assert.equal(child.status,expected,name+' '+child.stderr.slice(-1000));
  return child;
}
run('install','start/setup.mjs',['install-project',checker,project,head]);
const archives = {};
for (const [name,expected] of Object.entries(release.archives)) {
  archives[name]=hash(readFileSync(join(checker,name)));
  assert.equal(archives[name],expected);
}
for (const name of [...Object.keys(archives),'runner.json','toolchain.json'])
  assert(readFileSync(join(checker,name)).equals(readFileSync(join(original,name))),name);
assert(!existsSync(join(checker,'python')) && !existsSync(join(original,'python')));
const runner = read(join(checker,'runner.json'));
const tools = join(checker,'node_modules/architecture-harness-greenfield-tools');
const driver = join(checker,'node_modules/architecture-harness');
const {installedRunner} = await import(join(driver,'dist/driver/installation.js'));
const {greenfieldToolchain} = await import(join(driver,'dist/driver/greenfield.js'));
const toolchain = greenfieldToolchain(tools);
assert.equal(installedRunner(),runner.installedSha256);
assert.equal(runner.installedSha256,'44cfc88304a0c57f88802653b7d14048ac2d24c9c645cfce2f6906e1d54c15ff');
assert.equal(toolchain.contentSha256,'f19f434605a90bf4b222f4f5fc2a3892a41f972fe6b1d127d1ef2919e5944568');
assert.equal(runner.producer.revision,producer);
assert.deepEqual(runner,read(join(project,'.architecture/runner.json')));
assert.deepEqual(toolchain,read(join(project,'.architecture/project.json')).greenfield.toolchain);
assert(readFileSync(join(driver,'npm-shrinkwrap.json')).equals(readFileSync(join(project,'.architecture/runner-shrinkwrap.json'))));
// The archived pair and fingerprints remain. Release only this run's first
// dependency installation before Nx needs a second disposable workspace.
rmSync(join(original,'node_modules'),{recursive:true});
const env = {...process.env,HARNESS_CHECKER:checker,HARNESS_GREENFIELD_TOOLS:tools};
const url = new URL(env.HARNESS_POSTGRES_URL);
assert.equal(url.pathname,'/architecture_test');
const flags = ['--project',project,'--base',head,'--head',head];
const prep = ['prepare',project,head,head,checker];
run('architecture-schema','start/schema.mjs',prep,env);
const aFile = join(work,side+'-architecture.json'), bFile = join(work,side+'-application.json');
const aRun = run('architecture','start/run.mjs',['baseline',...flags,'--checker',checker],env);
writeFileSync(aFile,aRun.stdout);
const a = read(aFile);
assert.equal(a.verdict.exit,0);
assert.deepEqual(a.evidence.installation,runner);
assert.deepEqual(a.evidence.revisions,{baseCommit:head,headCommit:head,baseTree:tree,headTree:tree});
assert.equal(a.evidence.lifecycle.stage,'baseline');
assert.deepEqual([...new Set(a.required.map(r=>r.rule))].sort(),
  ['APR-01','BUD-01','DEP-01','EVD-01','OWN-01','UOW-01']);
assert.equal(a.required.length,a.adapterResults.length);
const coverage = a.required.map(({check,scope,rule,expected})=>{
  const r=a.adapterResults.find(row=>row.check===check && row.scope===scope);
  assert(expected.length && r && r.rawExit===0 && !r.unresolved.length);
  assert.deepEqual([...r.covered].sort(),[...expected].sort());
  return {check,scope,rule,count:expected.length,sha256:hash(JSON.stringify([...expected].sort()))};
});
clean();
url.pathname='/application_test';
const appEnv={...env,HARNESS_POSTGRES_URL:url.href,DATABASE_URL:url.href};
run('application-schema','start/schema.mjs',prep,appEnv);
run('application','delivery/nx/run.mjs',[...flags,'--full','--report',bFile],appEnv);
const b = read(bFile);
assert.deepEqual([b.base,b.head,b.tree,b.policy,b.mode,b.uncached,b.verdict.exit],
  [head,head,tree,head,'full',true,0]);
assert.deepEqual(b.tasks.map(t=>[t.id,t.status,t.exit]),[['library-checks:contract','passed',0]]);
assert.equal(b.schema.effectivePolicySha256,a.input.effectivePolicySha256);
clean();
// Use the same external kit join as the consumer workflow, with its installed
// schema verifier. Require the actual diagnostic for each independent control.
const joinEnv={...env};
delete joinEnv.HARNESS_POSTGRES_URL;
const pair=(name,file,expected)=>run(name,'astro/join.mjs',
  [project,head,head,file,aFile,'','--upgrade-baseline'],joinEnv,expected);
const joinFile=join(work,side+'-join.json');
writeFileSync(joinFile,pair('join',bFile,0).stdout);
const joined=read(joinFile);
assert.equal(joined.exit,0);
assert.deepEqual([joined.base,joined.head,joined.tree,joined.effectivePolicySha256],
  [head,head,tree,a.input.effectivePolicySha256]);
const controls={};
for (const [label,edit,reason] of [
  ['wrong-head',v=>v.head=other,'Application and Harness revision or policy mismatch'],
  ['wrong-policy',v=>v.policy=other,'Application and Harness revision or policy mismatch'],
  ['wrong-digest',v=>v.schema.effectivePolicySha256='0'.repeat(64),'Schema decision, policy, submitted change or migration inputs differ from Git']
]) {
  const copy=structuredClone(b);
  edit(copy);
  const file=join(work,side+'-'+label+'.json');
  writeFileSync(file,JSON.stringify(copy));
  const failed=pair(label,file,2);
  assert.equal(failed.stderr.trim(),reason);
  controls[label]={exit:failed.status,reason,head:copy.head,policy:copy.policy,digest:copy.schema.effectivePolicySha256};
}
clean();
const files={};
for (const [key,path] of [['architecture',aFile],['application',bFile],['joined',joinFile]]) {
  const bytes=readFileSync(path);
  assert(!bytes.includes(url.password) && !bytes.includes('postgresql://') && !bytes.includes(process.env.HOME+'/'));
  files[key]=hash(bytes);
  writeFileSync(packet(key+'.json.gz'),gzipSync(bytes));
}
const stable={head,tree,runner,toolchain,archives,input:a.input,coverage,verdict:a.verdict,
  tasks:b.tasks.map(({id,status,exit})=>({id,status,exit})),nx:b.nx,exits,joined,controls};
writeFileSync(packet('join.json'),JSON.stringify({revision,files,stable},null,2)+'\n');
rmSync(join(checker,'node_modules'),{recursive:true});
