import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const run = process.argv[2];
const read = name => JSON.parse(readFileSync(join(run,'packet',name+'.json')));
const {digest} = await import(join(run,'local/reports',process.env.AH_HEAD,
  'checker/node_modules/architecture-harness/dist/core/public.js'));
const ci = read('receive'), local = read('local'), result = read('comparison');
assert.deepEqual(ci.stable,local.stable);
assert.deepEqual(result.verdict,{exit:0,blocking:[],incomplete:[]});
assert.equal(Object.keys(result.attempts).length,39);
assert.equal(digest(result.attempts),ci.stable.attempts);
assert.equal(Object.keys(result.controls).length,26);
for (const [i,side] of [ci,local].entries()) {
  assert.equal(result.runs[i].file,side.postgres);
  assert.equal(result.runs[i].raw,side.raw.architecture);
}
const distinct = key => new Set([...ci[key],...local[key]].filter(Boolean)).size;
assert.equal(distinct('executions'),18);
assert.equal(distinct('clusters'),12);
for (const name of Object.keys(ci.hashes)) assert.notEqual(ci.hashes[name],local.hashes[name]);
console.log(JSON.stringify({
  head:ci.stable.binding.headCommit,policy:ci.stable.binding.effectivePolicySha256,
  distinctExecutions:distinct('executions'), distinctClusters:distinct('clusters'),
  matchedAttemptsAndReads:Object.keys(result.attempts).length, controls:Object.keys(result.controls).length,
  jobs:ci.stable.jobs,
  ownership:Object.fromEntries(Object.entries(ci.stable.ownership).map(([k,v])=>[k,v.exit])),
  tests:ci.stable.tests
},null,2));
