// Derive the proposed client from a clean, externally selected implementation.
// The accepted producer supplies the sandboxed inventory and SDK generator.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { sha, git } from '../manifest.mjs';

const [project,kit] = process.argv.slice(2);
const run = (...args) => execFileSync('git',['--no-replace-objects','-C',project,...args]);
const id = ref => run('rev-parse',ref).toString().trim();
const base = 'a86c8b0d30cea5c32fb3f8844fcd31b238781f27';
const decision = '6452d3eba59a0516e8a51ac1b19998d3a968f8fd';
const approval = 'c11d6f4af648cf86831e7bb2752affde5acf9b7c';
const review = id(approval+'^'), checkpoint = id(review+'^'), design = id(checkpoint+'^');
const implementation = '4ff6d5946eb8d28ac5fefecd8c4e70f97a8b949e';
assert.equal(id('HEAD'),implementation);
assert.equal(run('status','--porcelain','--ignored').length,0);
run('merge-base','--is-ancestor',base,approval);
run('merge-base','--is-ancestor',approval,implementation);
const decisionText = git('show',decision+':openspec/changes/add-python-library-profile/decisions/06-design.md').toString();
const delta = run('show',checkpoint+':architecture/proposals/return-loan/intent.json');
for(const fact of [design,checkpoint,review,sha(delta),id(base+':.architecture')]) assert(decisionText.includes(fact));
assert.deepEqual(run('show',review+':architecture/reviews/return-design.md'),
  git('show',decision+':openspec/changes/add-python-library-profile/reviews/06-return-design.md'));
assert.equal(run('diff','--name-only',review,approval).toString().trim(),'architecture/decisions/return-design.md');
assert(run('show',approval+':architecture/decisions/return-design.md').includes(decision));
run('diff','--exit-code',base,implementation,'--','.architecture','db','scripts','uv.lock','pyproject.toml');
run('diff','--exit-code',checkpoint,implementation,'--','architecture/proposals','openspec/changes/return-loan',':!openspec/changes/return-loan/tasks.md');
const pin=execFileSync(process.execPath,[join(kit,'postgres/ci.mjs'),'pin']);
assert.deepEqual(pin,run('show',base+':.architecture/runner.json'));
const cwd=join(project,'src');
const policy='(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny signal)(deny file-read* (subpath "/Users"))';
const {schema,registrations}=JSON.parse(execFileSync('sandbox-exec',['-p',policy,join(kit,'python/.venv/bin/python'),'-IB',
  join(kit,'discovery/server.py'),'inventory','library'],{cwd,env:{DATABASE_URL:'postgresql://127.0.0.1:1/offline'}}));
const previous=JSON.parse(readFileSync(join(kit,'discovery/service.json'))).schema;
const intent=JSON.parse(delta), operation=intent.return.operation;
const [method,path]=operation.split(' ');
const additions=Object.keys(schema.paths).filter(p=>!Object.hasOwn(previous.paths,p));
assert.deepEqual(additions,[path]);
assert.deepEqual(Object.keys(schema.paths[path]),[method.toLowerCase()]);
for (const [key,value] of Object.entries(previous.paths)) assert.deepEqual(schema.paths[key],value);
for (const [key,value] of Object.entries(previous.components.schemas)) assert.deepEqual(schema.components.schemas[key],value);
const endpoint=registrations.filter(r=>r.operation===operation);
assert.equal(endpoint.length,1);
const handlers=Object.values(endpoint[0].bindings);
assert.equal(handlers.length,1);
assert(!/"\$ref":"(?!#\/components\/schemas\/\w+")/.test(JSON.stringify(schema)));
const {generateSdk}=await import(join(kit,'node_modules/architecture-harness-greenfield-tools/storefront-sdk.mjs'));
const {createClient}=await import(join(kit,'discovery/node_modules/@hey-api/openapi-ts/dist/index.mjs'));
const hashes=Object.fromEntries(Object.entries(await generateSdk(schema,createClient)).map(([key,bytes])=>[key,sha(bytes)]));
const transition={base,decision,design,checkpoint,review,approval,implementation,tree:id('HEAD^{tree}'),
  source:id('HEAD:src'),intent,bindings:endpoint[0].bindings,inherited:JSON.parse(pin)};
console.log(JSON.stringify({transition,schema,hashes},null,2));
