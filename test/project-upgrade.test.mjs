import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileAt, resolveBase } from '../profiles/greenfield/upgrade/project.mjs';
import { releases, verifyReleasePins, versionOf } from '../profiles/greenfield/upgrade/releases.mjs';
import { testConnection, validateSqlBaseline, verifyOwners } from '../profiles/greenfield/upgrade/schema.mjs';
import { assessObservers } from '../profiles/greenfield/upgrade/observers.mjs';

test('release selection binds both archives and their producer', () => {
  for (const [version, pin] of Object.entries(releases)) {
    const runner = {
      producer: { repository: 'alta7700/architecture-harness', revision: pin.producer },
      packageSha256: pin.driver,
      toolPackageSha256: pin.tools,
    };
    assert.equal(versionOf(runner), version);
    for (const field of ['packageSha256', 'toolPackageSha256']) {
      assert.throws(() => versionOf({ ...runner, [field]: '0'.repeat(64) }), /distribution/);
    }
    assert.throws(
      () => versionOf({ ...runner, producer: { ...runner.producer, repository: 'other' } }),
      /distribution/,
    );
  }
});

test('schema preparation accepts an explicitly disposable PostgreSQL URL', () => {
  for (const input of ['', 'postgresql://db/live', 'file:///local_test', 'postgresql://db/%2Ftest_test']) {
    assert.throws(() => testConnection(input), /disposable|dedicated/);
  }
  assert.equal(testConnection('postgresql://db/project_test').pathname, '/project_test');
  assert.throws(() => testConnection('postgresql://db/project_test?dbname=another'), /option/);
});

test('checks current and origin pins from Git without touching local dev or untracked files', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'harness-upgrade-test-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: project, encoding: 'utf8' },
    ).trim();
  const write = (name, value) => writeFileSync(join(project, '.architecture', name), JSON.stringify(value));
  const commit = () => {
    git('add', '.architecture');
    git('commit', '-qm', 'Fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'dev');
  mkdirSync(join(project, '.architecture'));
  const pin = releases['0.2.1'];
  const runner = {
    producer: { repository: 'alta7700/architecture-harness', revision: pin.producer },
    packageSha256: pin.driver,
    toolPackageSha256: pin.tools,
    installedSha256: 'sample',
  };
  const toolchain = { contentSha256: 'content', lockSha256: 'lock' };
  write('runner.json', runner);
  write('project.json', { runnerLock: '.architecture/runner-shrinkwrap.json', greenfield: { toolchain } });
  write('runner-shrinkwrap.json', {});
  symlinkSync('runner.json', join(project, '.architecture/link'));
  const origin = commit();
  write('adoption.json', { origin });
  const base = commit();
  writeFileSync(join(project, 'notes'), 'fixture');
  const status = git('status', '--porcelain');
  assert.equal(git('remote'), '');
  assert.deepEqual(resolveBase(project), { ref: 'refs/heads/dev', branch: 'dev', base });
  assert.throws(() => fileAt(project, base, '.architecture/link'), /regular/);
  const installed = { runner, toolchain, lock: Buffer.from('{}') };
  assert.deepEqual(verifyReleasePins(project, base, installed), { origin });
  assert.throws(
    () => verifyReleasePins(project, base, { ...installed, lock: Buffer.from('different') }),
    /lock/,
  );
  assert.equal(git('status', '--porcelain'), status);
  write('runner.json', { ...runner, installedSha256: 'unexpected' });
  assert.throws(() => verifyReleasePins(project, commit(), installed), /Runner differs/);
});

test('requires a complete original command inventory before observer verification', async () => {
  const inventory = { commands: [{ owner: 'Notes', operation: 'save' }] };
  const parse = () => {
    throw Error('Should never run on an unbound observer');
  };
  const result = await assessObservers(inventory, { commands: { 'Other.save': {} } }, parse);
  assert.equal(result.exit, 2);
  assert.deepEqual(
    result.observations.map((item) => item.reasons[0]),
    ['Missing transaction recipe', 'Unbound transaction recipe'],
  );
  assert.equal((await assessObservers(inventory, { commands: {} }, parse)).exit, 2);
});

test('rejects invalid SQL inputs before opening a database', () => {
  const path = 'db/001-initial.sql';
  const binding = { source: path, history: { table: 'public.versions', column: 'name' } };
  const ownership = {
    histories: [{ table: 'public.versions', columns: ['name'], rows: [{ name: '001-initial' }] }],
  };
  validateSqlBaseline([path], binding, ownership);
  assert.throws(() => validateSqlBaseline([], binding, ownership), /Missing adopted/);
  assert.throws(() => validateSqlBaseline([path, 'db/01-other.sql'], binding, ownership), /duplicate/);
  assert.throws(
    () => validateSqlBaseline([path, 'db/20261332235959000-other.sql'], binding, ownership),
    /timestamp/,
  );
  assert.throws(() => validateSqlBaseline([path, 'db/002-next.sql'], binding, ownership), /journal names/);
});

test('checks bound owners against the live table inventory in both directions', () => {
  const schema = { tables: [{ name: 'public.notes' }, { name: 'public.versions' }] };
  const ownership = {
    contexts: { Notes: {} },
    owners: { 'public.notes': ['Notes'] },
    histories: [{ table: 'public.versions' }],
  };
  verifyOwners(schema, ownership);
  assert.throws(() => verifyOwners(schema, { ...ownership, owners: {} }), /unique bound owner/);
  assert.throws(
    () => verifyOwners(schema, { ...ownership, owners: { ...ownership.owners, 'public.old': ['Notes'] } }),
    /missing from live schema/,
  );
});

test('source policy rejects a changed protected input even when the runner pins match', async (t) => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { verifyCurrent } = await import('../profiles/greenfield/upgrade/releases.mjs');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const readFixture = (path) => readFileSync(join(root, 'examples/library', path));
  const area = mkdtempSync(join(tmpdir(), 'harness-upgrade-policy-'));
  t.after(() => rmSync(area, { recursive: true, force: true }));
  const project = join(area, 'project');
  const checker = join(area, 'checker');
  mkdirSync(join(project, '.architecture'), { recursive: true });
  mkdirSync(join(checker, 'node_modules'), { recursive: true });
  symlinkSync(root, join(checker, 'node_modules/architecture-harness'), 'dir');
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: project, encoding: 'utf8' },
    ).trim();
  const commit = () => {
    git('add', '.');
    git('commit', '-qm', 'Fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'dev');
  const runner = JSON.parse(readFixture('.architecture/runner.json'));
  const policy = JSON.parse(readFixture('.architecture/project.json'));
  const installed = {
    runner,
    checker,
    toolchain: policy.greenfield.toolchain,
    lock: readFixture(policy.runnerLock),
  };
  for (const path of [
    '.architecture/runner.json',
    '.architecture/project.json',
    policy.runnerLock,
    policy.greenfield.ownership,
    'package.json',
    'package-lock.json',
  ]) {
    writeFileSync(join(project, path), readFixture(path));
  }
  const origin = commit();
  const adoption = {
    origin,
    id: 'test',
    reviewer: 'reviewer',
    maintainer: 'owner',
    hard: [],
    exceptions: [],
    deltas: [],
  };
  writeFileSync(join(project, '.architecture/adoption.json'), JSON.stringify(adoption));
  writeFileSync(join(project, policy.greenfield.ownership), '{}');
  assert.throws(
    () => verifyCurrent(project, commit(), installed),
    /Base does not match adopted origin for .architecture\/ownership.json/,
  );
});
