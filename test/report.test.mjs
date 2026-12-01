import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finish, digest } from '../dist/core/public.js';
const input = { headCommit: 'input' },
  required = [{ check: 'graph', scope: 'modules', expected: ['a.ts', 'b.ts'], rule: 'DEP-01' }];
const finding = {
  id: 'bad-edge',
  location: 'a.ts:1',
  reason: 'private import',
  severity: 'error',
  rule: 'DEP-01'
};
const valid = {
  schemaVersion: 1,
  observedInputSha256: digest(input),
  scope: 'modules',
  check: 'graph',
  covered: ['a.ts', 'b.ts'],
  unresolved: [],
  findings: [finding],
  evidenceRef: '#/evidence/raw',
  adapter: 'test',
  tool: 'fixture@1',
  rawExit: 0,
  reporter: 'json',
  command: ['fixture']
};
const verdict = (results) => finish(null, input, required, results, { raw: {} }, [], []).verdict;
test('native zero carries a mandatory violation', () => assert.equal(verdict([valid]).exit, 1));
test('malformed, stale, missing and duplicate results are incomplete', () => {
  for (const rows of [
    [],
    [null],
    [{ ...valid, findings: ['bad'] }],
    [{ ...valid, reporter: 'unknown-format' }],
    [{ ...valid, evidenceRef: '#/absent' }],
    [{ ...valid, observedInputSha256: 'stale' }],
    [valid, valid]
  ])
    assert.equal(verdict(rows).exit, 2);
});
test('partial coverage retains an independently confirmed finding', () => {
  const v = verdict([{ ...valid, covered: ['a.ts'] }]);
  assert.equal(v.exit, 2);
  assert.deepEqual(v.blocking, ['bad-edge']);
});

test('unchecked exception cannot suppress a graph violation', () => {
  const v = verdict([{ ...valid, findings: [{ ...finding, exception: 'unchecked' }] }]);
  assert.equal(v.exit, 2);
  assert.deepEqual(v.blocking, ['bad-edge']);
});
