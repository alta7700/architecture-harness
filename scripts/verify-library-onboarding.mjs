import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commit, git, json, put, read, root } from './history.mjs';

// The accepted checker and the proposed library settings live in separate Git histories.
const producer = '7cf05a25588643a894a562ae9a52cb348cf24f7f';
const candidate = 'c34633e64297e15098756adfcca6b8c1a48ff4e2';
const distribution = [
  ['architecture-harness-0.1.0.tgz', '74920ab013efd746f7c22e5cd2b248d0da5e127f87a3c616fa1b8bad44d3d7d9'],
  ['architecture-harness-greenfield-tools-0.1.0.tgz', '1cbecb5bf9583f2294f47555968b5994efa63db0afaae914979d6bdaffba8fdc']
];
const change = 'move-copy-between-shelves';
const [archives, evidence] = process.argv.slice(2).map(p => resolve(p));
if (!archives || !evidence || !process.env.HARNESS_POSTGRES_URL)
  throw Error('Supply an archive directory, an evidence directory and HARNESS_POSTGRES_URL for a migrated test database');
mkdirSync(evidence, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'library-onboarding-'));
const app = join(temp, 'library');
const consumer = join(temp, 'checker');
const tools = join(consumer, 'node_modules/architecture-harness-greenfield-tools');
const cli = join(consumer, 'node_modules/architecture-harness/dist/driver/cli.js');
const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');
function run(name, args, expected) {
  const result = spawnSync(process.execPath, [cli, ...args, '--format', 'json'], {
    cwd: app, encoding: 'utf8', env: { ...process.env, HARNESS_GREENFIELD_TOOLS: tools },
    timeout: 850000, maxBuffer: 32 * 1024 * 1024
  });
  if (result.error) throw result.error;
  writeFileSync(join(evidence, name + '.json'), result.stdout);
  writeFileSync(join(evidence, name + '.stderr'), result.stderr);
  const report = JSON.parse(result.stdout);
  console.log(name, result.status, report.verdict ?? report.gaps);
  assert.equal(result.status, expected);
  if (report.verdict) assert.equal(report.verdict.exit, expected);
  return report;
}
try {
  const history = join(root, 'examples/library-history');
  const bundle = join(history, 'library.bundle');
  assert.equal(sha256(bundle), read(history, 'library.bundle.sha256').split(' ')[0]);
  git(temp, 'clone', '-q', '-b', 'profile-onboarding', bundle, app);
  assert.equal(git(app, 'rev-parse', 'HEAD'), candidate);
  assert.equal(existsSync(join(app, '.architecture/adoption.json')), false);
  const pin = JSON.parse(read(app, '.architecture/runner.json'));
  assert.deepEqual(pin.producer, { repository: 'alta7700/architecture-harness', revision: producer });
  assert.deepEqual([pin.packageSha256, pin.toolPackageSha256], distribution.map(([, hash]) => hash));
  const packages = distribution.map(([name, hash]) => {
    const file = join(archives, name);
    assert.equal(sha256(file), hash);
    return file;
  });
  mkdirSync(consumer);
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--install-strategy=nested', ...packages], {
    cwd: consumer, stdio: 'inherit'
  });
  const discovered = run('workspaces', ['onboard', '--revision', candidate], 0);
  assert.deepEqual(discovered.gaps, []);
  const gate = (base, head) => ['gate', 'apply', '--base', base, '--head', head, '--change', change];
  const pending = run('before-owner-decision', gate(candidate, candidate), 2);
  assert.ok(pending.verdict.incomplete.includes('Missing regular committed file: .architecture/adoption.json'));

  // Only this disposable clone receives a synthetic decision. The bundle stays at the proposal.
  json(app, '.architecture/adoption.json', {
    origin: candidate, id: 'disposable-onboarding-preview', reviewer: 'fixture-reviewer',
    maintainer: 'fixture-owner', deltas: [], exceptions: [], hard: []
  });
  const preview = commit(app, 'Rehearse project adoption in a disposable clone');
  const baseline = run('preview-baseline', ['check', '--base', preview, '--head', preview], 0);
  assert.deepEqual([...new Set(baseline.required.map(row => row.rule))].sort(),
    ['APR-01', 'BUD-01', 'DEP-01', 'EVD-01', 'OWN-01', 'UOW-01']);
  const ready = run('preview-apply', gate(preview, preview), 0);
  assert.equal(new Set(ready.evidence.lifecycle.checked.map(row => row.id)).size, 5);

  const routes = 'apps/api/src/modules/storage/presentation/http/routes.ts';
  put(app, routes, "import '../../infrastructure/postgres-shelf.ts';\n" + read(app, routes));
  const crossing = commit(app, 'Exercise a presentation import of a private repository');
  const layer = run('presentation-to-repository', gate(preview, crossing), 1);
  assert.ok(layer.verdict.blocking.some(id => id.startsWith('DEP-01:layer:') && id.includes(routes)));

  git(app, 'switch', '-q', '--detach', preview);
  const repository = 'apps/api/src/modules/catalog/infrastructure/postgres-catalog.ts';
  put(app, repository, "import '../../../infrastructure/postgres/pool.ts';\n" + read(app, repository));
  const poolImport = commit(app, 'Exercise a repository import of the process-owned pool factory');
  const pool = run('repository-to-pool', gate(preview, poolImport), 1);
  assert.ok(pool.verdict.blocking.some(id => id.startsWith('DEP-01:layer:') && id.includes(repository)));

  git(app, 'switch', '-q', '--detach', preview);
  const policyFile = '.architecture/project.json';
  const policy = JSON.parse(read(app, policyFile));
  policy.roots.pop();
  policy.greenfield.toolchain.contentSha256 = '0'.repeat(64);
  json(app, policyFile, policy);
  const manifest = JSON.parse(read(app, 'package.json'));
  manifest.scripts.contracts = 'echo replaced';
  json(app, 'package.json', manifest);
  const drift = commit(app, 'Exercise unapproved coverage, tool and project script edits');
  const protectedInputs = run('unapproved-policy-edits', gate(preview, drift), 1);
  for (const file of [policyFile, 'package.json'])
    assert.ok(protectedInputs.verdict.blocking.includes('GOV-01:' + file));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
