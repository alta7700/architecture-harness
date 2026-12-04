// Exercise a legacy production adoption and both mode transitions with a separate physical target and ledger.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const fixture = resolve(process.argv[2]);
const rows = JSON.parse(readFileSync(join(fixture, 'checkpoints.json')));
assert.equal(
  rows.mode,
  'simple',
  'Use the prepared simple-mode consumer for this simple → release → simple trial',
);
const work = join(fixture, 'switch'),
  reports = join(work, 'reports'),
  project = join(work, 'project');
assert(!existsSync(work), 'The switch rehearsal needs a new ledger and physical target');
mkdirSync(reports, { recursive: true });
const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? process.env.HARNESS_POSTGRES_URL,
  npm_config_cache:
    process.env.npm_config_cache ??
    execFileSync('npm', ['config', 'get', 'cache'], { encoding: 'utf8' }).trim(),
  HARNESS_RELEASE_ACTOR: 'workshop-switch-owner',
  HARNESS_RELEASE_OWNERS: 'workshop-switch-owner',
  HARNESS_DEPLOY_PROVIDER: join(kit, 'test/adapter.mjs'),
};
const call = (cmd, args, cwd = work, input) =>
  execFileSync(cmd, args, { cwd, env, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 }).trim();
const git = (...args) => call('git', args, project);
const script = (name, args) => call(process.execPath, [join(kit, name), ...args]);
const control = (action, values = {}) =>
  JSON.parse(
    script('release.mjs', [
      action,
      '--project',
      project,
      ...Object.entries(values).flatMap(([k, v]) => ['--' + k, v]),
    ]),
  );
const write = (p, value) => writeFileSync(p, JSON.stringify(value, null, 2) + '\n');
const read = (p) => JSON.parse(readFileSync(p));
const outcomes = [];
const databases = new Map();
call('git', ['clone', '--quiet', '--no-local', '--no-checkout', join(fixture, 'project'), project]);
git('checkout', '--quiet', '--detach', rows.legacyHealthy);
const remote = join(work, 'deployment.git');
call('git', ['init', '--bare', '--quiet', remote]);
git('remote', 'set-url', 'origin', remote);
const address = join(work, 'url');
const target = spawn(
  process.execPath,
  [join(kit, 'test/service.mjs'), join(work, 'target.sqlite'), address],
  { stdio: 'inherit', env },
);

async function view(lane, source, digest, features) {
  const response = await fetch(env.HARNESS_TRIAL_URL + '/' + lane + '/features');
  assert.equal(response.status, 200);
  const seen = await response.json();
  assert.equal(seen.source, source);
  assert.equal(seen.digest, digest);
  assert.equal(seen.ready, true);
  assert.deepEqual(seen.features.toSorted(), features.toSorted());
  assert.equal(seen.deviceCreatedStatus, 201);
  assert.equal(seen.persistedDeviceStatus, 'active');
  assert.equal(seen.duplicateDeviceStatus, 422);
  assert.equal(seen.queueInfoStatus, features.includes(rows.features.a.id) ? 200 : 404);
  assert.match(seen.database, /_test$/);
  if (databases.has(lane)) assert.equal(seen.database, databases.get(lane));
  databases.set(lane, seen.database);
  return seen;
}
function seedLegacy() {
  // Package the pre-Nx source from its own lock, using an external packager before the project adopts it.
  call('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund'], project);
  call('npm', ['run', 'build'], project);
  const stage = join(work, 'legacy-artifact'),
    archive = join(work, 'legacy.tar');
  mkdirSync(stage);
  execFileSync(process.execPath, [join(kit, 'nx/workshop-overlay/scripts/release-build.mjs')], {
    cwd: project,
    env: { ...env, HARNESS_RELEASE_DIR: stage },
    stdio: 'inherit',
  });
  assert(existsSync(join(stage, 'service.cjs')) && existsSync(join(stage, 'scripts/migrate.mjs')));
  call('tar', ['-cf', archive, '-C', stage, '.']);
  const digest = 'sha256:' + createHash('sha256').update(readFileSync(archive)).digest('hex');
  const op = {
    target: 'prod',
    operation: 'pre-existing-workshop-prod',
    fence: 1,
    source: rows.legacyHealthy,
    digest,
  };
  const provider = (action, body) =>
    JSON.parse(call(env.HARNESS_DEPLOY_PROVIDER, [action], work, JSON.stringify(body)));
  assert.equal(provider('publish', { archive, source: rows.legacyHealthy, digest }).digest, digest);
  provider('migrate', op);
  provider('deploy', op);
  git('push', '--quiet', 'origin', rows.legacyHealthy + ':refs/heads/prod');
  return digest;
}
async function stage(name, ref, features) {
  const source = rows.heads[name];
  git('push', '--quiet', 'origin', source + ':refs/heads/' + ref);
  const trusted = control('baseline', { ref, source });
  const args = [
    '--project',
    project,
    '--base',
    trusted.applicationBase,
    '--policy',
    trusted.policy,
    '--head',
    source,
    '--full',
  ];
  const application = join(reports, name + '-application.json');
  script('nx/run.mjs', [...args, '--report', application]);
  const composition = join(reports, name + '-composition.json'),
    previous = join(fixture, 'reports', name + '.json');
  if (existsSync(previous)) cpSync(previous, composition);
  else
    script('composition/verify.mjs', [
      '--project',
      project,
      '--checker',
      env.HARNESS_CHECKER,
      '--baseline',
      trusted.baseline,
      '--policy',
      trusted.policy,
      '--source',
      source,
      '--manifest',
      join(fixture, 'manifests', name + '.json'),
      '--output',
      composition,
    ]);
  const checked = read(composition),
    app = read(application);
  assert.deepEqual(
    [
      checked.source,
      checked.policy,
      checked.baseline,
      checked.mode,
      checked.verdict.exit,
      checked.eligibleForProduction,
    ],
    [source, trusted.policy, trusted.baseline, trusted.mode, 0, true],
  );
  assert.deepEqual(
    [app.head, app.base, app.tree, app.verdict.exit],
    [source, trusted.applicationBase, checked.tree, 0],
  );
  const artifact = join(work, name + '.tar');
  script('package.mjs', [project, source, artifact]);
  const candidate = control('register', { ref, composition, application, artifact });
  assert.equal(candidate.policy, trusted.policy);
  control('deploy', { candidate: candidate.key, target: candidate.target });
  const observed = await view(candidate.target, candidate.source, candidate.digest, features);
  outcomes.push({
    stage: name,
    mode: trusted.mode,
    policy: trusted.policy,
    productionBaseline: trusted.baseline,
    applicationBase: trusted.applicationBase,
    source,
    key: candidate.key,
    digest: candidate.digest,
    ref,
    observed,
  });
  return candidate;
}
async function promote(name, candidate, features) {
  const intent = join(work, name + '-intent.json');
  write(intent, {
    id: name,
    baseline: candidate.baseline,
    features: candidate.features,
    candidate: candidate.key,
  });
  control('authorize', { intent });
  control('auto', { candidate: candidate.key, target: 'prod' });
  const live = await view('prod', candidate.source, candidate.digest, features);
  assert.equal(git('ls-remote', '--heads', 'origin', 'prod').split(/\s/)[0], live.source);
  outcomes.push({ stage: name, target: 'prod', observed: live });
}
try {
  const readyBy = Date.now() + 30_000;
  while (!existsSync(address) && Date.now() < readyBy) {
    assert.equal(target.exitCode, null);
    assert.equal(target.signalCode, null);
    await delay(50);
  }
  assert(existsSync(address), 'The trial target did not publish its loopback address within 30 seconds');
  env.HARNESS_TRIAL_URL = readFileSync(address, 'utf8');
  const legacyDigest = seedLegacy();
  outcomes.push({
    stage: 'previous-production',
    observed: await view('prod', rows.legacyHealthy, legacyDigest, []),
  });
  control('adopt', { baseline: rows.legacyHealthy, policy: rows.baseline });
  const initial = await stage('first-opt-in', 'dev', []);
  await promote('adopt-delivery', initial, []);

  const forward = rows.policies['mode-forward'],
    back = rows.policies['mode-back'];
  control('adopt', { policy: forward });
  const name = rows.features.a.id;
  const trial = await stage('switched-a', 'release/explore-a', [name]);
  assert.equal(trial.mode, 'release');
  control('abandon', { ref: 'release/explore-a' });
  const switched = await stage('mode-forward', 'release/mode-forward', []);
  await promote('release-mode', switched, []);

  control('adopt', { policy: back });
  const returned = await stage('mode-back', 'dev', []);
  await promote('simple-mode', returned, []);
  const ledger = control('status');
  assert.equal(new Set(databases.values()).size, 3, 'Verify the three live targets on separate databases');
  assert.equal(ledger.mode, 'simple');
  assert.equal(ledger.environments.prod.healthy.source, returned.source);
  assert.equal(ledger.candidates[trial.key].source, trial.source);
  assert.equal(git('ls-remote', '--heads', 'origin', 'release/explore-a').split(/\s/)[0], trial.source);
  write(join(work, 'receipts.json'), {
    outcomes,
    finalPolicy: ledger.policy,
    retainedFeature: trial.source,
    finalProduction: ledger.environments.prod.healthy,
  });
  console.log(
    'Verified legacy opt-in and simple → release → simple using real checks, deployment and live observations.',
  );
} finally {
  target.kill('SIGTERM');
}
