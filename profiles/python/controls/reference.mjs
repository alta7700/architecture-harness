// Verify the archived synthetic report and compare stable fields of an optional fresh report.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const checker = resolve(process.argv[2]);
const { digest, finish } = await import(join(checker,'node_modules/architecture-harness/dist/core/public.js'));
const bytes = readFileSync(new URL('../evidence/discovery.json',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  'ab2609af4a1a2d0db6baca4175bd0c9fa7db5223b45752bb5a6794e01a0c47b9');
const stored = JSON.parse(bytes);
function inspect(report) {
  const { input, evidence, change, required, adapterResults, policyFindings, verdict } = report;
  const { base, head, plan, links, contracts, diff } = evidence.backend;
  assert.equal(evidence.adoption,null);
  assert.equal(input.effectivePolicySha256,digest(null));
  assert.deepEqual(input,plan.input);
  for (const [side,raw] of [['base',base],['head',head]]) {
    assert.equal(raw.revision,input[side+'Commit']);
    assert.equal(raw.tree,input[side+'Tree']);
    assert.equal(raw.rawSha256,digest([raw.inventory,raw.observations]));
    assert.equal(raw.metrics.functions.length,35);
    assert.equal(raw.graph.edges.length,26);
    for (const name of ['normal','preview']) {
      const { response, caller, traces } = raw.observations[name];
      assert.equal(response.status,201);
      assert.deepEqual(raw.observations[name].wire.body,response.body);
      assert.deepEqual(caller,{ id:response.body.loan_id, reader:'ada', status:201 });
      assert.equal(traces.length,3);
      assert.equal(contracts[name].client.exit,0);
      assert.deepEqual(contracts[name].client.stale,[]);
    }
  }
  assert.equal(links.length,8);
  for (const l of links) {
    assert.equal(l.run,plan.execution);
    assert(l.witness.split('/').reduce((node,key) => node[key],evidence.backend));
  }
  assert.equal(verdict.exit,2);
  assert.equal(verdict.incomplete.length,2);
  assert.deepEqual(verdict.blocking,[]);
  assert.deepEqual(finish(change,input,required,adapterResults,evidence,policyFindings,[
    'Missing independent review and maintainer adoption at base',
    'Discovery only: full Python readiness is not qualified'
  ]).verdict,verdict);
  return { input, diff, contracts, required, verdict, bindings:evidence.backend.proposed };
}
const expected = inspect(stored);
if (process.argv[3]) assert.deepEqual(inspect(JSON.parse(readFileSync(process.argv[3]))),expected);
console.log('reference raw digests, 8 links, 4 real consumer calls and incomplete verdict verified');
