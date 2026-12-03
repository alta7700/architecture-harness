import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const shop = join(root, 'test/fixtures/shop');
export const read = (dir, file) => readFileSync(join(dir, file), 'utf8');
export function put(dir, file, text) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}
export const json = (dir, file, value) => put(dir, file, JSON.stringify(value, null, 2) + '\n');
export const sha = (value) =>
  createHash('sha256')
    .update(
      JSON.stringify(value, (_, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, v[k]])
            )
          : v
      )
    )
    .digest('hex');
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'Fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null'
};
export const git = (dir, ...args) =>
  execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.filemode=false', ...args], {
    cwd: dir,
    env,
    encoding: 'utf8'
  }).trim();
export function commit(dir, message) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', message, '--allow-empty');
  return git(dir, 'rev-parse', 'HEAD');
}
export function history(
  dir,
  { self = false, policyEdit = () => {}, configEdit = () => {}, decisions = () => ({}) } = {}
) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '--object-format=sha1', '-qb', 'pilot');
  const src = self ? root : shop;
  for (const name of self
    ? ['src', 'package.json', 'tsconfig.json']
    : ['app', 'modules', 'behavior.test.mjs', 'package.json', 'tsconfig.json'])
    cpSync(join(src, name), join(dir, name), { recursive: true });
  const lockFile = self ? 'npm-shrinkwrap.json' : '.architecture/runner-shrinkwrap.json';
  put(dir, lockFile, read(root, 'npm-shrinkwrap.json'));
  const policy = JSON.parse(read(src, self ? '.architecture/project.json' : 'project.json'));
  const config = JSON.parse(read(dir, 'tsconfig.json'));
  policyEdit(policy);
  configEdit(config);
  json(dir, '.architecture/project.json', policy);
  json(dir, 'tsconfig.json', config);
  const origin = commit(dir, 'Proposed fixture inputs');
  const approval = { id: 'fixture-adoption', reviewer: 'fixture-reviewer', maintainer: 'fixture-owner' };
  json(dir, '.architecture/adoption.json', {
    ...approval,
    origin,
    deltas: [],
    exceptions: [],
    hard: [],
    ...decisions(policy, approval)
  });
  const base = commit(dir, 'Adopt reviewed fixture inputs');
  return { dir, base, origin, policy };
}
export function check(binary, dir, base, head, change = 'pilot') {
  const args = ['check', '--base', base, '--head', head, '--format', 'json'];
  if (change) args.push('--change', change);
  const run = spawnSync(binary, args, { cwd: dir, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024 });
  if (run.error) throw run.error;
  const report = JSON.parse(run.stdout);
  if (run.status !== report.verdict.exit) throw Error('Process/report mismatch: ' + run.status);
  return { report, exit: run.status, stderr: run.stderr };
}

export const publicTypes =
  "import type {Label,Line as StockLine} from '../warehouse/public.ts';\nexport type Printed = [Label,StockLine];\n";
export const direct =
  "import {reserve} from '../warehouse/public.ts';\nexport const directCall = () => reserve([],new Map());\n";
export function ordinary(dir, name) {
  const h = history(dir);
  if (name === 'clean') return { ...h, head: h.base };
  if (!['violation', 'incomplete'].includes(name)) throw Error('Unknown fixture control');
  const file = 'modules/orders/public.ts';
  const edit =
    name === 'violation' ? publicTypes + direct : 'export const load=(path:string)=>import(path);\n';
  put(dir, file, edit + read(dir, file));
  return { ...h, head: commit(dir, name) };
}
