import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const nodeImage = 'node@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d';
const safe = (p) =>
  typeof p === 'string' &&
  p.split('/').every((s) => /^[\w.@+\[\]-]+$/.test(s) && !['.', '..', '.git', 'node_modules'].includes(s));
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
function docker(args, input, timeout) {
  const run = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    timeout,
    killSignal: 'SIGKILL',
    maxBuffer: 32 * 1024 * 1024
  });
  if (run.error || run.status !== 0)
    throw Error('Isolated worker unavailable: ' + (run.error?.message ?? run.stderr.slice(-800)));
  return run.stdout;
}
export function dependencyImage(manifests) {
  // The trusted build context contains only the approved package inputs. Project
  // lifecycle scripts cannot run during dependency installation.
  return scratch('harness-tools-', (dir) => {
    if (
      !Object.hasOwn(manifests, 'package.json') ||
      !Object.hasOwn(manifests, 'package-lock.json') ||
      Object.keys(manifests).some(
        (p) => !(p === 'package-lock.json' || p === 'package.json' || p.endsWith('/package.json'))
      )
    )
      throw Error('Invalid application dependency inputs');
    materialize(dir, manifests);
    const recipe = [
      'FROM ' + nodeImage,
      'WORKDIR /toolchain',
      'COPY . .',
      'RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund'
    ].join('\n');
    writeFileSync(join(dir, 'Dockerfile'), recipe + '\n');
    const id = docker(['build', '--quiet', dir], undefined, 300000).trim();
    if (!/^sha256:[a-f0-9]{64}$/.test(id)) throw Error('Missing built toolchain image identity');
    return id;
  });
}
export function contractWorker(image, dir, request) {
  const worker = fileURLToPath(new URL('./contract-worker.mjs', import.meta.url));
  const name = 'harness-contract-' + randomUUID();
  const args = [
    'run',
    '--name',
    name,
    '--rm',
    '-i',
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--user=65534:65534',
    '--pids-limit=64',
    '--memory=1536m',
    '--cpus=1',
    '--tmpfs',
    '/scratch:rw,nosuid,nodev,size=256m,mode=1777',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=128m,mode=1777',
    '--env',
    'HOME=/scratch',
    '--env',
    'ASTRO_TELEMETRY_DISABLED=1',
    '--mount',
    'type=bind,src=' +
      fileURLToPath(new URL('./storefront-sdk.mjs', import.meta.url)) +
      ',dst=/storefront-sdk.mjs,readonly',
    '--mount',
    'type=bind,src=' + resolve(dir) + ',dst=/source,readonly',
    '--mount',
    'type=bind,src=' + worker + ',dst=/profile-worker.mjs,readonly',
    image,
    'node',
    '--disable-warning=ExperimentalWarning',
    '/profile-worker.mjs'
  ];
  try {
    return JSON.parse(docker(args, JSON.stringify(request), 85000));
  } catch (error) {
    if (docker(['ps', '-aq', '--filter', 'name=^/' + name + '$'], undefined, 10000).trim())
      docker(['container', 'rm', '--force', name], undefined, 10000);
    throw error;
  }
}
export { nodeImage };
