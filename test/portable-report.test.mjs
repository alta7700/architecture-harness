import assert from 'node:assert/strict';
import test from 'node:test';
import { portableReport } from '../dist/driver/lifecycle.js';
import { digest, greenfieldProfile, storefrontProfile } from '../dist/core/public.js';

const dependency = (name, os = 'system A') => ({
  config: name + '/tsconfig.json',
  stdout: JSON.stringify({ modules: [], summary: { environment: { osVersionFound: os, version: '1' } } }),
  stderr: 'retain diagnostics'
});
const compiler = {
  config: 'site/tsconfig.json',
  files: ['site/src/pages/index.astro', 'site/src/pages/products/[slug].astro']
};
function report(native, profile = storefrontProfile, database = 'first_test') {
  return { input: { profile }, evidence: { graph: { native, edges: [] }, ownership: { catalog: { database } } } };
}

for (const [name, apps, profile] of [
  ['Astro', ['api', 'site'], storefrontProfile],
  ['mixed', ['api', 'site', 'react'], storefrontProfile],
  ['React', ['api', 'react'], greenfieldProfile]
]) {
  test(name + ' retains native evidence and normalizes only the host and database', () => {
    const input = (os, db) => report(apps.map(a => a === 'site' ? compiler : dependency(a, os)), profile, db);
    const raw = input('system A', 'first_test');
    const before = structuredClone(raw);
    const result = portableReport(raw);
    assert.deepEqual(result, input('<host operating system>', '<disposable database>'));
    assert.deepEqual(result, portableReport(input('system B', 'second_test')));
    assert.deepEqual(portableReport(result), result);
    assert.deepEqual(raw, before);
    if (apps.includes('site')) {
      for (const edit of [{ config: 'other/tsconfig.json' }, { files: [...compiler.files].reverse() }]) {
        const altered = structuredClone(raw);
        Object.assign(altered.evidence.graph.native[1], edit);
        assert.notEqual(digest(portableReport(altered)), digest(result));
      }
    }
  });
}

test('invalid native entries fail with their location', () => {
  const api = dependency('api');
  for (const entry of [
    null, [], {}, { config: api.config, stderr: '' }, { ...api, stderr: 1 },
    { ...api, stdout: '{' }, { ...api, stdout: 'null' }, { ...api, stdout: '[]' },
    { ...api, config: '/absolute' }, { ...compiler, config: '../config' },
    { ...compiler, files: [42] }, { ...compiler, files: ['../outside'] },
    { ...compiler, files: 'index.astro' }, { ...compiler, ...api },
    { ...compiler, stdout: undefined }, { ...api, extra: true }
  ]) assert.throws(() => portableReport(report([api, entry])), /graph\.native\[1\]: .+/);
  assert.throws(() => portableReport(report([api, compiler], greenfieldProfile)), /graph\.native\[1\]/);
});

test('the legacy single-workspace object is untouched', () => {
  const raw = report({ stdout: 'opaque', stderr: '' }, 'graph-budget-slice@0.1.0', '<disposable database>');
  assert.deepEqual(portableReport(raw), raw);
});
