import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function command(program, args, { cwd, env = process.env, input } = {}) {
  const result = spawnSync(program, args, { cwd, env, input, maxBuffer: 128 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    // Arguments and subprocess diagnostics can contain connection URLs or credentials.
    throw Error(program + ' ' + args[0] + ' failed (' + (result.status ?? result.error?.code) + ')');
  }
  return result.stdout;
}

export function git(project, args, options = {}) {
  return command('git', ['--no-replace-objects', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: project,
    ...options,
  });
}
export function rev(project, ref) {
  return git(project, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'])
    .toString()
    .trim();
}
export function regularPath(path) {
  if (
    typeof path !== 'string' ||
    path.length > 1024 ||
    !/^[\w.\-/]+$/.test(path) ||
    path.split('/').some((part) => !part || ['.', '..', '.git'].includes(part.toLowerCase()))
  ) {
    throw Error('Invalid project path');
  }
  return path;
}
export function fileAt(project, sha, path) {
  const entry = git(project, ['ls-tree', '-z', sha, '--', regularPath(path)]).toString();
  const match = /^(100644|100755) blob ([a-f0-9]{40})\t([^\0]+)\0$/.exec(entry);
  if (!match || match[3] !== path) throw Error('Expected a regular tracked file at ' + path);
  return { mode: match[1], bytes: git(project, ['cat-file', 'blob', match[2]]) };
}
export function jsonAt(project, sha, path) {
  return JSON.parse(fileAt(project, sha, path).bytes);
}

export function resolveBase(project, name) {
  let branch = name;
  if (!branch) {
    const current = git(project, ['symbolic-ref', '--short', 'HEAD']).toString().trim();
    const remoteHead = git(project, ['for-each-ref', '--format=%(symref)', 'refs/remotes/origin/HEAD'])
      .toString()
      .trim();
    const target = remoteHead.startsWith('refs/remotes/origin/')
      ? remoteHead.slice('refs/remotes/origin/'.length)
      : undefined;
    const locals = git(project, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'])
      .toString()
      .trim()
      .split('\n');
    const ordinary = locals.filter((n) => !n.startsWith('harness/upgrade/'));
    if (target && locals.includes(target)) branch = target;
    else if (current === 'dev') branch = current;
    else if (ordinary.length === 1) branch = ordinary[0];
    else throw Error('Ambiguous local target; select the project branch with --base');
  }
  if (!branch || branch.startsWith('-')) throw Error('Select a local target with --base');
  git(project, ['check-ref-format', 'refs/heads/' + branch]);
  const ref = 'refs/heads/' + branch;
  return { ref, branch, base: rev(project, ref) };
}

export function same(actual, expected, message) {
  if (!isDeepStrictEqual(actual, expected)) throw Error(message);
}
