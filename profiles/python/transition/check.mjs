// Run from a clean project clone. Both installed checkers and the selection come from Harness.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { sha } from '../manifest.mjs';

const [work,old,kit,producer]=process.argv.slice(2);
const at=(...paths)=>join(work,...paths);
const read=file=>JSON.parse(readFileSync(file));
const save=(file,value)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n');
const {transition:t,pending}=await import(join(kit,'discovery/intent.mjs'));
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {bindings,reviewAccess}=await import(join(kit,'postgres/proposal.mjs'));
const {base,implementation:head}=t;
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args]);
const get=(rev,name)=>JSON.parse(git('show',rev+':.architecture/'+name+'.json'));
const adopted=get(base,'project'), prior=get(base,'bindings'), original=get(base,'intent');
const composed={...original,...t.intent};
assert.deepEqual(Object.keys(t.intent),['return']);
assert(!original.return);
assert.equal(adopted.bindingsSha256,digest(prior));
assert.equal(adopted.intentSha256,digest(original));
assert.equal(git('rev-parse','HEAD').toString().trim(),head);
const pins=[old,kit].map(k=>JSON.parse(execFileSync(process.execPath,[join(k,'postgres/ci.mjs'),'pin'])));
assert.deepEqual(pins[0],t.inherited);
assert.deepEqual(pins[0],get(base,'runner'));
assert.equal(pins[1].producer,producer);
for(const key of ['driver','worker','tools','node']) assert.deepEqual(pins[1][key],pins[0][key]);
const runs={},executions=new Set();
let facts;
for(const id of ['old','parent','one','two']) {
  const legacy=id==='old', feature=['one','two'].includes(id);
  const pin=pins[Number(!legacy)],rev=feature?head:base;
  const expected={exit:legacy?0:2,blocking:[],incomplete:legacy?[]:[pending]};
  const [a,b,j]=['architecture','application','join'].map(job=>{
    const body=read(at(id,job+'.json'));
    assert.deepEqual(body.verdict,expected);
    assert.equal(body.job,job);
    assert.equal(Number(readFileSync(at(id,job+'.exit'))),expected.exit);
    return body;
  });
  assert.deepEqual(read(at(id,'pin.json')),pin);
  const joined=spawnSync(process.execPath,[join(legacy?old:kit,'postgres/ci.mjs'),'join',base,rev,
    at(id,'architecture.json'),at(id,'application.json')]);
  assert.equal(joined.status,expected.exit);
  assert.deepEqual(JSON.parse(joined.stdout),j);
  for(const part of [a,b]) {
    assert.deepEqual(part.context.binding.runner,pin);
    assert.deepEqual(part.context.authority.inputs,feature?composed:original);
    assert.equal(part.context.authority.adopted,!feature);
    assert.equal(part.postgres.verdict.exit,0);
    for(const execution of [part.execution,part.postgres.evidence.backend.plan.execution]) {
      assert(execution&&!executions.has(execution));
      executions.add(execution);
    }
  }
  assert(b.results.length===7 && b.results.every(r=>r.exit===0));
  const pg=a.postgres.evidence.backend, d=a.discovery.evidence.backend;
  assert.deepEqual(a.discovery.verdict.incomplete,['Discovery only: full Python readiness is not qualified']);
  assert.deepEqual(a.discovery.verdict.blocking,[]);
  assert.equal(d.links.length,feature?24:16);
  const inventory=bindings(pg,d),checks=pg.payload.checks;
  const access=reviewAccess(checks,a.context.authority.inputs);
  if(feature) {
    if(facts) assert.deepEqual(inventory,facts);
    facts=inventory;
    const legacyOnly=arr=>arr.filter(r=>r.operation!==composed.return.operation);
    assert.deepEqual(legacyOnly(facts.sql),prior.sql);
    for(const key of ['packages','modules','participants']) assert.deepEqual(facts[key],prior[key]);
    for(const [name,v] of Object.entries(facts.variants)) {
      for(const key of ['routes','registrations','executed']) assert.deepEqual(legacyOnly(v[key]),prior.variants[name][key]);
      const contract=read(join(kit,'discovery/returns.json'));
      assert.equal(v.schemaSha256,digest(contract.schema));
      assert.deepEqual(v.sdk,contract.hashes);
      assert.deepEqual(d.contracts[name].client.installed,v.sdk);
    }
    assert.equal(access.permissions.length,17);
    assert.equal(access.sites,19);
  } else assert.deepEqual(inventory,prior);
  save(at(id+'-pg.json'),a.postgres);
  const commands=checks.commands;
  runs[id]={join:j.sha256,access,raw:pg.rawSha256,bindings:digest(inventory),
    calls:Object.values(commands.raw).reduce((sum,r)=>sum+r.calls.length,0),
    trials:Object.keys(commands.raw).length,reads:Object.keys(checks.reads.raw).length,
    commandLinks:commands.links.length,readLinks:checks.reads.links.length,
    links:d.links.length,tests:b.results.at(-1).stdout.trim().split('\n').at(-1),verdict:j.verdict};
}
const project={...adopted,service:head,bindingsSha256:digest(facts),intentSha256:digest(composed)};
const output=at('generated');
mkdirSync(output);
for(const [name,value] of Object.entries({project,bindings:facts,intent:composed})) save(join(output,name+'.json'),value);
writeFileSync(join(output,'runner.json'),readFileSync(at('one/pin.json')));
const inputs={base,head,tree:t.tree,checkpoint:t.checkpoint,approval:t.approval,producer,
  predecessor:digest(adopted),project:digest(project),intent:digest(composed),bindings:digest(facts),runner:digest(pins[1]),
  client:Object.fromEntries(['returns.json','return.ts','caller.ts','list.ts'].map(f=>[f,sha(readFileSync(join(kit,'discovery',f)))])),
  schema:facts.variants.normal.schemaSha256,sdk:digest(facts.variants.normal.sdk),
  changedFiles:Object.keys(facts.files).filter(k=>prior.files[k]?.blob!==facts.files[k].blob)};
save(at('summary.json'),{inputs,runs});
console.log(JSON.stringify(inputs));
