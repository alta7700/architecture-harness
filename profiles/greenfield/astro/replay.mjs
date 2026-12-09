// Run only on a disposable synthetic catalog prepared by rehearse.mjs.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { commit, git, json, read, sha } from '../../../scripts/history.mjs';

const out = resolve(process.argv[2]);
const checker = resolve(process.argv[3]);
const { base, states, layout, baseline } = JSON.parse(read(out, 'history.json'));
const change = 'adjust-public-catalog';
const decisions = 'architecture/decisions/' + change;
const runner = fileURLToPath(new URL('../start/run.mjs', import.meta.url));
const driver = join(checker, 'node_modules/architecture-harness/dist/driver/lifecycle.js');
const { portableReport } = await import(pathToFileURL(driver));
const cwd = mkdtempSync(join(out, 'replay-'));
git(out, 'clone', '--no-hardlinks', '--no-checkout', '-q', 'consumer', cwd);
const checkout = (ref) => git(cwd, 'switch', '--quiet', '--detach', ref);
checkout(base);
assert.equal(read(cwd, '.architecture/active-change').trim(), change);
const installation = JSON.parse(read(checker, 'runner.json'));
const stages = [];
function run(name, stage, head, expected = 0) {
  const target = stage === 'baseline' ? baseline : base;
  const result = spawnSync(process.execPath, [
    runner, stage, '--project', cwd, '--checker', checker, '--base', target, '--head', head
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  writeFileSync(join(out, 'replay-' + name + '.json'), result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(result.status, expected, result.stderr + JSON.stringify(report.verdict));
  assert.equal(report.verdict.exit, expected);
  assert.equal(report.input.baseCommit, target);
  assert.equal(report.input.headCommit, head);
  assert.deepEqual(report.evidence.installation, installation);
  stages.push({ name, stage, head, exit: result.status, reportSha256: sha(report),
    blocking: report.verdict.blocking, incomplete: report.verdict.incomplete });
  console.log(layout, name, result.status);
  return report;
}

run('baseline', 'baseline', baseline);
run('apply', 'apply', base);
const implementation = states.style;
checkout(implementation);
const raw = run('check', 'check', implementation);
const original = sha(raw);
const mechanical = portableReport(raw);
assert.equal(sha(raw), original);
assert.deepEqual(portableReport(mechanical), mechanical);
const inventory = (report) => report.evidence.graph.native.find(w => Object.hasOwn(w, 'files'));
assert.ok(inventory(raw).files.length > 1);
assert.deepEqual(inventory(mechanical), inventory(raw));
const css = read(cwd, 'apps/site/src/catalog.css');
assert.ok(css.includes('48rem'));

function review(label, report) {
  checkout(implementation);
  json(cwd, decisions + '/evidence.json', report);
  const evidence = commit(cwd, 'Store synthetic receipt for ' + label);
  const verdict = {
    role: 'independent conformance reviewer', reviewer: 'fixture-reviewer', verdict: 'conforms',
    reason: 'The synthetic public catalog retains its edition at the wider layout.',
    implementation, evidence, approval: base, reportSha256: sha(report),
    warnings: Object.fromEntries(report.verdict.warnings.map(id => [
      id, 'The fixture changes only the catalog CSS width. Existing code complexity is unchanged.'
    ])),
    modelValues: [{ pointer: '/catalogWidth', value: '48rem' }]
  };
  json(cwd, decisions + '/verdict.json', verdict);
  return commit(cwd, 'Review synthetic receipt for ' + label);
}
const verdict = review('style', mechanical);
run('readiness', 'accept-readiness', verdict);
json(cwd, decisions + '/acceptance.json', { role: 'maintainer', decision: 'accepted', verdict });
const acceptance = commit(cwd, 'Accept the synthetic catalog revision');
const path = 'architecture/model.json';
json(cwd, path, {
  ...JSON.parse(read(cwd, path)), catalogWidth: '48rem', approval: base, acceptance, verdict,
  reason: 'Display the public catalog in a wider column.'
});
const sync = commit(cwd, 'Synchronize the synthetic model');
json(cwd, 'openspec/changes/' + change + '/model-sync.json', { change, model: { commit: sync, path } });
const linked = commit(cwd, 'Link the model revision');
run('archive', 'archive', linked);
const spec = (...args) => execFileSync('openspec', args, {
  cwd, encoding: 'utf8', env: { ...process.env, OPENSPEC_TELEMETRY: '0' }
});
assert.equal(spec('--version').trim(), '2.2.0');
const { archive } = JSON.parse(spec('archive', change, '--yes', '--json'));
assert.equal(archive.specsUpdated, true);
assert.equal(archive.totals.added, 1);
const relocated = commit(cwd, 'Relocate the synthetic change and synchronize the specification');
spec('validate', 'catalog', '--type', 'spec', '--strict');
run('relocated', 'archive', relocated);
git(cwd, 'update-ref', 'refs/heads/replayed', relocated);

// Recompute each digest to exercise comparison against a fresh report, independently of the outer hash.
for (const [label, patch, expected] of [
  ['file', { files: inventory(raw).files.slice(1) }, 1],
  ['config', { config: 'site/other.json' }, 1],
  ['malformed', { files: ['../outside.astro'] }, 2]
]) {
  const altered = structuredClone(mechanical);
  Object.assign(inventory(altered), patch);
  assert.notEqual(sha(altered), sha(mechanical));
  const reviewCommit = review(label, altered);
  git(cwd, 'update-ref', 'refs/heads/control-' + label, reviewCommit);
  const result = run(label, 'accept-readiness', reviewCommit, expected);
  const { blockers, gaps } = result.evidence.conformance;
  // An unrelated missing adapter can also yield exit 2. Require the exact causes.
  assert.deepEqual(result.verdict.blocking, blockers.map(reason => 'APR-01:' + reason));
  assert.deepEqual(result.verdict.incomplete, gaps);
  if (expected === 1) {
    assert.deepEqual(blockers, ['Reviewed mechanical evidence differs from the submitted inputs or result']);
    assert.deepEqual(gaps, []);
  } else {
    assert.deepEqual(blockers, []);
    assert.equal(gaps.length, 1);
    assert.match(gaps[0], /^graph\.native\[\d+\]: Invalid Astro file path$/);
  }
}
checkout(relocated);
json(out, 'replay.json', {
  layout, base, implementation, installation, verdict, acceptance, sync, linked, relocated,
  receiptSha256: sha(mechanical), files: inventory(raw).files.length, archive: archive.archivedAs, stages
});
