// Exercise custody and rejection paths without issuing a decision or a verdict.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync,spawnSync } from 'node:child_process';
import { join } from 'node:path';
const [work,kit,root]=process.argv.slice(2);
const {custody,records}=await import(join(kit,'discovery/authority.mjs'));
const {transition}=await import(join(kit,'discovery/intent.mjs'));
const {Snapshot}=await import(join(kit,'node_modules/architecture-harness/dist/driver/git.js'));
const {basis,pin}=await import(join(kit,'postgres/basis.mjs'));
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const p=JSON.parse(readFileSync(join(work,'proposal.json')));
const project=process.cwd(),base=new Snapshot(p.base),head=new Snapshot(p.head);
const policy=base.json('.architecture/project.json');
const inputs={...base.json('.architecture/intent.json'),...transition.intent};
const check=value=>custody(project,value,transition,policy,inputs);
check(p);
assert.equal(digest(pin()),p.runner);
const denied=[];
for(const field of ['settings','pin','bindings','project','runner','intent','schema','sdk','head','checkpoint']) {
  assert.throws(()=>check({...p,[field]:p.base}));
  denied.push(field);
}
// Disposable Git objects exercise the path filter and candidate-grant rejection.
// They have no refs and are excluded from every bundle.
const env={...process.env,GIT_INDEX_FILE:join(work,'controls.index')};
function git(args,input) {
  return execFileSync('git',['--no-replace-objects',...args],{input,env}).toString().trim();
}
function fixture(file,text) {
  git(['read-tree',p.head]);
  const blob=git(['hash-object','-w','--stdin'],text);
  git(['update-index','--add','--cacheinfo','100644,'+blob+','+file]);
  return git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit-tree',
    git(['write-tree']),'-p',p.head,'-m','Unreferenced synthetic control']);
}
const marker=fixture('architecture/reviews/return-fixture.md','Synthetic path marker only. No review or decision.\n');
const scope=records(project,p.head,marker);
assert.deepEqual(scope.paths,['architecture/reviews/return-fixture.md']);
const edit=fixture('src/changed.py','# Synthetic change\n');
assert.throws(()=>records(project,p.head,edit));
assert.throws(()=>records(project,p.head,p.pin));
const modified=structuredClone(inputs);
modified.return.access['lending.permissions']=['READ'];
const forged=fixture('.architecture/intent.json',JSON.stringify(modified));
const rejected=basis('architecture',base,new Snapshot(forged));
assert.deepEqual(rejected.authority.inputs,base.json('.architecture/intent.json'));
assert(rejected.blocking.some(s=>s.includes('Unapproved intent change')));
const pending=basis('architecture',base,head);
assert(!pending.authority.grant && pending.incomplete.length===1);
const mismatch={...process.env,AH_RETURN_HARNESS:root,AH_RETURN_LIBRARY:project,AH_RETURN_DECISION:transition.decision};
const ci=join(kit,'postgres/ci.mjs');
const run=spawnSync(process.execPath,[ci,'join',p.base,p.head,join(work,'one/architecture.json'),
  join(work,'one/application.json')],{env:mismatch});
assert.equal(run.status,2);
const absent=spawnSync(process.execPath,[join(kit,'postgres/records.mjs'),marker,join(work,'one'),join(work,'two')],
  {env:{...process.env,AH_RETURN_LIBRARY:project}});
assert.equal(absent.status,2);
console.log(JSON.stringify({denied,forged:rejected.blocking,recordPaths:scope.paths,
  codeOrPolicyEdit:'rejected',transitionWithoutDecision:run.status,comparisonWithoutDecision:absent.status,
  pending:pending.incomplete},null,2));
