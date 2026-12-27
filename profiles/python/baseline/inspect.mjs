// Recompute the proposal, the status inputs and the two SQL captures without editing the project.
import assert from 'node:assert/strict';
import { readFileSync,realpathSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const [project,local,event,service,settings,pin,mode='proposal']=process.argv.slice(2);
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{cwd:project,encoding:'utf8'}).trim();
assert.equal(git('rev-parse',pin+'^'),settings);
assert.equal(git('rev-parse',settings+'^'),service);
assert.equal(git('diff','--name-only',settings,pin),'.architecture/runner.json');
const reviewed=(at,file)=>JSON.parse(git('show',at+':.architecture/'+file+'.json'));
for (const dir of new Set([local,event])) {
  const file=name=>join(dir,name+'.json');
  const read=name=>JSON.parse(readFileSync(file(name)));
  const joined=read('join');
  const {digest}=await import(join(dir,'checker/node_modules/architecture-harness/dist/core/public.js'));
  for(const [index,name] of ['architecture','application'].entries()) {
    const {sha256,...job}=read(name);
    assert.equal(digest(job),sha256);
    assert.equal(joined.parts[index].sha256,sha256);
    assert.deepEqual(job.context.binding,joined.parts[index].binding);
    assert.deepEqual(job.verdict,{exit:2,blocking:[],incomplete:['Missing independent review and maintainer adoption at base']});
    const {binding}=job.context;
    assert.equal(binding.headCommit,mode==='proposal'?service:pin);
    assert.equal(binding.baseCommit,binding.headCommit);
    assert.equal(binding.headTree,git('rev-parse',binding.headCommit+'^{tree}'));
    assert.deepEqual(binding.runner,reviewed(pin,'runner'));
    assert.deepEqual(binding.runner,read('pin'));
    assert.equal(job.postgres.verdict.exit,0);
  }
  assert.equal(joined.verdict.exit,2);
  assert.deepEqual(read('application').plan,{changed:[],mode:'full',tests:['tests']});
  assert(read('application').results.at(-1).stdout.includes('27 passed'));
  const arch=read('architecture');
  if (mode==='proposal') {
    const candidate=JSON.parse(execFileSync(process.execPath,[realpathSync(join(dir,'checker/postgres/proposal.mjs')),file('architecture')],{cwd:project}));
    for (const key of ['intent','project','bindings']) assert.deepEqual(candidate[key],reviewed(settings,key));
  }
  writeFileSync(file('pg'),JSON.stringify(arch.postgres)+'\n');
  console.log(arch.context.binding.headCommit,arch.postgres.evidence.backend.rawSha256,joined.verdict);
}
