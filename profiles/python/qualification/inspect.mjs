// Derive the audit from the joined captures and the separately selected objects.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [work,base,head,review,proposal]=process.argv.slice(2);
const {AH_RETURN_DECISION:decision, AH_RETURN_LIBRARY:library, PRODUCER}=process.env;
const kit=join(work,'local/checker');
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {sha}=await import(join(kit,'python/integrity.mjs'));
const {bindings,reviewAccess}=await import(join(kit,'postgres/proposal.mjs'));
const {precision}=await import(join(kit,'discovery/precision.mjs'));
const git=(...args)=>execFileSync('git',['--no-replace-objects','-C',library,...args]);
const read=(rev,path)=>JSON.parse(git('show',rev+':'+path));
const protectedFile=(rev,key)=>read(rev,'.architecture/'+key+'.json');
const selection=readFileSync(join(work,'proposal.json'));
const p=JSON.parse(selection);
assert.deepEqual([p.head,p.base,p.producer],[head,base,PRODUCER]);
assert.equal(git('rev-parse','origin/proposal/return-transition').toString().trim(),p.pin);
const grant={decision,review,proposal,sha256:sha(selection),runner:p.runner,bindings:p.bindings};
for(const [key,hash] of Object.entries(p.client))
  assert.equal(sha(readFileSync(join(kit,'discovery',key))),hash);
const delta=read(p.checkpoint,'architecture/proposals/return-loan/intent.json');
const inherited=protectedFile(base,'intent');
assert.deepEqual(protectedFile(p.pin,'intent'),{...inherited,...delta});
const summary={grant,implementation:head,tree:p.tree,settings:p.settings,pin:p.pin,producer:PRODUCER};
const ids=new Set(), clusters=new Set();
for(const [label,dir] of Object.entries({old:'old',local:'local',receive:'event/reports/'+head})) {
  const current=label!=='old', revision=current?head:base, policy=current?p.pin:base;
  const file=name=>readFileSync(join(work,dir,name));
  const hashes={};
  const [a,b,j,pin]=['architecture','application','join','pin'].map(name=>{
    const bytes=file(name+'.json');
    hashes[name]=sha(bytes);
    const data=JSON.parse(bytes);
    if(name!=='pin') {
      assert.equal(file(name+'.exit').toString(),'0\n');
      assert.deepEqual(data.verdict,{exit:0,blocking:[],incomplete:[]});
      const {sha256,...body}=data;
      assert.equal(sha256,digest(body));
    }
    return data;
  });
  assert.deepEqual(pin,protectedFile(policy,'runner'));
  assert.deepEqual(a.context.binding,b.context.binding);
  assert.deepEqual(a.context.authority,b.context.authority);
  const {authority,binding}=a.context;
  assert.deepEqual(authority.grant,current?grant:undefined);
  assert.deepEqual(authority.inputs,protectedFile(policy,'intent'));
  assert.equal(binding.baseCommit,base);
  assert.equal(binding.headCommit,revision);
  assert.deepEqual(binding.runner,pin);
  assert.deepEqual(j.parts.map(r=>r.sha256),[a.sha256,b.sha256]);
  assert(b.results.length===7 && b.results.every(r=>r.exit===0));
  const pg=a.postgres.evidence.backend,d=a.discovery.evidence.backend;
  const checks=pg.payload.checks;
  const executions=[a.execution,b.execution,pg.plan.execution,b.postgres.evidence.backend.plan.execution,d.plan.execution];
  for(const id of executions) {
    assert(id && !ids.has(id));
    ids.add(id);
  }
  const cluster=checks.effects.database.cluster;
  assert(cluster && !clusters.has(cluster));
  clusters.add(cluster);
  const inventory=bindings(pg,d), access=reviewAccess(checks,authority.inputs);
  assert.deepEqual(inventory,protectedFile(policy,'bindings'));
  assert.deepEqual(a.discovery.verdict.incomplete,['Discovery only: full Python readiness is not qualified']);
  const warnings=[a.postgres,b.postgres,a.discovery].flatMap(r=>r.verdict.warnings);
  assert.deepEqual(warnings,[]);
  const variants={};
  const postgres=JSON.stringify(a.postgres,null,2)+'\n';
  if(current) {
    writeFileSync(join(work,label+'-pg.json'),postgres);
    for(const name of ['normal','preview']) {
      const v=inventory.variants[name], tests=d.head.observations[name].precision;
      precision(tests,authority.inputs);
      assert.equal(v.schemaSha256,p.schema);
      assert.equal(digest(v.sdk),p.sdk);
      assert.deepEqual(d.contracts[name].client.installed,v.sdk);
      variants[name]={precision:tests.length,sdkFiles:Object.keys(v.sdk).length};
    }
  }
  const trials=Object.values(checks.commands.raw);
  const calls=trials.flatMap(t=>t.calls);
  const returns=calls.filter(c=>c.http.operation===delta.return.operation);
  summary[label]={hashes,verdict:j.verdict,warnings,executions,cluster,policy:binding.effectivePolicySha256,
    raw:pg.rawSha256,...(current?{postgres:sha(Buffer.from(postgres))}:{}),bindings:digest(inventory),
    discoveryLinks:d.links.length,variants,access,trials:trials.length,calls:calls.length,returns:returns.length,
    commandLinks:checks.commands.links.length,returnLinks:checks.commands.links.filter(l=>l.operation===delta.return.operation).length,
    closures:checks.commands.links.filter(l=>l.action==='close').length,
    reads:Object.keys(checks.reads.raw).length,readLinks:checks.reads.links.length,
    tests:b.results.at(-1).stdout.trim().split('\n').at(-1)};
}
assert.deepEqual(summary.local.access,summary.receive.access);
assert.equal(summary.local.policy,summary.receive.policy);
console.log(JSON.stringify(summary,null,2));
