import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = resolve(process.argv[2], 'python');
const { report } = await import(pathToFileURL(join(dir, 'report.mjs')));
for (const [name, expected] of Object.entries({
  positive: 0, violation: 1, missing: 2, mixed: 2, unsupported: 2, blind: 2, baseline: 0
})) {
  const run = spawnSync(process.execPath, [join(dir, 'replay.mjs'), name], { encoding: 'utf8' });
  assert.ifError(run.error);
  const result = JSON.parse(run.stdout);
  const { plan, payload } = result.evidence.backend;
  const { exit, blocking, incomplete } = result.verdict;
  assert.equal(exit, expected, JSON.stringify(result.verdict));
  assert.equal(run.status, exit);
  assert.equal(result.schemaVersion, 1);
  assert.equal(blocking.length, ['violation','mixed','blind'].includes(name) ? 1 : 0);
  assert.equal(Boolean(incomplete.length), exit === 2);
  assert.match(plan.originalSha256, /^[0-9a-f]{64}$/);
  assert.match(plan.rawSha256, /^[0-9a-f]{64}$/);
  assert.equal(payload.adapter.raw.run, plan.run);
  assert.equal(payload.version, name === 'unsupported' ? 99 : 1);
  console.log(name, exit, blocking.length, plan.originalSha256, plan.rawSha256);
  if (name === 'positive' || name === 'violation') {
    for (const change of [
      p => p.links[1].origin = p.links[0].origin,
      p => p.links[0].origin = 'fake-source',
      p => p.links[2].origin = p.links[1].origin,
      p => p.links[1].kind = 'outcome',
      p => p.links[2].witness = p.links[3].witness,
      p => p.links[0].unbound = 'unexpected',
      p => p.links.splice(1,1)
    ]) {
      const altered = structuredClone(payload);
      change(altered);
      const verdict = report(plan, altered).verdict;
      assert.equal(verdict.exit, 2);
      assert.deepEqual(verdict.blocking, blocking);
    }
  }
  if (name === 'violation') {
    for (const change of [
      p => { p.adapter.witnesses.pop(); p.links.splice(-3); },
      p => p.links.pop(), p => p.links.push(p.links[0]), p => p.links[0].run = 'another',
      p => p.links[0].operation = 'other', p => p.adapter.raw.server.pop(),
      p => p.binding.obligations.pop(), p => p.binding.input.headCommit = 'another'
    ]) {
      const altered = structuredClone(payload);
      change(altered);
      assert.equal(report(plan, altered, payload.violations).verdict.exit, 2);
    }
    payload.violations.push('another proved violation');
    payload.links.length = 0;
    const mixed = report(plan, payload).verdict;
    assert.equal(mixed.exit, 2);
    assert.equal(mixed.blocking.length, 2);
  }
}
