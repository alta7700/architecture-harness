import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [kit,bundle,out,work]=process.argv.slice(2);
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {Snapshot}=await import(join(kit,'node_modules/architecture-harness/dist/driver/git.js'));
const {selection}=await import(join(kit,'postgres/application.mjs'));
const {intent}=await import(join(kit,'discovery/intent.mjs'));
const cwd=join(work,'jobs');
execFileSync('git',['clone','-q','-b','dev',bundle,cwd]);
process.chdir(cwd);
const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.org',...args],{encoding:'utf8'}).trim();
const base=git('rev-parse','HEAD');
const before=new Snapshot(base);
const commit=()=>{git('add','.');return git('commit-tree',git('write-tree'),'-p',base,'-m','Synthetic control');};
const run=(...args)=>{
  const child=spawnSync(process.execPath,[join(kit,'postgres/ci.mjs'),...args],{encoding:'utf8',maxBuffer:64<<20});
  const report=JSON.parse(child.stdout);
  assert.equal(child.status,2,child.stderr+JSON.stringify(report.verdict));
  return report;
};
const read=name=>JSON.parse(readFileSync(join(out,name+'.json')));
const valid=read('join');
assert.deepEqual(valid.verdict,{exit:2,blocking:[],incomplete:['Missing independent review and maintainer adoption at base']});
assert.equal(valid.parts[0].binding.headCommit,base);
assert.equal(read('application').plan.mode,'full');
assert(read('application').results.every(r=>r.exit===0));
for (const [label,index,edit,reason] of [
  ['revision',0,r=>r.context.binding.headCommit='1'.repeat(40),'Conflicting revision'],
  ['policy',1,r=>r.context.binding.effectivePolicySha256='2'.repeat(64),'Conflicting revision'],
  ['application',1,r=>r.results.pop(),'Missing application task'],
  ['architecture',0,r=>r.postgres.adapterResults.pop(),'Missing required check'],
  ['coverage',0,r=>r.discovery.adapterResults[0].covered.pop(),'Missing required coverage'],
  ['raw',0,r=>{
    const b=r.postgres.evidence.backend;
    delete b.payload.checks.commands.raw.abort;
    b.rawSha256=digest(b.payload);
  },'Wrong job verdict']
]) {
  const files=['architecture','application'].map(name=>join(out,name+'.json'));
  const {sha256,...body}=JSON.parse(readFileSync(files[index]));
  assert.equal(digest(body),sha256);
  edit(body);
  files[index]=join(work,'altered-'+label+'.json');
  writeFileSync(files[index],JSON.stringify({...body,sha256:digest(body)}));
  const joined=run('join',base,base,...files);
  assert(joined.verdict.incomplete.some(x=>x.includes(reason)),JSON.stringify(joined.verdict));
  console.log('rehashed',label,2,joined.verdict.incomplete);
}
const test='tests/test_domain.py';
appendFileSync(test,'\n\n# Synthetic test-only change.\n');
const affected=commit();
const app=run('application',base,affected);
assert.deepEqual(app.plan,{changed:[test],mode:'affected',tests:[test]});
assert.deepEqual(app.verdict,valid.verdict);
assert.equal(app.results.length,7);
assert(app.results.every(r=>r.exit===0));
assert.deepEqual(app.postgres.required.map(r=>r.check),['migrations','effects']);
writeFileSync(join(work,'affected.json'),JSON.stringify(app));
console.log('affected',app.results.map(r=>r.command[0]),app.results.at(-1).stdout.trim().split('\n').at(-1));
appendFileSync('README.md','\nSynthetic unknown input.\n');
const fallback=commit();
assert.equal(selection(before,new Snapshot(fallback)).mode,'full');
const full=run('application',base,fallback);
assert.deepEqual(full.verdict,valid.verdict);
assert.equal(full.plan.mode,'full');
assert(full.results.at(-1).stdout.includes('27 passed'));
writeFileSync(join(work,'fallback.json'),JSON.stringify(full));
console.log('uncertain selection -> full');
const extra={operation:'GET /synthetic',owner:'lending',access:{},obligations:['example only']};
const path='.architecture/intent.json';
const proposed={...before.json(path),extra};
writeFileSync(path,JSON.stringify(proposed));
const candidate=new Snapshot(commit());
const gaps=[];
const trial=intent(before,candidate,null,true,[],gaps);
assert(trial.proposed.extra && !trial.inputs.extra && gaps.length);
const isolated=intent(candidate,candidate,{policy:{intentSha256:digest(proposed)}},true,[],[]);
assert.deepEqual(isolated.inputs.extra,extra);
console.log('project-only intent parsed with synthetic injected policy, untrusted proposal cannot grant access');
for(const job of ['architecture','application']) {
  const mutation=run(job,base,candidate.commit);
  assert.equal(mutation.context.binding.headCommit,candidate.commit);
  assert(mutation.verdict.blocking.some(x=>x.includes(path)));
  assert(mutation.verdict.incomplete.some(x=>x.includes('Project intent differs')));
  writeFileSync(join(work,'untrusted-'+job+'.json'),JSON.stringify(mutation));
  console.log('candidate change',job,'blocked');
}
