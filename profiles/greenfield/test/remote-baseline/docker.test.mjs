import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.env.BASELINE_TOOLS
  ? pathToFileURL(process.env.BASELINE_TOOLS + '/')
  : new URL('../../toolchain/', import.meta.url);
const { DockerRun, stage, payload, failure, prepareInputs } = await import(
  new URL('remote-docker.mjs', root)
);
const { buildKey, recipe, dependencyImage } = await import(new URL('container.mjs', root));
const { snapshotText } = await import(
  process.env.BASELINE_DRIVER
    ? pathToFileURL(process.env.BASELINE_DRIVER)
    : new URL('../../../../dist/driver/greenfield.js', import.meta.url)
);
const manifests = { 'package.json': '{}', 'package-lock.json': '{}', 'api/package.json': '{}' };
const id = 'sha256:' + '1'.repeat(64);
function workspace(t) {
  const d = mkdtempSync(join(tmpdir(), 'baseline-double-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}
test('deadline is separate from network retry and errors retain no raw output', () => {
  for (const flag of [
    'timeout --kill-after=5s 210s npm ci',
    '--maxsockets=4',
    '--fetch-timeout=45000',
    '--fetch-retries=1',
    '--ignore-scripts',
    '--include=dev'
  ])
    assert.ok(recipe.includes(flag));
  assert.match(recipe, /^FROM node@sha256:[a-f0-9]{64}/);
  const stderr = 'npm error code EIDLETIMEOUT\nhttps://private.invalid/a?data=secret\n' + 'x'.repeat(9000);
  assert.equal(
    failure({ stderr }, 'dependency build').message,
    'Docker dependency build failed (npm EIDLETIMEOUT)'
  );
  assert.match(failure({ stderr: 'HARNESS_NPM_DEADLINE' }, 'build').message, /npm deadline/);
  assert.match(failure({ error: { code: 'ETIMEDOUT' } }, 'build').message, /outer deadline/);
  assert.throws(() => dependencyImage({ 'package.json': '{}' }), /Invalid application/);
  assert.throws(() => dependencyImage({ ...manifests, 'secret.txt': 'x' }), /Invalid application/);
});
test('byte and path identity, including lost UTF-8 and binary input', () => {
  assert.throws(() => snapshotText(Buffer.from([0xff])), /UTF-8/);
  assert.equal(snapshotText(Buffer.from('é')), 'é');
  const bytes = Buffer.from([0, 255, 1]);
  assert.equal(payload({ x: { base64: bytes.toString('base64') } }).expected[0].size, 3);
  assert.throws(() => payload({ x: { base64: '??' } }));
  for (const p of ['../dir', '/dir', 'dir//dir', 'a/node_modules/x', '.git/config', 'a/.', 'd\\f'])
    assert.throws(() => payload({ [p]: 'x' }));
  assert.throws(() => payload({ a: 'x', 'a/b': 'y' }));
  const key = buildKey('engine-a', manifests);
  assert.equal(key, buildKey('engine-a', Object.fromEntries(Object.entries(manifests).reverse())));
  for (const other of [
    buildKey('engine-b', manifests),
    buildKey('engine-a', manifests, recipe + ' '),
    buildKey('engine-a', { ...manifests, 'api/package.json': ' { }' }),
    buildKey('engine-a', { ...manifests, 'new/package.json': '{}' })
  ])
    assert.notEqual(key, other);
});
test('two processes share one build or one failure and never a prior check', (t) => {
  const child = `import {dependencyImage} from '${new URL('container.mjs', root).href}';
    import {DockerRun} from '${new URL('remote-docker.mjs', root).href}';
    import {appendFileSync,writeFileSync} from 'node:fs';
    const run=new DockerRun();
    run.raw=(args,input,budget)=>{
      if(args[0]==='info')return process.env.DAEMON||'engine-001';
      if(args[0]==='image')return process.env.MISSING?'sha256:'+'2'.repeat(64):'${id}';
      if(args[0]!=='build'||budget!==300000)throw Error('wrong invocation');
      appendFileSync(run.state+'/count','x');
      if(process.env.FAIL_BUILD)throw Error('npm EIDLETIMEOUT');
      writeFileSync(args[args.indexOf('--iidfile')+1],'${id}');
      return '';
    };
    try {console.log(dependencyImage(${JSON.stringify(manifests)},run))}catch(e){console.log(e.message)}`;
  for (const fail of [false, true]) {
    const d = workspace(t);
    const invoke = (extra = {}) =>
      execFileSync(process.execPath, ['--input-type=module', '-e', child], {
        encoding: 'utf8',
        env: { HARNESS_WORKER_STATE: d, ...extra }
      }).trim();
    assert.equal(invoke(fail ? { FAIL_BUILD: '1' } : {}), fail ? 'npm EIDLETIMEOUT' : id);
    assert.equal(invoke(), fail ? 'npm EIDLETIMEOUT' : id);
    assert.match(invoke({ DAEMON: 'engine-002' }), /changed/);
    if (!fail) assert.match(invoke({ MISSING: '1' }), /Changed dependency/);
    const cache = readdirSync(d).find((p) => /^[a-f0-9]{64}\.json$/.test(p));
    writeFileSync(join(d, cache), '{}');
    assert.match(invoke(), /Invalid dependency build/);
    assert.equal(readFileSync(join(d, 'count'), 'utf8'), 'x');
  }
});
test('context precedence, host-only selection and no retry on failed selection use a simulated CLI', (t) => {
  const dir = workspace(t);
  writeFileSync(
    join(dir, 'docker'),
    '#!/bin/sh\nif [ "$2" = broken ]; then exit 1; fi\necho "$* $DOCKER_HOST"\n',
    { mode: 0o700 }
  );
  const run = (context) =>
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import {DockerRun} from '${new URL('remote-docker.mjs', root).href}';try{console.log(new DockerRun().raw(['info'],null,10000,'engine'))}catch(e){console.log(e.message)}`
      ],
      { encoding: 'utf8', env: { PATH: dir, DOCKER_CONTEXT: context, DOCKER_HOST: 'synthetic-host' } }
    ).trim();
  assert.equal(run('chosen'), '--context chosen info synthetic-host');
  assert.equal(run(''), 'info synthetic-host');
  assert.match(run('broken'), /engine failed/);
});
function daemon(t, mutate) {
  const dir = workspace(t),
    run = new DockerRun(),
    calls = [];
  let volume, seen;
  run.raw = (args, input) => {
    if (args[0] === 'info') return 'fake-engine';
    if (args[1] === 'create') return (volume = args.at(-1));
    if (args[1] === 'inspect') return run.id;
    calls.push(args);
    assert.ok(
      [
        '--read-only',
        '--network=none',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        '--cpus=1',
        '--pids-limit=64'
      ].every((a) => args.includes(a))
    );
    assert.ok(!args.some((a) => a.includes('type=bind')));
    if (input) {
      seen = JSON.parse(input);
      assert.ok(args.includes('type=volume,src=' + volume + ',dst=/staged,volume-nocopy'));
      if (mutate === 'write') throw Error('truncated transfer');
      return '';
    }
    assert.ok(args.includes('type=volume,src=' + volume + ',dst=/staged,readonly,volume-nocopy'));
    assert.ok(args.includes('65534:65534'));
    const files = Object.fromEntries(seen.map(([p, base64]) => [p, { base64 }]));
    const result = payload(files).expected;
    if (mutate) mutate(result);
    return JSON.stringify(result);
  };
  return { run, calls, dir };
}
test('each helper verifies both mounts before returning worker inputs', (t) => {
  const { run, calls } = daemon(t);
  const mounts = prepareInputs(run, { 'a/path': 'hi' }, ['contract-worker.mjs', 'storefront-sdk.mjs']);
  assert.equal(calls.length, 4);
  assert.ok(mounts[1].endsWith('dst=/source,readonly,volume-nocopy'));
  assert.ok(mounts[3].endsWith('dst=/workers,readonly,volume-nocopy'));
  assert.notEqual(mounts[1].split(',')[1], mounts[3].split(',')[1]);
});
test('tampering, links, missing data or failed staging prevent worker launch', (t) => {
  for (const change of [
    'write',
    (r) => r.pop(),
    (r) => r.push(r[0]),
    (r) => (r[0].kind = 'link'),
    (r) => (r[0].mode = 0),
    (r) => (r[0].sha256 = 'wrong'),
    (r) => r[0].size++
  ]) {
    const { run, calls } = daemon(t, change);
    assert.throws(() => stage(run, { x: 'hello' }, '/source'), /truncated transfer|verification failed/);
    assert.ok(calls.length <= 2);
  }
});
test('parent cleanup of an interrupted worker is label scoped and preserves previous gaps', () => {
  for (const fail of [false, true]) {
    const run = new DockerRun(),
      resources = { container: '0123456789ab', volume: 'harness-' + run.id };
    const removed = [];
    run.raw = (args) => {
      if (args[0] === 'info') return 'fake-engine';
      if (args[1] === 'ls') {
        assert.ok(args.includes('label=' + run.label));
        return resources[args[0]];
      }
      if (fail) throw Error('forced failure');
      assert.equal(args.at(-1), resources[args[0]]);
      removed.push(args[0]);
      resources[args[0]] = '';
      return '';
    };
    const gaps = [{ reason: 'first' }];
    run.cleanup(gaps, true);
    assert.equal(gaps[0].reason, 'first');
    if (fail) assert.ok(gaps[1].reason.includes(run.id));
    else assert.deepEqual(removed, ['container', 'volume']);
  }
});
test('a missing or ambiguous observation prevents a complete transaction result', async () => {
  const { verifySingleModes } = await import(new URL('transactions.mjs', root));
  const commands = [{ owner: 'Stock', operation: 'take' }];
  const rows = ['success', 'rollback', 'late'].map((mode) => ({
    command: 'Stock.take',
    mode,
    before: 0,
    after: mode === 'success' ? 1 : 0,
    trace: { statements: [{}] }
  }));
  assert.deepEqual(verifySingleModes(commands, rows), []);
  assert.equal(verifySingleModes(commands, rows.slice(1)).length, 1);
  assert.equal(verifySingleModes(commands, [...rows, rows[2]]).length, 1);
  delete rows[1].trace;
  assert.equal(verifySingleModes(commands, rows).length, 1);
});
test('a lost worker invokes parent cleanup under its own run identity', async (t) => {
  const dir = workspace(t);
  const marker = join(dir, 'marker');
  writeFileSync(
    join(dir, 'worker.mjs'),
    `import {writeFileSync} from 'node:fs';
    const id=process.env.HARNESS_WORKER_ID;
    if(process.argv[2]==='cleanup') {writeFileSync('${marker}',id); console.log(id);}
    else {writeFileSync('${marker}.original',id); process.exit(9);}`
  );
  for (const f of ['package.json', 'npm-shrinkwrap.json']) writeFileSync(join(dir, f), '{}');
  const driver = await import(
    process.env.BASELINE_DRIVER
      ? pathToFileURL(process.env.BASELINE_DRIVER)
      : new URL('../../../../dist/driver/greenfield.js', import.meta.url)
  );
  const prev = process.env.HARNESS_GREENFIELD_TOOLS;
  process.env.HARNESS_GREENFIELD_TOOLS = dir;
  try {
    const policy = {
      greenfield: {
        contracts: 'http',
        workspaces: [],
        assets: [],
        toolchain: driver.greenfieldToolchain(dir)
      }
    };
    const config = {
      server: { file: 'server.ts' },
      clientTypes: 'api.ts',
      clientConfig: 'config.json',
      schema: 'schema.json',
      entry: 'server.ts#app',
      registry: 'server.ts#registry'
    };
    const approved = new Map([
      ['http', Buffer.from(JSON.stringify(config))],
      ['package.json', Buffer.from('{}')],
      ['package-lock.json', Buffer.from('{}')]
    ]);
    const snapshot = { read: () => Buffer.from('{}') };
    assert.throws(
      () =>
        driver.projectContracts(
          snapshot,
          snapshot,
          policy,
          {},
          [{ rule: 'EVD-01', check: 'public-contracts', expected: [] }],
          approved,
          {},
          dir
        ),
      /Missing or inconsistent contracts observation$/
    );
    assert.equal(readFileSync(marker, 'utf8'), readFileSync(marker + '.original', 'utf8'));
  } finally {
    if (prev === undefined) delete process.env.HARNESS_GREENFIELD_TOOLS;
    else process.env.HARNESS_GREENFIELD_TOOLS = prev;
  }
});
test('blank SQL, duplicate results and missing snapshot rows stay incomplete', async () => {
  const { observationCount } = await import(new URL('transactions.mjs', root));
  const { observationRows } = await import(new URL('persisted-receipt.mjs', root));
  assert.equal(observationCount('0'), 0);
  assert.equal(observationCount('1'), 1);
  for (const raw of ['', ' ', '0\\n1', '0x1', '1.1', '9007199254740992'])
    assert.throws(() => observationCount(raw));
  const qs = [{ sql: 'select 1' }, { sql: 'select 2' }];
  assert.throws(() => observationRows(() => '[[]]', qs));
  assert.deepEqual(
    observationRows(() => '[[],[{"id":2}]]', qs),
    [[], [{ id: 2 }]]
  );
});
test('a different ID on first inspection cannot seed a cache', (t) => {
  const run = new DockerRun();
  run.state = workspace(t);
  run.raw = (args) => {
    if (args[0] === 'info') return 'fake-engine';
    if (args[0] === 'build') {
      writeFileSync(args[args.indexOf('--iidfile') + 1], id);
      return '';
    }
    if (args[0] === 'image') return 'sha256:' + '2'.repeat(64);
    throw Error('unexpected command');
  };
  assert.throws(() => dependencyImage(manifests, run), /Changed dependency image/);
});
