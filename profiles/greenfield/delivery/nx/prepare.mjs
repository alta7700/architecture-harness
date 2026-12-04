import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = 'dee9f806b678cadf68465ccc08edc81aa3ab995a';
const bundle = fileURLToPath(new URL('../../../../examples/library-history/library.bundle', import.meta.url));
assert.equal(
  createHash('sha256').update(readFileSync(bundle)).digest('hex'),
  '06149fd648505877b921356a816122574061c92753aa191bd0d7fa7e8626a9c1'
);
assert.equal(process.argv.length, 3, 'Supply a new consumer directory');
const project = resolve(process.argv[2]);
assert(!existsSync(project), 'Consumer directory must be new');
execFileSync('git', ['clone', '--quiet', '--branch', 'feature/move-copy-between-shelves', bundle, project]);
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Delivery rehearsal',
  GIT_COMMITTER_NAME: 'Delivery rehearsal',
  GIT_AUTHOR_EMAIL: 'rehearsal@example.invalid',
  GIT_COMMITTER_EMAIL: 'rehearsal@example.invalid',
  GIT_AUTHOR_DATE: '2026-12-04T00:00:00Z',
  GIT_COMMITTER_DATE: '2026-12-04T00:00:00Z'
};
const git = (...args) =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Delivery rehearsal',
      '-c',
      'user.email=rehearsal@example.invalid',
      '-c',
      'commit.gpgSign=false',
      ...args
    ],
    { cwd: project, env, encoding: 'utf8' }
  ).trim();
assert.equal(git('rev-parse', 'HEAD'), source);
git('switch', '--quiet', '-c', 'dev');
cpSync(fileURLToPath(new URL('./overlay/', import.meta.url)), project, { recursive: true });
git(
  'add',
  '--',
  '.architecture/nx-tasks.json',
  'nx.json',
  'project.json',
  'package.json',
  'package-lock.json'
);
git('commit', '--quiet', '-m', 'Configure Nx application verification for the accepted library');
console.log(JSON.stringify({ project, source, base: git('rev-parse', 'HEAD') }));
