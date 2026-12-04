import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
const root = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2]);
mkdirSync(out);
const api = join(root, '../release.mjs');
const service = spawn(
  process.execPath,
  [join(root, 'service.mjs'), join(out, 'release.sqlite'), join(out, 'url'), '--controller-fixture'],
  { stdio: 'inherit' }
);
const results = [];
const baseEnv = {
  ...process.env,
  HARNESS_RELEASE_ACTOR: 'fixture-owner',
  HARNESS_RELEASE_OWNERS: 'fixture-owner',
  HARNESS_DEPLOY_PROVIDER: join(root, 'adapter.mjs'),
  GIT_AUTHOR_NAME: 'Release fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'Release fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid'
};
const project = join(out, 'project'),
  remote = join(out, 'origin.git');
const jsonFile = (name, data) => {
  const path = join(out, name);
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
  return path;
};
const git = (...args) => execFileSync('git', args, { cwd: project, env: baseEnv, encoding: 'utf8' }).trim();
const commit = (message) => {
  git('add', '.');
  git('commit', '--quiet', '-m', message);
  return git('rev-parse', 'HEAD');
};
function call(action, args, expected = 0, label = action, extra = {}) {
  const cmd = [
    api,
    action,
    '--project',
    project,
    ...Object.entries(args).flatMap(([k, val]) => ['--' + k, val])
  ];
  const r = spawnSync(process.execPath, cmd, { encoding: 'utf8', env: { ...baseEnv, ...extra } });
  assert.equal(r.status, expected, label + ' ' + r.stderr);
  const data = r.status ? { reason: r.stderr.trim() } : JSON.parse(r.stdout);
  results.push({ label, exit: r.status, result: data });
  return data;
}
function feature(branch, base, id) {
  git('switch', '--quiet', '-c', branch, base);
  writeFileSync(join(project, id + '.txt'), id);
  return commit('Add ' + id);
}
function revision() {
  return git('rev-parse', 'HEAD');
}
const settings = (mode) => ({ schemaVersion: 1, taskRunner: 'nx', releaseMode: mode });
function adopt(mode) {
  writeFileSync(join(project, '.architecture/delivery.json'), JSON.stringify(settings(mode)));
  const origin = commit('Review ' + mode + ' settings');
  writeFileSync(
    join(project, '.architecture/adoption.json'),
    JSON.stringify({
      id: 'trial-' + mode,
      origin,
      maintainer: 'fixture-owner',
      reviewer: 'fixture-reviewer',
      deltas: [],
      exceptions: [],
      hard: []
    })
  );
  return commit('Adopt ' + mode + ' settings');
}
function certify(ref, source, features, tag = '') {
  const { applicationBase, baseline, mode, policy } = call('baseline', { ref, source });
  const tree = git('rev-parse', source + '^{tree}');
  // Test the controller boundary in isolation. The composition and Nx rehearsals exercise the producers;
  // the integrated replay supplies their actual reports to this same controller.
  const composition = jsonFile('composition.json', {
    source,
    tree,
    features,
    mode,
    baseline,
    policy,
    eligibleForProduction: true,
    verdict: { exit: 0 }
  });
  const application = jsonFile('application.json', {
    base: applicationBase,
    head: source,
    tree,
    verdict: { exit: 0 }
  });
  const actual = git('ls-tree', '--name-only', source)
    .split('\n')
    .filter((n) => n.endsWith('.txt'))
    .map((n) => n.slice(0, -4));
  const artifact = jsonFile('artifact.json', { source, features: actual, tag });
  return call('register', { ref, application, composition, artifact });
}
function grant(id, baseline, features, key) {
  return call('authorize', { intent: jsonFile('intent.json', { id, baseline, features, candidate: key }) });
}
const deploy = (c, target, expected = 0, grant) =>
  call('deploy', { candidate: c.key, target, ...(grant ? { grant } : {}) }, expected);
async function fault(target, kind) {
  const r = await fetch(baseEnv.HARNESS_TRIAL_URL + '/control/fault', {
    method: 'POST',
    body: JSON.stringify({ target, kind })
  });
  assert(r.ok);
}
async function live(target) {
  return (await fetch(baseEnv.HARNESS_TRIAL_URL + '/' + target + '/features')).json();
}
try {
  while (!existsSync(join(out, 'url'))) {
    assert.equal(service.exitCode, null);
    await delay(25);
  }
  baseEnv.HARNESS_TRIAL_URL = readFileSync(join(out, 'url'), 'utf8');
  mkdirSync(project);
  git('init', '--bare', '--quiet', remote);
  git('init', '--quiet', '-b', 'dev');
  git('remote', 'add', 'origin', remote);
  mkdirSync(join(project, '.architecture'));
  writeFileSync(
    join(project, '.architecture/project.json'),
    JSON.stringify({ greenfield: { protectedInputs: ['.architecture/delivery.json'] } })
  );
  const seed = adopt('simple');
  git('push', '--quiet', 'origin', 'dev');
  call('adopt', { policy: seed, baseline: seed });
  const first = certify('dev', seed, []);
  await fault('dev', 'migration');
  deploy(first, 'dev', 2);
  assert.equal(call('status', {}).environments.dev.healthy, null);
  await fault('dev', null);
  call('resume', { target: 'dev' });
  assert.equal((await live('dev')).source, seed);
  deploy(first, 'prod', 2, 'never-approved');
  grant('first', seed, [], first.key);
  deploy(first, 'prod', 0, 'first');
  assert.deepEqual((await live('prod')).features, []);

  const a = feature('feature/a', seed, 'alpha'),
    b = feature('feature/b', seed, 'beta');
  const features = [
    { id: 'alpha', revision: a },
    { id: 'beta', revision: b }
  ];
  git('switch', '--quiet', 'dev');
  git('merge', '--quiet', '--no-ff', a, '-m', 'Integrate alpha');
  git('merge', '--quiet', '--no-ff', b, '-m', 'Integrate beta');
  const ab = revision();
  git('push', '--quiet', 'origin', 'dev');
  grant('beta-only', seed, features.slice(1));
  const both = certify('dev', ab, features),
    alt = certify('dev', ab, features, 'second-build');
  await fault('dev', 'migration');
  deploy(alt, 'dev', 2);
  assert.equal(call('status', {}).environments.dev.healthy.source, seed);
  await fault('dev', null);
  call('recover', { target: 'dev' });
  assert.equal((await live('dev')).source, seed);
  grant('first-healthy', seed, features);
  deploy(alt, 'dev');
  assert.equal(call('status', {}).grants['first-healthy'].bound, alt.key);
  deploy(both, 'dev');
  assert.equal(call('status', {}).grants['first-healthy'].bound, alt.key);
  deploy(both, 'prod', 2, 'first-healthy');
  deploy(both, 'prod', 2, 'beta-only');
  assert.deepEqual((await live('dev')).features, ['alpha', 'beta']);
  grant('both', seed, features);
  await fault('prod', 'lost-ack');
  const race = await Promise.all(
    [both, alt].map(
      (candidate) =>
        new Promise((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [
              api,
              'deploy',
              '--project',
              project,
              '--target',
              'prod',
              '--candidate',
              candidate.key,
              '--grant',
              'both'
            ],
            { env: baseEnv }
          );
          let stderr = '';
          child.stderr.on('data', (data) => {
            stderr += data;
          });
          child.once('error', reject);
          child.once('close', (code) => resolve({ candidate: candidate.key, code, stderr: stderr.trim() }));
        })
    )
  );
  assert(race.every((r) => r.code === 2));
  results.push({ label: 'competing digests with lost acknowledgement', race });
  const unknown = call('status', {});
  assert.equal(unknown.grants.both.bound, both.key);
  assert.equal(unknown.environments.prod.lastFailure.step, 'rollout');
  assert(unknown.environments.prod.pending);
  call('abandon', { ref: 'release/absent' }, 2);
  call('adopt', { policy: seed }, 2);
  deploy(alt, 'prod', 2, 'both');
  await fault('prod', null);
  call('reconcile', { target: 'prod' });
  assert.equal(deploy(both, 'prod', 0, 'both').status, 'already-healthy');

  const policy = adopt('release');
  git('push', '--quiet', 'origin', 'dev');
  call('adopt', { policy });
  const c = feature('feature/c', ab, 'gamma'),
    d = feature('feature/d', ab, 'delta');
  git('switch', '--quiet', 'dev');
  git('merge', '--quiet', '--no-ff', c, '-m', 'Integrate gamma');
  git('merge', '--quiet', '--no-ff', d, '-m', 'Integrate delta');
  git('push', '--quiet', 'origin', 'dev');
  const pair = [
    { id: 'gamma', revision: c },
    { id: 'delta', revision: d }
  ];
  const mixed = certify('dev', revision(), pair);
  deploy(mixed, 'dev');
  git('switch', '--quiet', '-c', 'release/select', ab);
  git('merge', '--quiet', '--no-ff', policy, '-m', 'Adopt release settings');
  git('merge', '--quiet', '--no-ff', d, '-m', 'Select only delta');
  const selected = revision();
  git('push', '--quiet', 'origin', 'release/select');
  const release = certify('release/select', selected, pair.slice(1));
  grant('select', ab, pair.slice(1));
  await fault('test', 'smoke');
  deploy(release, 'test', 2);
  call('adopt', { policy }, 2);
  call('abandon', { ref: 'release/select' }, 2);
  deploy(release, 'prod', 2, 'select');
  await fault('test', null);
  call('reconcile', { target: 'test' });
  const delayed = unknown.environments.prod.pending;
  const late = await fetch(baseEnv.HARNESS_TRIAL_URL + '/control/deploy', {
    method: 'POST',
    body: JSON.stringify(delayed)
  });
  assert.equal(late.status, 409);
  assert((await live('dev')).features.includes('gamma'));
  assert(!(await live('test')).features.includes('gamma'));
  assert.equal(call('eligible', { candidate: release.key }).eligible, true);
  call('auto', { candidate: release.key, target: 'prod' });
  assert.deepEqual((await live('prod')).features, (await live('test')).features);
  assert.equal((await live('prod')).digest, release.digest);
  call(
    'authorize',
    { intent: jsonFile('bad-owner.json', { id: 'direct', baseline: selected, features: [] }) },
    2,
    'unauthorized owner',
    { HARNESS_RELEASE_ACTOR: 'application-job' }
  );
  git('switch', '--quiet', 'dev');
  const simple = adopt('simple');
  git('push', '--quiet', 'origin', 'dev');
  call('adopt', { policy: simple });
  assert.equal(call('status', {}).mode, 'simple');
  const receipts = jsonFile('receipts.json', results);
  console.log('Verified both modes, authorization, fences and observed running artifacts:', receipts);
} finally {
  jsonFile('receipts.json', results);
  service.kill('SIGTERM');
}
