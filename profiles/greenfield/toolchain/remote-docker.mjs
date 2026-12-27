import { spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const nodeImage = 'node@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d';
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const imagePattern = /^sha256:[a-f0-9]{64}$/;
export function failure(result, stage) {
  // Never echo arbitrary BuildKit or project output into evidence.
  const text = (result.stderr ?? '') + '\n' + (result.stdout ?? '');
  const npm = text.match(/npm (?:error|ERR!) code ([A-Z][A-Z0-9_]{1,39})\b/i)?.[1];
  const reason = text.includes('HARNESS_NPM_DEADLINE')
    ? 'npm deadline'
    : result.error?.code === 'ETIMEDOUT'
      ? 'outer deadline'
      : npm && /^[A-Z][A-Z0-9_]+$/.test(npm)
        ? 'npm ' + npm
        : (result.error?.code ?? 'exit ' + result.status);
  return new Error('Docker ' + stage + ' failed (' + reason + ')');
}

export function atomic(path, value) {
  const temp = path + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
  renameSync(temp, path);
}

export class DockerRun {
  constructor() {
    this.state = process.env.HARNESS_WORKER_STATE;
    this.id = process.env.HARNESS_WORKER_ID ?? randomUUID();
    if (!/^[a-f0-9-]{36}$/.test(this.id)) throw Error('Invalid worker identity');
    this.label = 'architecture-harness.run=' + this.id;
    this.started = false;
    this.deadline = Date.now() + 520000;
  }
  raw(args, input, timeout, stage) {
    const context = process.env.DOCKER_CONTEXT;
    const cli = context ? ['--context', context, ...args] : args;
    const result = spawnSync('docker', cli, {
      input,
      encoding: 'utf8',
      timeout,
      killSignal: 'SIGKILL',
      maxBuffer: 32 * 1024 * 1024
    });
    if (result.error || result.status !== 0) throw failure(result, stage);
    return result.stdout.trim();
  }
  engine() {
    const id = this.raw(['info', '--format', '{{.ID}}'], undefined, 10000, 'engine identity');
    if (!/^[a-zA-Z0-9:_-]{8,128}$/.test(id)) throw Error('Missing Docker daemon identity');
    if (this.state) {
      const file = join(this.state, 'daemon.json');
      if (!existsSync(file)) atomic(file, id);
      if (JSON.parse(readFileSync(file, 'utf8')) !== id) throw Error('Docker daemon changed during check');
    }
    if (this.identity && id !== this.identity) throw Error('Docker daemon changed during worker');
    this.identity = id;
    return id;
  }
  docker(args, input, timeout = 90000) {
    // Exec is addressed only to the exact full ID just returned by this daemon.
    // Re-resolving a name would allow a different target after a context change.
    if (args[0] !== 'exec' || !this.database || !args.includes(this.database)) this.engine();
    const budget = Math.min(timeout, this.deadline - Date.now());
    if (budget <= 0) throw Error('Docker worker deadline');
    if (args[0] === 'run') {
      this.started = true;
      args = ['run', '--label', this.label, ...args.slice(1)];
    }
    const result = this.raw(args, input, budget, args[0] === 'build' ? 'dependency build' : args[0]);
    if (args[0] === 'run' && args.includes('-d')) {
      if (!/^[a-f0-9]{64}$/.test(result)) throw Error('Missing isolated database container identity');
      this.database = result;
    }
    return result;
  }
  volume() {
    const name = 'harness-' + randomUUID();
    this.started = true;
    const actual = this.docker(['volume', 'create', '--label', this.label, name]);
    if (
      name !== actual ||
      this.docker(['volume', 'inspect', '--format', '{{index .Labels "architecture-harness.run"}}', name]) !==
        this.id
    )
      throw Error('Unverified Docker volume identity');
    return name;
  }
  cleanup(gaps, force = false) {
    if (!this.started && !force) return;
    this.deadline = Date.now() + 35000;
    try {
      const list = (kind) =>
        this.docker(
          [
            kind,
            'ls',
            ...(kind === 'container' ? ['-a'] : []),
            '--filter',
            'label=' + this.label,
            '--format',
            kind === 'container' ? '{{.ID}}' : '{{.Name}}'
          ],
          undefined,
          8000
        )
          .split('\n')
          .filter(Boolean);
      for (const kind of ['container', 'volume']) {
        for (let attempt = 0; ; attempt++) {
          const names = list(kind);
          if (!names.length) break;
          if (
            attempt >= 3 ||
            names.some(
              (n) => !(kind === 'container' ? /^[0-9a-f]{12,64}$/ : /^harness-[a-f0-9-]{36}$/).test(n)
            )
          )
            throw Error('Unconfirmed Docker cleanup');
          try {
            this.docker(
              [kind, 'rm', ...(kind === 'container' ? ['--force'] : []), ...names],
              undefined,
              10000
            );
          } catch (error) {
            if (attempt >= 2) throw error;
          }
        }
      }
      this.started = false;
    } catch {
      gaps.push({ location: 'Docker cleanup', reason: 'Unconfirmed cleanup for ' + this.label });
    }
  }
}

export function isolation(memory) {
  return [
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=64',
    '--memory=' + memory,
    '--cpus=1'
  ];
}
export const readonly = (volume, mount) =>
  'type=volume,src=' + volume + ',dst=' + mount + ',readonly,volume-nocopy';
export const safePath = (p) =>
  typeof p === 'string' &&
  p.split('/').every((s) => /^[\w.@+\[\]-]+$/.test(s) && !['.', '..', '.git', 'node_modules'].includes(s));

export function payload(files) {
  const entries = [],
    seen = new Map();
  let length = 0;
  for (const [path, value] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!safePath(path) || path.length > 4096) throw Error('Invalid staged path');
    const bytes = typeof value === 'string' ? Buffer.from(value) : Buffer.from(value.base64, 'base64');
    if (typeof value !== 'string' && bytes.toString('base64') !== value.base64)
      throw Error('Invalid staged binary');
    length += bytes.length;
    if (length > 96 * 1024 * 1024 || entries.length >= 20000) throw Error('Snapshot exceeds staging limits');
    const segments = path.split('/');
    for (let i = 1; i < segments.length; i++) {
      const dir = segments.slice(0, i).join('/');
      if (seen.has(dir) && seen.get(dir).kind !== 'directory') throw Error('Staged path collision');
      seen.set(dir, { path: dir, kind: 'directory', mode: 493 });
    }
    if (seen.has(path)) throw Error('Staged path collision');
    seen.set(path, { path, kind: 'file', mode: 420, size: bytes.length, sha256: sha(bytes) });
    entries.push([path, bytes.toString('base64')]);
  }
  return { entries, expected: [...seen.values()].sort((a, b) => (a.path < b.path ? -1 : 1)) };
}

// These two programs run entirely in the pinned helper image. Only the writer
// has a writable volume. Never interpolate a candidate filename into code.
function writeVolume() {
  const fs = require('node:fs'),
    path = require('node:path');
  process.umask(0o022);
  const target = '/staged';
  if (fs.readdirSync(target).length) throw Error('Expected empty staging volume');
  for (const [name, data] of JSON.parse(fs.readFileSync(0, 'utf8'))) {
    if (
      !name
        .split('/')
        .every((s) => /^[\w.@+\[\]-]+$/.test(s) && !['.', '..', '.git', 'node_modules'].includes(s))
    )
      throw Error('Invalid volume path');
    const file = path.join(target, name);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o755 });
    fs.writeFileSync(file, Buffer.from(data, 'base64'), { mode: 0o644, flag: 'wx' });
  }
}
function readVolume() {
  const fs = require('node:fs'),
    crypto = require('node:crypto');
  const entries = [];
  function walk(dir) {
    for (const entry of fs.readdirSync('/staged/' + dir)) {
      const path = dir + entry,
        file = '/staged/' + path;
      const stat = fs.lstatSync(file),
        mode = stat.mode & 0o7777;
      if (stat.isDirectory()) {
        entries.push({ path, kind: 'directory', mode });
        walk(path + '/');
      } else if (stat.isFile() && stat.nlink === 1) {
        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
        entries.push({ path, kind: 'file', mode, size: stat.size, sha256 });
      } else throw Error('Nonregular staged entry');
    }
  }
  walk('');
  process.stdout.write(JSON.stringify(entries.sort((a, b) => (a.path < b.path ? -1 : 1))));
}
export function stage(run, files, destination) {
  const { entries, expected } = payload(files);
  const volume = run.volume();
  const helper = (fn, writing) => [
    'run',
    '--rm',
    '-i',
    '--name',
    'harness-stage-' + randomUUID(),
    ...isolation('768m'),
    '--user',
    writing ? '0:0' : '65534:65534',
    '--mount',
    writing ? 'type=volume,src=' + volume + ',dst=/staged,volume-nocopy' : readonly(volume, '/staged'),
    nodeImage,
    'node',
    '-e',
    '(' + fn.toString() + ')()'
  ];
  run.docker(helper(writeVolume, true), JSON.stringify(entries), 60000);
  const actual = run.docker(helper(readVolume, false), undefined, 45000);
  if (actual !== JSON.stringify(expected)) throw Error('Docker stage verification failed for ' + destination);
  return readonly(volume, destination);
}

export function prepareInputs(run, files, workers) {
  const trusted = Object.fromEntries(
    workers.map((name) => [name, { base64: readFileSync(new URL(name, import.meta.url)).toString('base64') }])
  );
  return ['--mount', stage(run, files, '/source'), '--mount', stage(run, trusted, '/workers')];
}

export function doctorWitness() {
  const run = new DockerRun(),
    gaps = [];
  try {
    stage(run, { 'test/sample.txt': randomUUID(), 'asset.bin': { base64: 'AP+A' } }, '/source');
  } catch (error) {
    gaps.push({ reason: error.message });
  } finally {
    run.cleanup(gaps);
  }
  if (gaps.length) throw Error(gaps.map((g) => g.reason).join(' — '));
  return 'verified';
}
