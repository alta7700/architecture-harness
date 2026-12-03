import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { join } from 'node:path';

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    checker: { type: 'string' }, project: { type: 'string' }, base: { type: 'string' },
    head: { type: 'string' }, change: { type: 'string' }
  } });
  const [stage] = positionals;
  if (positionals.length !== 1 || !['onboard', 'baseline', 'apply', 'check', 'accept-readiness', 'archive'].includes(stage))
    throw Error('Select onboard, baseline, apply, check, accept-readiness or archive');
  const cwd = realpathSync(values.project ?? '.');
  const checker = realpathSync(values.checker ?? process.env.HARNESS_CHECKER);
  const cli = join(checker, 'node_modules/architecture-harness/dist/driver/cli.js');
  const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: '1',
    HARNESS_GREENFIELD_TOOLS: join(checker, 'node_modules/architecture-harness-greenfield-tools') };
  function git(args) {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    if (result.error || result.status !== 0) throw Error('Cannot resolve project Git input: ' + args.join(' '));
    return result.stdout.trim();
  }
  function revision(value) {
    if (!/^[a-f0-9]{40}$/.test(value ?? '') || git(['cat-file', '-t', value]) !== 'commit')
      throw Error('A full project commit ID is required');
    return value;
  }
  const head = revision(values.head ?? git(['rev-parse', '--verify', 'HEAD']));
  let args;
  if (stage === 'onboard') {
    args = ['onboard', '--revision', head];
  } else {
    const base = revision(values.base);
    git(['merge-base', '--is-ancestor', base, head]);
    if (stage === 'baseline' && (base !== head || values.change)) throw Error('Baseline requires equal revisions and no change');
    const change = stage === 'baseline' ? null : values.change ?? git(['show', base + ':.architecture/active-change']);
    if (change !== null && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(change)) throw Error('Invalid project change ID');
    const adopted = JSON.parse(git(['show', base + ':.architecture/runner.json']));
    const installed = JSON.parse(readFileSync(join(checker, 'runner.json'), 'utf8'));
    if (!isDeepStrictEqual(adopted, installed)) throw Error('Installed distribution differs from the accepted project pin');
    const address = new URL(env.HARNESS_POSTGRES_URL ?? '');
    if (!['postgres:', 'postgresql:'].includes(address.protocol) || !/^\/[A-Za-z0-9_]+_test$/.test(address.pathname))
      throw Error('Select a disposable PostgreSQL database ending in _test');
    args = stage === 'baseline' || stage === 'check' ? ['check'] : ['gate', stage];
    args.push('--base', base, '--head', head);
    if (change) args.push('--change', change);
  }
  const result = spawnSync(process.execPath, [cli, ...args, '--format', 'json'], {
    cwd, env, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024
  });
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  const report = JSON.parse(result.stdout);
  const expected = stage === 'onboard' ? (report.gaps?.length ? 2 : 0) : report.verdict?.exit;
  if (![0, 1, 2].includes(expected) || result.status !== expected) throw Error('Runner exit differs from the report');
  process.stdout.write(result.stdout);
  process.exitCode = expected;
} catch (error) {
  process.stdout.write(JSON.stringify({ stage: 'preparation', verdict: { exit: 2, status: 'incomplete', diagnostic: error.message } }) + '\n');
  process.exitCode = 2;
}
