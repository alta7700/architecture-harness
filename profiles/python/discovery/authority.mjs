// Only the trusted scheduler selects the external object stores and full decision IDs.
// No working-tree file, branch name or candidate environment is an authority source.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';
import { sha } from '../python/integrity.mjs';

const path='profiles/python/evidence/return/';
const ref=value=>{assert.match(value,/^[a-f0-9]{40}$/);return value;};
function store(dir) {
  assert(isAbsolute(dir));
  const bytes=(...args)=>execFileSync('git',['--no-replace-objects','-C',dir,...args],
    {env:{PATH:process.env.PATH,LC_ALL:'C'},maxBuffer:32<<20,stdio:'pipe'});
  const text=(...args)=>bytes(...args).toString().trim();
  const read=(rev,name)=>bytes('show',ref(rev)+':'+name);
  const json=(rev,name)=>JSON.parse(read(rev,name));
  const ancestor=(a,b)=>bytes('merge-base','--is-ancestor',ref(a),ref(b));
  return {bytes,text,read,json,ancestor};
}

// A dry check validates custody only. It has no way to return a grant.
export function custody(library,p,t,baseline,inputs) {
  const repo=store(library);
  const {settings,pin,head,base}=p;
  assert.deepEqual([base,head,p.tree,p.approval,p.checkpoint],
    [t.base,t.implementation,t.tree,t.approval,t.checkpoint]);
  assert.equal(repo.text('rev-parse',head+'^{tree}'),t.tree);
  repo.ancestor(t.approval,head);
  const names=['bindings','intent','project','runner'];
  for(const [child,parent,keys] of [[settings,head,names.slice(0,3)],[pin,settings,['runner']]]) {
    assert.equal(repo.text('show','-s','--format=%P',ref(child)),parent);
    assert.deepEqual(repo.text('diff','--no-renames','--name-only',parent,child).split('\n'),
      keys.map(n=>'.architecture/'+n+'.json'));
  }
  const files={};
  for(const name of names) {
    const file='.architecture/'+name+'.json';
    const bytes=repo.read(pin,file);
    assert.deepEqual({sha256:sha(bytes),blob:repo.text('rev-parse',pin+':'+file)},p.blobs[file]);
    files[name]=JSON.parse(bytes);
    assert.equal(digest(files[name]),p[name]);
  }
  assert.equal(p.predecessor,digest(baseline));
  assert.deepEqual(files.intent,inputs);
  assert.deepEqual(files.project,{...baseline,service:head,bindingsSha256:p.bindings,intentSha256:p.intent});
  assert.equal(files.runner.producer,p.producer);
  for(const k of ['node','driver','worker','tools']) assert.deepEqual(files.runner[k],t.inherited[k]);
  for(const name of ['normal','preview']) {
    assert.equal(files.bindings.variants[name].schemaSha256,p.schema);
    assert.equal(digest(files.bindings.variants[name].sdk),p.sdk);
  }
}

// Validate exact ancestry and bytes before even considering equivalence.
export function recordOnly(repo,implementation,verdict) {
  ref(implementation);ref(verdict);
  assert.notEqual(implementation,verdict);
  repo.ancestor(implementation,verdict);
  const diff=repo.bytes('diff','--no-ext-diff','--no-textconv','--no-renames','--binary',implementation,verdict);
  const paths=repo.text('diff','--no-renames','--name-only',implementation,verdict).split('\n');
  assert(paths.some(p=>/^architecture\/reviews\/return-[\w.-]+\.(json|md)$/.test(p)));
  for(const file of paths) {
    assert(/^architecture\/(reviews\/return-[\w.-]+\.(json|md)|evidence\/return-loan\/[\w.-]+)$/.test(file));
    assert.match(repo.text('ls-tree',verdict,'--',file),/^100644 blob /);
    assert.equal(repo.text('ls-tree',implementation,'--',file),'');
  }
  return {implementation,verdict,tree:repo.text('rev-parse',verdict+'^{tree}'),paths,diffSha256:sha(diff)};
}

export function records(library,implementation,verdict) {
  return recordOnly(store(library),implementation,verdict);
}

export function authority(t,head,baseline,inputs) {
  const {AH_RETURN_DECISION:decision,AH_RETURN_LIBRARY:library,
    AH_RETURN_HARNESS:root,AH_RETURN_RECORD:record}=process.env;
  if(!decision && !library && !root && !record) return null;
  const harness=store(root);
  const approval=harness.json(decision,path+'authorization.json');
  const {review,proposal}=approval;
  const independent=harness.json(review,path+'review.json');
  const p=harness.json(proposal,path+'proposal.json');
  assert(![proposal,review].includes(decision) && proposal!==review);
  harness.ancestor(t.decision,p.producer);
  harness.ancestor(p.producer,proposal);
  harness.ancestor(proposal,review);
  harness.ancestor(review,decision);
  assert.equal(independent.verdict,'conforms');
  assert.equal(approval.scope,'return-loan/transition');
  assert.equal(approval.action,'authorize');
  for(const item of [independent,approval]) {
    assert.equal(item.proposal,proposal);
    assert.equal(item.sha256,sha(harness.read(proposal,path+'proposal.json')));
    assert(item.actor.trim() && item.reason.trim());
  }
  assert.notEqual(approval.actor.trim(),independent.actor.trim());
  custody(library,p,t,baseline,inputs);
  const grant={decision,review,proposal,sha256:approval.sha256,runner:p.runner,bindings:p.bindings};
  if(head.commit!==t.implementation) {
    const selected=harness.json(record,path+'record.json');
    harness.ancestor(decision,record);
    const comparison=records(library,t.implementation,head.commit);
    assert.equal(comparison.tree,head.tree);
    assert.equal(selected.decision,decision);
    assert.equal(selected.verdict,'record-only');
    assert(selected.actor.trim() && selected.reason.trim());
    assert.deepEqual(selected.comparison,comparison);
    return {...grant,record,comparison};
  }
  assert.equal(head.tree,t.tree);
  return grant;
}
