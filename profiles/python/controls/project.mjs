import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

export const checker = resolve(process.argv[2]);
export const root = mkdtempSync('/private/tmp/ah-project-');
export const base = '03dbec6d50585a8bd01f811608983baa84efd5de';
export const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
git('clone', '-q', '-b', 'dev', join(checker, 'python/first-loan.bundle'), '.');
assert.equal(git('rev-parse', 'HEAD'), base);
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
export const read = path => readFileSync(join(root, path), 'utf8');
export function write(path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}
export function commit() {
  git('add', '.');
  // Independent child of the same trusted base for each synthetic control.
  return git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.org',
    'commit-tree', git('write-tree'), '-p', base, '-m', 'Synthetic control');
}
export function run(head = base, before = base, command = 'check') {
  const child = spawnSync(process.execPath, [join(checker, 'discovery/cli.mjs'), command,
    '--base', before, '--head', head, '--profile', 'greenfield-python@1', '--format', 'json'],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 << 20 });
  assert.equal(child.status, 2, child.stderr);
  const report = JSON.parse(child.stdout);
  assert.equal(report.verdict.exit, 2);
  return report;
}
