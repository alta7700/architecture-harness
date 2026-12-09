import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileAt, resolveBase } from '../profiles/greenfield/upgrade/project.mjs';
import { releases, verifyCurrent, versionOf } from '../profiles/greenfield/upgrade/releases.mjs';
import { testConnection } from '../profiles/greenfield/upgrade/schema.mjs';

test('release selection binds both archives and their producer', () => {
  for (const [version, pin] of Object.entries(releases)) {
    const runner = { producer: { repository: 'alta7700/architecture-harness', revision: pin.producer },
      packageSha256: pin.driver, toolPackageSha256: pin.tools };
    assert.equal(versionOf(runner), version);
    for (const field of ['packageSha256', 'toolPackageSha256']) {
      assert.throws(() => versionOf({ ...runner, [field]: '0'.repeat(64) }), /distribution/);
    }
    assert.throws(() => versionOf({ ...runner, producer: { ...runner.producer, repository: 'other' } }), /distribution/);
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
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', ...args], { cwd: project, encoding: 'utf8' }).trim();
  const write = (name, value) => writeFileSync(join(project, '.architecture', name), JSON.stringify(value));
  const commit = () => { git('add', '.architecture'); git('commit', '-qm', 'Fixture'); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'dev');
  mkdirSync(join(project, '.architecture'));
  const pin = releases['0.2.1'];
  const runner = { producer: { repository: 'alta7700/architecture-harness', revision: pin.producer },
    packageSha256: pin.driver, toolPackageSha256: pin.tools, installedSha256: 'sample' };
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
  assert.deepEqual(verifyCurrent(project, base, installed), { origin });
  assert.throws(() => verifyCurrent(project, base, { ...installed, lock: Buffer.from('different') }), /lock/);
  assert.equal(git('status', '--porcelain'), status);
  write('runner.json', { ...runner, installedSha256: 'unexpected' });
  assert.throws(() => verifyCurrent(project, commit(), installed), /Runner differs/);
});
