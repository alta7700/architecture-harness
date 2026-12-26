import assert from 'node:assert/strict';
import { run, read, write, commit } from './project.mjs';

const server = 'src/library/app/bootstrap/server.py';
write(server,read(server).replace('from library.modules.lending.public import http_api',
  'import library.modules.lending.public as api').replace('http_api(pool)',
  'api.routes(api.lending(api.unit_of_work(pool)))'));
const report = run(commit());
const { head, contracts } = report.evidence.backend;
for (const variant of ['normal','preview']) {
  assert.equal(head.observations[variant].response.status,201);
  assert.equal(head.observations[variant].caller.status,201);
  assert.equal(contracts[variant].client.exit,0);
}
assert.equal(report.verdict.incomplete.length,2);
assert.equal(report.verdict.blocking.length,2);
for (const name of ['unit_of_work','routes']) {
  const use = head.graph.qualified.find(u => u.symbol === name);
  const edge = head.graph.edges[use.reexports[0]];
  assert(report.adapterResults[0].findings.some(f => f.location === use.location &&
    f.reason === 'private adapter re-export via ' + edge.location));
}
console.log('qualified bootstrap bypass 201, two private adapter blockers');
