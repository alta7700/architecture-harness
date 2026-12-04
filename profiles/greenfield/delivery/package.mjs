// The deployment job receives finished bytes from a clean build of the exact source.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, realpathSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { git, requireThat as must, sha } from './policy.mjs';

const [repo, source, file] = process.argv.slice(2);
const project = realpathSync(repo);
const output = resolve(file);
const work = mkdtempSync(join(tmpdir(), 'harness-build-'));
const cwd = join(work, 'checkout'),
  out = join(work, 'artifact');
try {
  mkdirSync(cwd);
  mkdirSync(out);
  git(cwd, ['init', '--quiet']);
  git(cwd, ['fetch', '--quiet', '--no-tags', project, sha(source)]);
  git(cwd, ['checkout', '--quiet', '--detach', 'FETCH_HEAD']);
  must(
    git(cwd, ['rev-parse', 'HEAD^{tree}']) === git(project, ['rev-parse', source + '^{tree}']),
    'Build checkout differs from candidate'
  );
  const env = {
    PATH: process.env.PATH,
    HOME: work,
    CI: 'true',
    HARNESS_RELEASE_DIR: out,
    HARNESS_SOURCE: source,
    npm_config_cache: process.env.npm_config_cache,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null'
  };
  const run = (name, args) => execFileSync(name, args, { cwd, env, stdio: 'inherit' });
  run('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund']);
  run('npm', ['run', 'delivery:build']);
  must(readdirSync(out).length, 'delivery:build produced no artifact');
  run('tar', ['-cf', output, '-C', out, '.']);
} finally {
  rmSync(work, { force: true, recursive: true });
}
