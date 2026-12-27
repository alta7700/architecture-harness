// Run in a clean project clone after the producer's independent status check.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, work] = process.argv.slice(2);
const kit = join(out, 'checker');
const {AH_BASE:base, AH_HEAD:head, AH_RETURN_LIBRARY:records, PRODUCER:producer} = process.env;
const {digest, finish} = await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {sha} = await import(join(kit,'python/integrity.mjs'));
const {bindings, reviewAccess} = await import(join(kit,'postgres/proposal.mjs'));
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
const read = name => JSON.parse(readFileSync(join(out,name+'.json')));
const expected = JSON.parse(readFileSync(join(work,'proposal.json')));
const protectedInput = key => JSON.parse(git('-C',records,'show',expected.pin+':.architecture/'+key+'.json'));
assert.equal(expected.pin,'5aa04e14e1b82341efc7664125b934f7881d8621');
assert.equal(expected.producer, producer);
const pin = read('pin');
assert.deepEqual(pin, protectedInput('runner'));
const hashes = {}, executions = [], clusters = [], raw = {};
const pass = {exit:0, blocking:[], incomplete:[]};
function capture(name, exit) {
  const bytes = readFileSync(join(out,name+'.json'));
  hashes[name] = sha(bytes);
  const report = JSON.parse(bytes);
  assert.equal(report.verdict.exit,exit);
  assert.equal(readFileSync(join(out,name+'.exit'),'utf8'),exit+'\n');
  return report;
}
const [a,b,j] = ['architecture','application','join'].map(name => {
  const report = capture(name,0);
  const {sha256,...body} = report;
  assert.equal(report.job,name);
  assert.equal(digest(body),sha256);
  assert.deepEqual(report.verdict,pass);
  return report;
});
assert.deepEqual(j.parts,[a,b].map(({job,execution,sha256,context,verdict}) =>
  ({job,execution,sha256,binding:context.binding,verdict})));
const {binding,authority} = a.context;
assert.deepEqual(binding,b.context.binding);
assert.deepEqual(authority,b.context.authority);
assert.deepEqual(authority.inputs,protectedInput('intent'));
assert.deepEqual([binding.baseCommit,binding.headCommit,binding.baseTree,binding.headTree,
  binding.profile,binding.adopted,binding.runner,authority.grant.bindings],
  [base,head,git('rev-parse',base+'^{tree}'),expected.tree,'greenfield-python@1',true,pin,expected.bindings]);
const discovery = a.discovery.evidence.backend;
executions.push(a.execution,b.execution,discovery.plan.execution);
raw.discovery = discovery.head.rawSha256;
assert.equal(a.discovery.verdict.exit,2);
assert.deepEqual(a.discovery.verdict.incomplete,['Discovery only: full Python readiness is not qualified']);
assert.deepEqual(a.discovery.verdict.blocking,[]);
assert.equal(discovery.links.length,24);
for (const name of ['normal','preview']) {
  assert.equal(discovery.head.observations[name].precision.length,16);
  assert.deepEqual(discovery.contracts[name].client.installed,protectedInput('bindings').variants[name].sdk);
}
function coverage(report,names) {
  assert.deepEqual(report.required.map(r=>r.check),names);
  assert.deepEqual(report.verdict.warnings,[]);
  return report.required.map(({check,expected},i)=>{
    const row=report.adapterResults[i];
    assert.equal(row.check,check);
    assert.deepEqual([...row.covered].sort(),[...expected].sort());
    assert.deepEqual(row.unresolved,[]);
    return [check,expected.length,digest([...expected].sort())];
  });
}
const covered = {
  discovery:coverage(a.discovery,['python-discovery','module-budgets','public-contracts']),
  architecture:coverage(a.postgres,['migrations','effects','commands','reads']),
  application:coverage(b.postgres,['migrations','effects'])
};
function postgres(name, report) {
  const {plan,payload,rawSha256}=report.evidence.backend;
  assert.equal(plan.tools.producer,producer);
  assert.equal(digest(payload),rawSha256);
  assert.deepEqual(plan,payload.binding);
  assert.deepEqual(plan.input,report.input);
  const {migrations,effects}=payload.checks;
  assert.equal(effects.database.version,'180003');
  assert.deepEqual(migrations.raw.fresh.database,effects.database);
  assert.equal(migrations.schema,effects.schema);
  executions.push(plan.execution);
  clusters.push(effects.database.cluster);
  raw[name]=rawSha256;
  return payload.checks;
}
const checks = postgres('architecture',a.postgres);
const app = postgres('application',b.postgres);
assert.deepEqual(checks.effects.links,app.effects.links);
const inventory = bindings(a.postgres.evidence.backend,discovery);
assert.deepEqual(inventory,protectedInput('bindings'));
const access = reviewAccess(checks,authority.inputs);
const trials = Object.keys(checks.commands.raw).sort();
const reads = Object.keys(checks.reads.raw).sort();
assert.deepEqual([access.sites, access.permissions.length,trials.length,checks.commands.links.length,
  reads.length, checks.reads.links.length],[19,17,38,632,13,33]);
assert.equal(b.plan.mode,'full');
assert.deepEqual(b.plan.tests,['tests']);
assert.deepEqual(b.results.map(r=>r.name),['locked-install','lint','format','types','domain','runtime','tests']);
assert(b.results.every(r=>r.exit===0 && !r.signal));
assert.match(b.results[3].stdout,/no issues found in 48 source files/);
assert.match(b.results[4].stderr,/Ran 3 tests[\s\S]*OK/);
assert.match(b.results[5].stdout,/^1 passed in [\d.]+s$/m);
assert.match(b.results[6].stdout,/^49 passed in [\d.]+s$/m);
const ownership = {};
for (const [name,exit,foreign,unknown] of [
  ['own',0,false,false],['foreign',1,true,false],['unknown',2,false,true],['mixed',2,true,true]
]) {
  const r = capture(name,exit);
  const {change,input,required,adapterResults,evidence,policyFindings,verdict} = r;
  const proof = postgres(name,r).effects;
  assert.deepEqual(finish(change,input,required,adapterResults,evidence,policyFindings,[]).verdict,verdict);
  assert.deepEqual(required.map(r=>r.check),['migrations','effects']);
  assert.equal(evidence.backend.plan.probe,'effects-only');
  assert.equal(evidence.backend.plan.scope,'transition');
  assert.equal(proof.violations.length,Number(foreign));
  assert.equal(verdict.blocking.length,Number(foreign));
  assert.equal(proof.gaps.length,Number(unknown));
  if (foreign) assert.match(proof.violations[0],/foreign UPDATE catalog.titles/);
  if (unknown) assert.match(proof.gaps[0],/unknown owner public.schema_migrations/);
  ownership[name]={input,exit,violations:proof.violations,gaps:proof.gaps};
}
const pg = JSON.stringify(a.postgres,null,2)+'\n';
writeFileSync(join(work,'pg.json'),pg);
const py = join(kit,'python/.venv/bin/python');
const facts = JSON.parse(execFileSync(py,['-IB',join(kit,'postgres/recheck.py'),'facts'],{input:pg,maxBuffer:8<<20}));
assert.equal(facts.exit,0);
const negatives = {};
function reject(label, script, args, reason) {
  const child=spawnSync(process.execPath,[join(kit,script),...args],{encoding:'utf8',maxBuffer:8<<20});
  const {verdict}=JSON.parse(child.stdout);
  assert.equal(child.status,2);
  assert.equal(verdict.exit,2);
  assert(verdict.incomplete.some(r=>r.includes(reason)),JSON.stringify(verdict));
  negatives[label]=verdict;
}
reject('unknown profile','discovery/cli.mjs',['check','--profile','unknown@1','--format','json',
  '--base',base,'--head',head],'explicit Python profile');
for (const [label,index,edit,reason] of [
  ['coverage',0,r=>r.discovery.adapterResults[0].covered.pop(),'Missing required coverage'],
  ['task',1,r=>r.results.pop(),'Missing application task'],
  ['policy',1,r=>r.context.binding.effectivePolicySha256='0'.repeat(64),'Conflicting revision'],
  ['revision',0,r=>r.context.binding.headCommit=base,'Conflicting revision']
]) {
  const {sha256,...body}=structuredClone([a,b][index]);
  edit(body);
  const files=['architecture','application'].map(name=>join(out,name+'.json'));
  files[index]=join(work,'altered.json');
  writeFileSync(files[index],JSON.stringify({...body,sha256:digest(body)}));
  reject(label,'postgres/ci.mjs',['join',base,head,...files],reason);
}
const stable = {binding,grant:authority.grant,covered,access,trials,reads,ownership,negatives,
  jobs:[a,b,j].map(r=>[r.job,r.verdict.exit]),plan:b.plan,tasks:b.results.map(({name,command,exit})=>({name,command,exit})),
  tests:49,discovery:a.discovery.verdict,join:j.verdict,attempts:digest(facts.attempts)};
console.log(JSON.stringify({stable,hashes,executions,clusters,raw,postgres:sha(Buffer.from(pg))},null,2));
