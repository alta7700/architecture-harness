// Read-only cross-check for the synthetic baseline produced by the operator guide.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { verifyPair } from '../../astro/join.mjs';

const dir = resolve(process.argv[2]);
const project = join(dir, 'consumer');
const json = (name) => JSON.parse(readFileSync(join(dir, name + '.json')));
const { baseline: revision } = json('history');
assert.match(revision, /^[a-f0-9]{40}$/);
const blob = (path) =>
  execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + path], { cwd: project });
const binding = (name) => JSON.parse(blob('.architecture/' + name + '.json'));
const digest = (path) => createHash('sha256').update(blob(path)).digest('hex');
const app = json('application'),
  report = json('report');
const { contracts, transactions } = report.evidence;
const api = binding('contracts'),
  nx = binding('nx-tasks'),
  uow = binding('uow');
assert.equal(report.verdict.exit, 0);
assert.deepEqual(report.verdict.incomplete, []);
assert.equal(app.uncached, true);
assert.equal(app.mode, 'full');
assert.deepEqual(app.tasks.map((t) => t.id).sort(), nx.targets.map((t) => nx.project + ':' + t).sort());
assert.ok(app.tasks.every((t) => t.status === 'passed' && t.exit === 0));
assert.deepEqual(readFileSync(join(dir, 'schema.json')), readFileSync(join(dir, 'schema-app.json')));
assert.equal(contracts.exit, 0);
assert.equal(contracts.observed.documentSha256, digest(api.schema));
assert.equal(contracts.observed.clientSha256, digest(api.clientTypes));
assert.equal(contracts.observed.compiler.exit, 0);
const routeKeys = Object.entries(JSON.parse(blob(api.schema)).paths).flatMap(([path, methods]) =>
  Object.keys(methods).map((verb) => verb.toUpperCase() + ' ' + path)
);
assert.deepEqual(contracts.observed.inventory.routes.map((r) => r.key).sort(), routeKeys.sort());
assert.equal(routeKeys.length, 5);
assert.equal(transactions.exit, 0);
const planned = uow.commands.map((c) => c.owner + '.' + c.operation);
assert.deepEqual(planned.sort(), ['Storage.acceptCopy', 'Storage.moveCopy']);
assert.equal(transactions.observed.length, planned.length * 3);
for (const command of planned)
  for (const mode of ['success', 'rollback', 'late']) {
    const match = transactions.observed.filter((r) => r.command === command && r.mode === mode);
    assert.equal(match.length, 1, command + ' ' + mode);
    const [{ before, after, trace }] = match;
    assert.equal(before, 0);
    assert.equal(after, mode === 'success' ? 1 : 0);
    assert.equal(trace.entered, 1);
    assert.equal(trace.completed, 1);
    assert.ok(trace.statements.some((s) => s.command === 'BEGIN' && s.transaction));
    if (mode === 'rollback') assert.equal(trace.injected, true);
    if (mode === 'late') {
      assert.equal(trace.refusedLate, true);
      assert.equal(trace.duringCompletion.refused, true);
      assert.equal(trace.duringCompletion.dispatched, 0);
    }
  }
const pair = (a, h) => verifyPair(project, revision, revision, a, h);
const joined = pair(app, report);
assert.equal(joined.exit, 0);
assert.deepEqual(joined, json('joined'));
const negative = [];
for (const [name, mutate] of Object.entries({
  revision: (a) => {
    a.head = '0'.repeat(40);
  },
  application: (a) => {
    a.tasks.pop();
  },
  schema: (a) => {
    delete a.database;
  },
  architecture: (_, h) => {
    delete h.evidence.schema;
  },
  pin: (_, h) => {
    h.evidence.installation.toolPackageSha256 = '0'.repeat(64);
  }
})) {
  const [a, h] = structuredClone([app, report]);
  mutate(a, h);
  assert.throws(() => pair(a, h), undefined, name);
  negative.push(name);
}
console.log(
  JSON.stringify(
    {
      revision,
      producer: report.evidence.installation.producer.revision,
      operations: routeKeys.length,
      tasks: app.tasks.length,
      observations: transactions.observed.length,
      join: joined.exit,
      negative,
      warnings: report.verdict.warnings
    },
    null,
    2
  )
);
