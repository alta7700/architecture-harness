// Construct inert Git objects with an isolated index. No branch or working file changes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha } from '../manifest.mjs';

const [work,kit]=process.argv.slice(2);
const {basis}=await import(join(kit,'postgres/basis.mjs'));
const {Snapshot}=await import(join(kit,'node_modules/architecture-harness/dist/driver/git.js'));
const {digest}=await import(join(kit,'node_modules/architecture-harness/dist/core/public.js'));
const {inputs}=JSON.parse(readFileSync(join(work,'summary.json')));
const {head,base}=inputs;
const env={...process.env,GIT_INDEX_FILE:join(work,'proposal.index'),GIT_NO_REPLACE_OBJECTS:'1'};
const run=(args,input)=>execFileSync('git',args,{input,env});
const id=(...args)=>run(args).toString().trim();
assert.equal(id('rev-parse','HEAD'),head);
const stamp=Number(id('show','-s','--format=%ct',head));
const blobs={};
function create(parent,names,message,sequence) {
  run(['read-tree',parent]);
  for(const name of names) {
    const path='.architecture/'+name+'.json';
    const content=readFileSync(join(work,'generated',name+'.json'));
    assert.equal(digest(JSON.parse(content)),inputs[name]);
    const blob=run(['hash-object','-w','--stdin'],content).toString().trim();
    run(['update-index','--add','--cacheinfo','100644,'+blob+','+path]);
    blobs[path]={blob,sha256:sha(content)};
  }
  for(const role of ['AUTHOR','COMMITTER']) {
    env['GIT_'+role+'_NAME']='Library Proposal Generator';
    env['GIT_'+role+'_EMAIL']='proposal@example.invalid';
    env['GIT_'+role+'_DATE']=(stamp+sequence)+' +0000';
  }
  const commit=id('commit-tree',id('write-tree'),'-p',parent,'-m',message);
  assert.equal(id('rev-parse',commit+'^'),parent);
  assert.deepEqual(id('diff','--name-only',parent,commit).split('\n'),names.map(n=>'.architecture/'+n+'.json').sort());
  run(['diff','--check',parent,commit]);
  return commit;
}
const settings=create(head,['bindings','intent','project'],'Propose derived return settings for independent review',1);
const pin=create(settings,['runner'],'Propose the isolated successor pin pending a separate decision',2);
assert.equal(id('rev-parse',pin+':.architecture/adoption.json'),id('rev-parse',base+':.architecture/adoption.json'));
const against=basis('architecture',new Snapshot(base),new Snapshot(pin));
assert(against.blocking.some(x=>x.includes('Unapproved intent change')));
assert(!against.authority.inputs.return);
const self=basis('architecture',new Snapshot(pin),new Snapshot(pin));
assert(!self.binding.adopted && self.incomplete.some(x=>x.startsWith('Unresolved Python adoption')));
const selected={...inputs,settings,pin,blobs,authority:'pending independent review and decision',
  rejectedAsCandidate:against.blocking, rejectedAsBase:self.incomplete};
writeFileSync(join(work,'proposal.json'),JSON.stringify(selected,null,2)+'\n');
console.log(settings,pin);
