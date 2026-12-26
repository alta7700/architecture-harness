import assert from 'node:assert/strict';
import { run, read, write, commit } from './project.mjs';

const server = 'src/library/app/bootstrap/server.py';
const facade = 'src/library/modules/lending/public.py';
const presentation = 'src/library/modules/lending/presentation/http.py';
const original = read(server);
const statement = 'from library.modules.lending.public import http_api';

function observe() {
  const report = run(commit());
  const { head, contracts } = report.evidence.backend;
  for (const variant of ['normal','preview']) {
    assert.equal(head.observations[variant].response.status,201);
    assert.equal(head.observations[variant].caller.status,201);
    assert.equal(contracts[variant].client.exit,0);
  }
  assert.equal(report.verdict.incomplete.length,2,JSON.stringify(report.verdict));
  return report;
}

write(server,original.replace(statement,'import library.modules.lending.public as api')
  .replace('http_api(pool)','api.http_api(pool)'));
write(presentation,read(presentation).replace('        return result',
  '        assert view({"state":"ready"}) == "ready"\n        return result') +
  "\ndef view(order): return order['state']\n");
const valid = observe();
assert.deepEqual(valid.verdict.blocking,[]);
assert(valid.evidence.backend.dispatch.normal[0].calls.some(c => c.name === 'view'));
console.log('qualified factory and dictionary view 201, no findings or new gaps');

write(facade,read(facade)+'\nfrom .infrastructure import postgres as pg\nprovide = pg.unit_of_work\n');
write(server,original.replace(statement,statement+', provide')+'\ndef wire(pool): return provide(pool)\n');
const bypass = observe();
const graph = bypass.evidence.backend.head.graph;
const entry = graph.edges.find(e => e.symbol === 'provide');
assert.equal(entry.reexports.length,1);
assert.equal(graph.edges[entry.reexports[0]].target,'library.modules.lending.infrastructure.postgres');
assert.equal(bypass.verdict.blocking.length,1);
assert(bypass.adapterResults[0].findings.some(f=>f.reason.includes('private adapter re-export')));
console.log('qualified public assignment 201, private adapter blocked');
