// Bind each successful installed comparison to its own original files and the reviewed diff.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [work,head,verdict]=process.argv.slice(2);
const {AH_RETURN_RECORD:record,AH_RETURN_HARNESS:harness,AH_RETURN_DECISION:decision}=process.env;
const kit=join(work,'local/checker');
const {sha}=await import(join(kit,'python/integrity.mjs'));
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {bindings,reviewAccess}=await import(join(kit,'postgres/proposal.mjs'));
const {precision}=await import(join(kit,'discovery/precision.mjs'));
const selected=JSON.parse(execFileSync('git',['--no-replace-objects','-C',harness,'show',
  record+':profiles/python/evidence/return/record.json']));
assert.equal(selected.decision,decision);
assert.equal(selected.verdict,'record-only');
assert.equal(selected.comparison.diffSha256,sha(readFileSync(join(work,'current.diff'))));
const prior=join(work,'profiles/python/evidence/return-implementation');
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const original=read(prior,'summary'), stable=read(prior,'comparison');
assert.equal(stable.verdict.exit,0);
assert.equal(original.implementation,head);
// Describe changed fields without dropping a single value from either plan.
function changed(left,right) {
  return [...new Set([...Object.keys(left),...Object.keys(right)])]
    .filter(k=>!isDeepStrictEqual(left[k],right[k])).sort();
}
const summary={decision,record,comparison:selected.comparison};
const executions=new Set(), clusters=new Set();
for(const id of ['local','receive']) {
  const pair=read(work,id+'-record');
  assert.deepEqual(pair.record,selected.comparison);
  assert.deepEqual(pair.differences,[]);
  const row={comparisonSha256:sha(readFileSync(join(work,id+'-record.json')))};
  for(const [name,rev,dir] of [
    ['first',head,join(work,'original-'+id)],
    ['second',verdict,id==='local'?join(work,id):join(work,'event/reports',verdict)]
  ]) {
    const result=pair[name];
    assert.equal(result.input.headCommit,rev);
    assert.equal(result.input.headTree,name==='first'?original.tree:selected.comparison.tree);
    assert.deepEqual(result.attempts,stable.attempts);
    const [a,b,j]=['architecture','application','join'].map(key=>{
      const data=read(dir,key);
      const bytes=readFileSync(join(dir,key+'.json'));
      assert.equal(sha(bytes),result.files[key]);
      assert.equal(readFileSync(join(dir,key+'.exit'),'utf8'),'0\n');
      assert.deepEqual(data.verdict,{exit:0,blocking:[],incomplete:[]});
      const {sha256,...body}=data;
      assert.equal(digest(body),sha256);
      return data;
    });
    assert.deepEqual(j.parts.map(x=>x.sha256),[a.sha256,b.sha256]);
    assert.deepEqual(a.context.authority.grant,result.grant);
    assert.deepEqual(b.context.authority.grant,result.grant);
    const expected=name==='first'?original.grant:{...original.grant,record,comparison:selected.comparison};
    assert.deepEqual(result.grant,expected);
    const pg=a.postgres.evidence.backend,d=a.discovery.evidence.backend;
    const facts=bindings(pg,d);
    assert.equal(digest(facts),original.grant.bindings);
    assert.deepEqual(reviewAccess(pg.payload.checks,a.context.authority.inputs),original[id].access);
    for(const variant of ['normal','preview'])
      precision(d.head.observations[variant].precision,a.context.authority.inputs);
    const warnings=[a.discovery,a.postgres,b.postgres].flatMap(r=>r.verdict.warnings);
    assert.deepEqual(warnings,[]);
    const hashes={...result.files,pin:sha(readFileSync(join(dir,'pin.json')))};
    if(name==='first') assert.deepEqual(hashes,original[id].hashes);
    else writeFileSync(join(work,id+'-pg.json'),JSON.stringify(a.postgres,null,2)+'\n');
    assert.equal(hashes.pin,original[id].hashes.pin);
    for(const execution of result.runs) {
      assert(execution && !executions.has(execution));
      executions.add(execution);
    }
    assert(result.cluster && !clusters.has(result.cluster));
    clusters.add(result.cluster);
    assert.equal(pg.rawSha256,result.raw);
    row[name]={commit:rev,tree:result.input.headTree,hashes,raw:result.raw,
      cluster:result.cluster,executions:result.runs,policy:result.input.effectivePolicySha256,
      verdict:j.verdict,warnings,tests:b.results.at(-1).stdout.trim().split('\n').at(-1)};
  }
  const a=pair.first.plan,b=pair.second.plan;
  row.changedFields={plan:changed(a,b), input:changed(a.input,b.input),
    manifest:changed(a.manifest,b.manifest),authority:changed(a.authority,b.authority),
    grant:changed(pair.first.grant,pair.second.grant)};
  summary[id]=row;
}
assert.equal(executions.size,20);
assert.equal(clusters.size,4);
console.log(JSON.stringify(summary,null,2));
