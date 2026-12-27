import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  DockerRun,
  atomic,
  imagePattern,
  isolation,
  nodeImage,
  prepareInputs,
  safePath as safe,
  sha
} from './remote-docker.mjs';
export { nodeImage };
export function scratch(prefix, fn) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export function materialize(dir, files) {
  chmodSync(dir, 0o755);
  for (const [file, bytes] of Object.entries(files)) {
    if (!safe(file)) throw Error('Unsupported snapshot path ' + file);
    const target = join(dir, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, typeof bytes === 'string' ? bytes : Buffer.from(bytes.base64, 'base64'));
  }
}

export const recipe =
  [
    'FROM ' + nodeImage,
    'WORKDIR /toolchain',
    'COPY . .',
    'RUN timeout --kill-after=5s 210s npm ci --include=dev --ignore-scripts --no-audit --no-fund ' +
      '--maxsockets=4 --fetch-retries=1 --fetch-timeout=45000 --fetch-retry-mintimeout=1000 --fetch-retry-maxtimeout=5000 ' +
      '|| { code=$?; if [ "$code" = 124 ] || [ "$code" = 137 ]; then echo HARNESS_NPM_""DEADLINE >&2; fi; exit "$code"; }'
  ].join('\n') + '\n';

export function buildKey(engine, manifests, instructions = recipe) {
  return sha(
    JSON.stringify([
      engine,
      nodeImage,
      instructions,
      Object.keys(manifests)
        .sort()
        .map((p) => [p, sha(manifests[p])])
    ])
  );
}

export function dependencyImage(manifests, run = new DockerRun()) {
  if (
    !Object.hasOwn(manifests, 'package.json') ||
    !Object.hasOwn(manifests, 'package-lock.json') ||
    Object.entries(manifests).some(
      ([p, v]) =>
        !safe(p) ||
        typeof v !== 'string' ||
        !(p === 'package-lock.json' || p === 'package.json' || p.endsWith('/package.json'))
    )
  )
    throw Error('Invalid application dependency inputs');
  const key = buildKey(run.engine(), manifests);
  const cache = run.state && join(run.state, key + '.json');
  const imageId = (ref) => {
    if (!imagePattern.test(ref)) throw Error('Missing built toolchain image identity');
    const id = run.docker(['image', 'inspect', '--format', '{{.Id}}', ref], undefined, 15000);
    if (!imagePattern.test(id)) throw Error('Unverified image identity');
    return id;
  };
  if (cache && existsSync(cache)) {
    const value = JSON.parse(readFileSync(cache, 'utf8'));
    if (value.key !== key) throw Error('Invalid dependency build record');
    if (value.failure) throw Error(value.failure);
    if (imageId(value.id) !== value.id) throw Error('Changed dependency image');
    return value.id;
  }
  try {
    const id = scratch('harness-tools-', (dir) => {
      const context = join(dir, 'context');
      mkdirSync(context);
      materialize(context, manifests);
      writeFileSync(join(context, 'Dockerfile'), recipe);
      const iid = join(dir, 'image-id');
      run.docker(['build', '--progress=plain', '--iidfile', iid, context], undefined, 300000);
      if (!existsSync(iid)) throw Error('Docker build returned no image');
      const ref = readFileSync(iid, 'utf8').trim();
      if (ref !== imageId(ref)) throw Error('Changed dependency image');
      return ref;
    });
    if (cache) atomic(cache, { key, id });
    return id;
  } catch (error) {
    if (cache) atomic(cache, { key, failure: error.message });
    throw error;
  }
}

export function contractInputs(run, files) {
  return prepareInputs(run, files, ['contract-worker.mjs', 'storefront-sdk.mjs']);
}

export function contractWorker(image, dir, request, prepared) {
  const run = prepared?.run ?? new DockerRun();
  const gaps = [];
  try {
    let mounts = prepared?.mounts;
    if (!mounts) {
      // Standalone callers supply a previously materialized scratch tree.
      const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
      const files = Object.fromEntries(
        entries
          .filter((e) => !e.isDirectory())
          .map((e) => {
            if (!e.isFile()) throw Error('Invalid contract input');
            const path = join(e.parentPath, e.name);
            return [path.slice(dir.length + 1), { base64: readFileSync(path).toString('base64') }];
          })
      );
      mounts = contractInputs(run, files);
    }
    const args = [
      'run',
      '--name',
      'harness-contract-' + randomUUID(),
      '--rm',
      '-i',
      ...isolation('1536m'),
      '--user=65534:65534',
      '--tmpfs',
      '/scratch:rw,nosuid,nodev,size=256m,mode=1777',
      '--tmpfs',
      '/tmp:rw,nosuid,nodev,size=128m,mode=1777',
      '--env',
      'HOME=/scratch',
      '--env',
      'ASTRO_TELEMETRY_DISABLED=1',
      ...mounts,
      image,
      'node',
      '--disable-warning=ExperimentalWarning',
      '/workers/contract-worker.mjs'
    ];
    return JSON.parse(run.docker(args, JSON.stringify(request), 85000));
  } finally {
    if (!prepared) run.cleanup(gaps);
    if (gaps.length) throw Error(gaps[0].reason);
  }
}
