import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const targets = ['dev', 'test', 'prod'];
function testDatabase(value) {
  const url = new URL(value);
  assert(
    ['postgres:', 'postgresql:'].includes(url.protocol) && /^\/[A-Za-z0-9_]+_test$/.test(url.pathname),
    'Supply a disposable PostgreSQL _test database',
  );
  return url;
}
function poolIdentity(connection) {
  const url = testDatabase(connection);
  return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
}
async function freePort() {
  const reserve = createServer();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  return port;
}
export function workshopRuntime() {
  const directory = mkdtempSync(join(tmpdir(), 'workshop-targets-'));
  const databases = new Map(),
    services = new Map(),
    created = new Set();
  const assigned = process.env.HARNESS_TRIAL_DATABASES && JSON.parse(process.env.HARNESS_TRIAL_DATABASES);
  if (assigned) {
    assert.equal(
      new Set(targets.map((name) => poolIdentity(assigned[name]))).size,
      targets.length,
      'Give each target its own database',
    );
    for (const name of targets) databases.set(name, testDatabase(assigned[name]).href);
  }
  function admin() {
    return testDatabase(process.env.DATABASE_URL ?? process.env.HARNESS_POSTGRES_URL).href;
  }
  function database(target) {
    if (!databases.has(target)) {
      const address = new URL(admin());
      const name = `workshop_${target}_${randomUUID().replaceAll('-', '')}_test`;
      execFileSync(
        'psql',
        ['-X', '-v', 'ON_ERROR_STOP=1', '-d', address.href, '-c', `CREATE DATABASE "${name}"`],
        { stdio: 'pipe' },
      );
      address.pathname = '/' + name;
      created.add(name);
      databases.set(target, address.href);
    }
    return databases.get(target);
  }
  function artifact(bytes, digest) {
    const hex = createHash('sha256').update(bytes).digest('hex');
    assert.equal('sha256:' + hex, digest);
    const path = join(directory, hex);
    if (!existsSync(path)) {
      const file = path + '.tar';
      writeFileSync(file, bytes);
      try {
        execFileSync('python3', [
          fileURLToPath(new URL('./unpack-workshop.py', import.meta.url)),
          file,
          path,
        ]);
      } catch (error) {
        rmSync(path, { recursive: true, force: true });
        throw error;
      }
    }
    return path;
  }
  function environment(target) {
    return { PATH: process.env.PATH, HOME: directory, DATABASE_URL: database(target) };
  }
  async function stop(instance) {
    if (instance && instance.child.exitCode === null && instance.child.signalCode === null) {
      const finished = once(instance.child, 'exit');
      instance.child.kill('SIGTERM');
      const kill = setTimeout(() => instance.child.kill('SIGKILL'), 2500);
      try {
        await finished;
      } finally {
        clearTimeout(kill);
      }
    }
  }
  return {
    migrate(target, bytes, digest) {
      const cwd = artifact(bytes, digest);
      execFileSync(process.execPath, ['scripts/migrate.mjs'], {
        cwd,
        env: environment(target),
        stdio: 'pipe',
        timeout: 60_000,
      });
    },
    async launch(target, bytes, digest) {
      const cwd = artifact(bytes, digest);
      const port = await freePort();
      const child = spawn(process.execPath, ['service.cjs'], {
        cwd,
        env: { ...environment(target), PORT: String(port) },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      const instance = { child, address: 'http://127.0.0.1:' + port, cwd, digest };
      let diagnostic = '';
      child.stderr.on('data', (chunk) => {
        diagnostic = (diagnostic + chunk).slice(-2000);
      });
      try {
        for (let attempt = 0; attempt < 150; attempt++) {
          if (child.exitCode !== null || child.signalCode !== null)
            throw Error('Workshop service exited: ' + diagnostic);
          const devices = await fetch(instance.address + '/devices', {
            signal: AbortSignal.timeout(1000),
          }).catch(() => null);
          if (devices?.status === 200 && Array.isArray(await devices.json())) return instance;
          await delay(50);
        }
        throw Error('Workshop service did not become ready on its database');
      } catch (error) {
        await stop(instance);
        throw error;
      }
    },
    async activate(target, instance) {
      const previous = services.get(target);
      services.set(target, instance);
      await stop(previous);
    },
    stop,
    async ready(target, digest) {
      const service = services.get(target);
      if (!service || service.digest !== digest || service.child.exitCode !== null) return false;
      const response = await fetch(service.address + '/devices', { signal: AbortSignal.timeout(5000) });
      return response.status === 200 && Array.isArray(await response.json());
    },
    async smoke(target) {
      const instance = services.get(target);
      assert(instance, 'Workshop backend is not running');
      const body = await observeWorkshop(instance.address);
      return { ...body, database: new URL(database(target)).pathname.slice(1) };
    },
    desk(target) {
      return readFileSync(join(services.get(target).cwd, 'desk/index.html'), 'utf8');
    },
    async close() {
      await Promise.all([...services.values()].map(stop));
      for (const name of created)
        execFileSync(
          'psql',
          ['-X', '-v', 'ON_ERROR_STOP=1', '-d', admin(), '-c', `DROP DATABASE "${name}" WITH (FORCE)`],
          { stdio: 'pipe' },
        );
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

// Probe the actual registration handler, its persisted state on a new request and the other feature's endpoint.
export async function observeWorkshop(address) {
  const deviceId = 'release-' + randomUUID();
  const register = (status) =>
    fetch(address + '/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId, status }),
      signal: AbortSignal.timeout(5000),
    });
  const first = await register('active');
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), { deviceId });
  const duplicate = await register('retired');
  assert([409, 422].includes(duplicate.status));
  assert.deepEqual(await duplicate.json(), { code: 'ID_IN_USE' });
  const devices = await fetch(address + '/devices', { signal: AbortSignal.timeout(5000) });
  assert.equal(devices.status, 200);
  assert.equal((await devices.json()).find((item) => item.deviceId === deviceId)?.status, 'active');
  const queue = await fetch(address + '/queue-info', { signal: AbortSignal.timeout(5000) });
  assert([200, 404].includes(queue.status));
  if (queue.status === 200) assert.deepEqual(await queue.json(), { desk: 'workshop' });
  const features = [];
  if (queue.status === 200) features.push('expose-equipment-queue');
  if (duplicate.status === 409) features.push('report-device-conflict');
  return {
    features,
    deviceId,
    deviceCreatedStatus: first.status,
    duplicateDeviceStatus: duplicate.status,
    persistedDeviceStatus: 'active',
    queueInfoStatus: queue.status,
  };
}
