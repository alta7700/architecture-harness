// The only approvals created here belong to a disposable, synthetic project history.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, git, commit, json, put, read, sha } from '../../../scripts/history.mjs';
import { checkRenamedProject } from './library-profile/renamed.mjs';
import { libraryPolicy } from './library-profile/project.mjs';

const temp = mkdtempSync(join(tmpdir(), 'harness-profile-install-'));
const out = resolve(process.env.HARNESS_ARTIFACTS ?? join(root, 'artifacts/greenfield'));
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const npm = (cwd, args) => execFileSync('npm', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const app = join(temp, 'app'),
  consumer = join(temp, 'consumer'),
  tools = 'architecture-harness-greenfield-tools';
mkdirSync(out, { recursive: true });
mkdirSync(consumer);
function pack(directory) {
  const packed = JSON.parse(npm(directory, ['pack', '--json', '--pack-destination', out]));
  return join(out, packed[0].filename);
}
try {
  const core = pack(root),
    profile = pack(join(root, 'profiles/greenfield/toolchain'));
  const archives = [core, profile],
    expected = archives.map(hash);
  npm(consumer, [
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--install-strategy=nested',
    ...archives
  ]);
  assert.deepEqual(archives.map(hash), expected);
  const pkg = join(consumer, 'node_modules', 'architecture-harness');
  const toolDir = join(consumer, 'node_modules', tools);
  const { portableReport } = await import(pathToFileURL(join(pkg, 'dist/driver/lifecycle.js')));
  const { installedRunner } = await import(pathToFileURL(join(pkg, 'dist/driver/installation.js')));
  const { greenfieldToolchain } = await import(pathToFileURL(join(pkg, 'dist/driver/greenfield.js')));
  const release = {
    producer: { repository: 'alta7700/architecture-harness', revision: git(root, 'rev-parse', 'HEAD') },
    packageSha256: expected[0],
    toolPackageSha256: expected[1],
    installedSha256: installedRunner()
  };
  // The actual producer check runs against a clean CI checkout. Local work in progress is labelled.
  if (
    git(
      root,
      'status',
      '--porcelain',
      '--',
      'src',
      'profiles/greenfield/toolchain',
      'package.json',
      'npm-shrinkwrap.json'
    )
  )
    release.workingCopy = true;
  json(out, 'distribution.json', release);
  git(
    temp,
    'clone',
    '-q',
    '-b',
    'application-acceptance',
    join(root, 'examples/library-history/library.bundle'),
    app
  );
  assert.equal(git(app, 'rev-parse', 'HEAD'), '175dc1d585470acc6736734584fd3f2db0eb201a');
  const bindings = join(root, 'profiles/greenfield/test/library-profile');
  for (const name of ['ownership', 'contracts', 'uow', 'transaction-probes'])
    cpSync(join(bindings, name + '.json'), join(app, '.architecture', name + '.json'));
  const ownershipPath = '.architecture/ownership.json';
  const binding = JSON.parse(read(app, ownershipPath));
  binding.databaseSchema = {
    version: 1,
    schemaSha256: '62d2ce79419d9e22cdbb5fcc734fa74db4d9fbf1df5736d29faef019c38d1269',
    businessSchemaSha256: '543e5477dfc4064cbe7238e98f12d10c3996c8628d473a9e8e8cbc97d0ed9a0b'
  };
  json(app, ownershipPath, binding);
  cpSync(join(root, 'examples/library/.architecture/migrations.json'), join(app, '.architecture/migrations.json'));
  cpSync(join(pkg, 'npm-shrinkwrap.json'), join(app, '.architecture/runner-shrinkwrap.json'));
  json(app, '.architecture/runner.json', release);
  json(app, '.architecture/project.json', libraryPolicy(greenfieldToolchain(toolDir)));
  const origin = commit(app, 'Bind the synthetic profile test project');
  function run(name, args, exit, environment = {}) {
    const r = spawnSync(process.execPath, [join(pkg, 'dist/driver/cli.js'), ...args, '--format', 'json'], {
      cwd: app,
      env: { ...process.env, HARNESS_GREENFIELD_TOOLS: toolDir, ...environment },
      encoding: 'utf8',
      timeout: 850000,
      maxBuffer: 32 * 1024 * 1024
    });
    if (r.error) throw r.error;
    writeFileSync(join(out, name + '.json'), r.stdout);
    writeFileSync(join(out, name + '.stderr'), r.stderr);
    const report = JSON.parse(r.stdout);
    console.log(name, r.status, JSON.stringify(report.verdict));
    assert.equal(r.status, report.verdict.exit);
    assert.equal(r.status, exit, name + ' ' + JSON.stringify(report.verdict));
    return report;
  }
  run('before-adoption', ['check', '--base', origin, '--head', origin], 2);
  json(app, '.architecture/adoption.json', {
    origin,
    id: 'fixture-onboarding',
    maintainer: 'fixture-maintainer',
    reviewer: 'fixture-reviewer',
    deltas: [],
    exceptions: [],
    hard: []
  });
  const base = commit(app, 'Record the synthetic fixture adoption');
  const report = run('installed-baseline', ['check', '--base', base, '--head', base], 0);
  assert.equal(report.adapterResults.length, report.required.length);
  for (const rule of ['OWN-01', 'UOW-01', 'EVD-01', 'APR-01', 'DEP-01', 'BUD-01'])
    assert.ok(report.required.some((r) => r.rule === rule));
  const change = 'label-library-desk',
    dir = 'openspec/changes/' + change,
    decisions = 'architecture/decisions/' + change;
  const delta = 'specs/library-desk/spec.md',
    selector = delta + '#Requirement: Label the desk';
  const requirement =
    '### Requirement: Label the desk\nThe desk SHALL display Library desk as its header.\n\n' +
    '#### Scenario: Open the desk\n- **WHEN** a reader opens the desk\n- **THEN** the header reads Library desk.\n';
  put(app, 'openspec/config.yaml', 'schema: spec-driven\n');
  const obligations = {
    change,
    acceptedApplication: 'a617fd9b920a1b71bd33f2aeed3773142e9bf390',
    obligations: [{ id: 'desk-label', version: 1, selectors: [selector] }]
  };
  json(app, dir + '/obligations.json', obligations);
  put(app, dir + '/' + delta, '# Desk label\n\n## ADDED Requirements\n\n' + requirement);
  const design = commit(app, 'Specify the synthetic desk label');
  json(app, decisions + '/design-review.json', {
    role: 'independent reviewer',
    verdict: 'approved',
    designCommit: design
  });
  const reviewed = commit(app, 'Record the synthetic independent design review');
  const approvalPath = decisions + '/approval.json';
  json(app, approvalPath, {
    change,
    authority: 'maintainer',
    decision: 'approved',
    designCommit: design,
    independentReview: { commit: reviewed, path: decisions + '/design-review.json' },
    inventory: {
      commit: design,
      path: dir + '/obligations.json',
      sha256: hash(join(app, dir, 'obligations.json'))
    },
    obligations: [{ id: 'desk-label', version: 1 }]
  });
  const approval = commit(app, 'Approve the desk label in this test history');
  const args = (at, gate) => [
    ...(gate ? ['gate', gate] : ['check']),
    '--base',
    approval,
    '--head',
    at,
    '--change',
    change
  ];
  run('gate-apply', args(approval, 'apply'), 0);
  const page = 'apps/web/src/main.tsx';
  put(app, page, read(app, page).replace('>Библиотека</span>', '>Library desk</span>'));
  const impl = commit(app, 'Display the reviewed desk label');
  const mechanical = portableReport(run('feature-check', args(impl), 0));
  json(app, decisions + '/evidence.json', mechanical);
  const observed = commit(app, 'Record the output for the exact fixture implementation');
  json(app, decisions + '/verdict.json', {
    role: 'independent conformance reviewer',
    verdict: 'conforms',
    implementation: impl,
    evidence: observed,
    reportSha256: sha(mechanical),
    approval,
    warnings: Object.fromEntries(
      mechanical.verdict.warnings.map((w) => [
        w,
        'The existing React complexity warning is outside this text edit.'
      ])
    ),
    modelValues: [{ pointer: '/deskLabel', value: 'Library desk' }]
  });
  const reviewedImpl = commit(app, 'Independently review evidence in the fixture');
  run('gate-accept-readiness', args(reviewedImpl, 'accept-readiness'), 0);
  put(app, page, read(app, page).replace('>Library desk</span>', '>New desk</span>'));
  const stale = commit(app, 'Change the implementation after its review');
  run('stale-review', args(stale, 'accept-readiness'), 1);
  git(app, 'switch', '--quiet', '--detach', reviewedImpl);
  json(app, decisions + '/acceptance.json', {
    role: 'maintainer',
    decision: 'accepted',
    verdict: reviewedImpl
  });
  const accepted = commit(app, 'Record the synthetic acceptance');
  const archived = 'openspec/changes/archive/2026-01-15-' + change;
  let archiveRun = 0;
  assert.equal(execFileSync('openspec', ['--version'], { encoding: 'utf8' }).trim(), '2.2.0');
  function relocate() {
    const { archive } = JSON.parse(
      execFileSync('openspec', ['archive', change, '--yes', '--json'], { cwd: app, encoding: 'utf8' })
    );
    assert.equal(archive.specsUpdated, true);
    assert.deepEqual(archive.totals, { added: 1, modified: 0, removed: 0, renamed: 0 });
    json(out, 'native-archive-' + ++archiveRun + '.json', {
      change,
      archivedAs: archive.archivedAs,
      totals: archive.totals,
      specsUpdated: archive.specsUpdated
    });
    // Only the date in this synthetic Git history is fixed for reproducibility.
    const dated = 'openspec/changes/archive/' + archive.archivedAs;
    if (dated !== archived) renameSync(join(app, dated), join(app, archived));
    return commit(app, 'Relocate the synthetic change and synchronize its canonical requirement');
  }
  run('archive-without-model', args(relocate(), 'archive'), 2);
  git(app, 'switch', '--quiet', '--detach', accepted);
  const modelPath = 'architecture/model.json';
  json(app, modelPath, {
    ...JSON.parse(read(app, modelPath)),
    deskLabel: 'Library desk',
    reason: 'Identify the library desk',
    approval,
    verdict: reviewedImpl,
    acceptance: accepted
  });
  const synced = commit(app, 'Synchronize the accepted fixture guarantees');
  json(app, dir + '/model-sync.json', { change, model: { commit: synced, path: modelPath } });
  const linked = commit(app, 'Record the immutable model locator');
  run('gate-archive', args(linked, 'archive'), 0);
  json(app, modelPath, { ...JSON.parse(read(app, modelPath)), deskLabel: 'Obsolete label' });
  const staleModel = commit(app, 'Revert the accepted guarantee after the model locator');
  run('archive-stale-model', args(staleModel, 'archive'), 1);
  git(app, 'switch', '--quiet', '--detach', linked);
  run('archive-resolved', args(relocate(), 'archive'), 0);
  git(app, 'switch', '--quiet', '--detach', approval);
  const projectFile = '.architecture/project.json';
  const candidatePolicy = JSON.parse(read(app, projectFile));
  candidatePolicy.greenfield.toolchain.contentSha256 = '0'.repeat(64);
  candidatePolicy.roots.pop();
  json(app, projectFile, candidatePolicy);
  const manifest = JSON.parse(read(app, 'package.json'));
  manifest.scripts.contracts = 'echo replaced';
  json(app, 'package.json', manifest);
  const altered = commit(app, 'Attempt unapproved tooling, script and scope changes in the fixture');
  const drift = run('policy-drift', args(altered), 2);
  for (const p of [projectFile, 'package.json']) assert.ok(drift.verdict.blocking.includes('GOV-01:' + p));
  assert.ok(drift.verdict.incomplete.some((reason) => reason.includes('authorized project policy')));
  for (const runtime of ['transactions', 'contracts', 'graph']) assert.equal(drift.evidence[runtime], undefined);
  git(app, 'switch', '--quiet', '--detach', approval);
  const rule = 'apps/api/src/modules/storage/domain/shelf.ts';
  put(app, rule, "import '../infrastructure/postgres-shelf.ts';\n" + read(app, rule));
  const direction = commit(app, 'Import a SQL adapter from a domain rule in the fixture');
  assert.ok(
    run('domain-adapter', args(direction), 1).verdict.blocking.some((id) => id.startsWith('DEP-01:layer:'))
  );
  checkRenamedProject(app, base, run);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
