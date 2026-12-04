import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { build } from './fixture.mjs';

const { values } = parseArgs({
  options: {
    checker: { type: 'string' },
    out: { type: 'string' },
    mode: { type: 'string', default: 'release' },
    prepare: { type: 'boolean' },
    qualification: { type: 'string' },
    cases: { type: 'string' },
  },
});
const checker = resolve(values.checker ?? process.env.HARNESS_CHECKER),
  out = resolve(values.out),
  mode = values.mode;
assert(['simple', 'release'].includes(mode));
if (values.qualification && existsSync(join(out, 'checkpoints.json')))
  throw Error('Use a new rehearsal directory when installing a qualification receipt');
const root = fileURLToPath(new URL('.', import.meta.url));
mkdirSync(out, { recursive: true });
const rows = existsSync(join(out, 'checkpoints.json'))
  ? JSON.parse(readFileSync(join(out, 'checkpoints.json')))
  : await build({
      out,
      checker,
      mode,
      qualification: values.qualification
        ? JSON.parse(readFileSync(resolve(values.qualification)))
        : 'Disposable qualification vectors in profiles/greenfield/delivery/composition/replay.mjs; certification of consumer adoption remains project-owned.',
    });
assert.equal(rows.mode, mode);
if (values.prepare) {
  console.log(JSON.stringify(rows));
  process.exit(0);
}
const expected = {
  a: 0,
  ab: 0,
  b: 0,
  collision: 'blocked',
  foreign: 1,
  unknown: 2,
  settings: 1,
  pruned: 1,
  unaccounted: 1,
  stale: 2,
  unsupported: 2,
  'dev-only': 0,
  'receipt-outside': 0,
  bootstrap: 0,
  'empty-divergent': 2,
  next: 0,
  'next-collision': 'blocked',
  'mode-forward': 0,
  'mode-back': 0,
  'mode-again': 0,
  'first-opt-in': 0,
  'first-with-code': 2,
  'switched-a': 0,
  'archived-b': 0,
};
const cases = values.cases ? values.cases.split(',') : Object.keys(expected);
mkdirSync(join(out, 'reports'), { recursive: true });
const results = [];
for (const name of cases) {
  assert(Object.hasOwn(expected, name), name);
  const manifest = join(out, 'manifests', name + '.json'),
    source = name === 'stale' ? rows.heads.a : rows.heads[name],
    output = join(out, 'reports', name + '.json');
  const args = [
    join(root, 'verify.mjs'),
    '--project',
    join(out, 'project'),
    '--checker',
    checker,
    '--manifest',
    manifest,
    '--baseline',
    rows.baseFor[name],
    ...(rows.policies[name] ? ['--policy', rows.policies[name]] : []),
    '--source',
    source,
    '--output',
    output,
  ];
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  const report = JSON.parse(readFileSync(output));
  assert.equal(result.status, report.verdict.exit, name);
  if (name === 'collision' || name === 'next-collision') {
    assert(
      report.verdict.exit > 0 &&
        report.verdict.blocking.some((m) => m.includes('http-guarantee') && m.includes('GET /queue-info')),
      'Undetected combined duplicate registration',
    );
    assert.equal(report.tree, report.reconstructedTree, 'The collision must merge cleanly');
    assert(report.originals.every((o) => o.check.verdict.exit === 0 && o.readiness.verdict.exit === 0));
    if (name === 'next-collision')
      assert(report.verdict.blocking.some((m) => m.startsWith(rows.features.a.id + '/http-guarantee')));
  } else assert.equal(result.status, expected[name], name + ': ' + JSON.stringify(report.verdict));
  assert.equal(
    report.eligibleForProduction,
    expected[name] === 0 && !['dev-only', 'receipt-outside'].includes(name),
    name,
  );
  if (name === 'bootstrap' || name.startsWith('mode-')) assert.equal(report.bootstrap.verdict.exit, 0);
  if (name === 'first-opt-in') assert.equal(report.previousBaseline.verdict.exit, 0);
  if (name === 'first-with-code')
    assert(report.verdict.incomplete.some((reason) => reason.includes('business code')));
  if (name === 'archived-b') assert.equal(report.originals[0].archive.verdict.exit, 0);
  if (name === 'next')
    assert.deepEqual(
      report.obligations.map((o) => o.change).sort(),
      [rows.features.a.id, rows.features.b.id].sort(),
    );
  if (name === 'unsupported')
    assert(report.verdict.incomplete.some((reason) => reason.includes('Unsupported semantic obligation')));
  if (name === 'foreign')
    assert(
      report.integrated.evidence.ownership.blocking.some(
        (f) => f.actor === 'Repairs' && f.owner === 'Equipment' && f.table === 'equipment.devices',
      ),
    );
  if (name === 'unknown')
    assert(
      report.integrated.evidence.ownership.gaps.some(
        (f) => f.actor === null && f.table === 'repairs.tickets',
      ),
    );
  if (name === 'pruned') {
    assert(
      report.integrated.policyFindings.some(
        (row) => row.rule === 'GOV-01' && row.location === '.architecture/project.json',
      ),
    );
    assert(
      report.integrated.adapterResults.some(
        (row) => row.check === 'postgres-write-ownership' && row.rawExit === 0,
      ),
    );
  }
  if (name === 'settings') assert(report.integrated.policyFindings.some((f) => f.rule === 'GOV-01'));
  if (name === 'unaccounted')
    assert(report.verdict.blocking.includes('Combined tree contains an unaccounted change'));
  results.push({ name, source, exit: result.status, eligibleForProduction: report.eligibleForProduction });
  console.log(name, source, result.status);
}
writeFileSync(
  join(out, 'reports', 'summary-' + cases.join('-') + '.json'),
  JSON.stringify(results, null, 2) + '\n',
);
