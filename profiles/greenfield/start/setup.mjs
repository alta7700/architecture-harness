import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const kit = fileURLToPath(new URL('.', import.meta.url));
const harness = resolve(kit, '../../..');
const producer = '7cf05a25588643a894a562ae9a52cb348cf24f7f';
const archives = {
  'architecture-harness-0.1.0.tgz': '74920ab013efd746f7c22e5cd2b248d0da5e127f87a3c616fa1b8bad44d3d7d9',
  'architecture-harness-greenfield-tools-0.1.0.tgz': '1cbecb5bf9583f2294f47555968b5994efa63db0afaae914979d6bdaffba8fdc'
};

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.error || result.status !== 0)
    throw Error(command + ' failed: ' + (result.error?.message ?? result.stderr.trim().slice(-800)));
  return result.stdout.trim();
}

function doctor() {
  const checks = [];
  for (const [command, args, expected] of [
    ['node', ['--version'], /^v24\./], ['npm', ['--version'], /^\d+\./], ['git', ['--version'], /^git version /],
    ['docker', ['info', '--format', '{{.ServerVersion}}'], /^\d+\./],
    ['psql', ['--version'], /^psql /], ['openspec', ['--version'], /^2\.2\.0$/]
  ]) {
    try {
      const observed = run(command, args);
      checks.push({ command, observed, ready: expected.test(observed) });
    } catch (error) {
      checks.push({ command, ready: false, diagnostic: error.message });
    }
  }
  console.log(JSON.stringify({ checks }, null, 2));
  if (checks.some(check => !check.ready)) process.exitCode = 2;
}

async function install(destination) {
  const target = resolve(destination);
  if (existsSync(target)) throw Error('Choose a new checker directory: ' + target);
  mkdirSync(dirname(target), { recursive: true });
  const staging = mkdtempSync(join(dirname(target), '.harness-install-'));
  const work = mkdtempSync(join(tmpdir(), 'harness-producer-'));
  try {
    if (!process.version.startsWith('v24.')) throw Error('The accepted driver needs Node 24');
    const source = join(work, 'producer');
    mkdirSync(source);
    const tar = join(work, 'producer.tar');
    run('git', ['archive', '--format=tar', '--output', tar, producer], harness);
    run('tar', ['-xf', tar, '-C', source]);
    run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], source);
    for (const cwd of [source, join(source, 'profiles/greenfield/toolchain')])
      run('npm', ['pack', '--pack-destination', staging], cwd);
    const packages = Object.entries(archives).map(([name, expected]) => {
      const file = join(staging, name);
      if (createHash('sha256').update(readFileSync(file)).digest('hex') !== expected)
        throw Error('Archive SHA-256 mismatch: ' + name);
      return file;
    });
    run('npm', ['install', '--ignore-scripts', '--install-strategy=nested', '--no-audit', '--no-fund', ...packages], staging);
    const driver = join(staging, 'node_modules/architecture-harness');
    const tools = join(staging, 'node_modules/architecture-harness-greenfield-tools');
    const { installedRunner } = await import(pathToFileURL(join(driver, 'dist/driver/installation.js')));
    const { greenfieldToolchain } = await import(pathToFileURL(join(driver, 'dist/driver/greenfield.js')));
    const [packageSha256, toolPackageSha256] = Object.values(archives);
    const release = { producer: { repository: 'alta7700/architecture-harness', revision: producer },
      packageSha256, toolPackageSha256, installedSha256: installedRunner() };
    writeFileSync(join(staging, 'runner.json'), JSON.stringify(release, null, 2) + '\n');
    writeFileSync(join(staging, 'toolchain.json'), JSON.stringify(greenfieldToolchain(tools), null, 2) + '\n');
    renameSync(staging, target);
    console.log(JSON.stringify({ directory: target, release }, null, 2));
  } finally {
    rmSync(work, { recursive: true, force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

try {
  const [command, arg, ...extra] = process.argv.slice(2);
  if (command === 'doctor' && !arg) doctor();
  else if (command === 'install' && arg && !extra.length) await install(arg);
  else if (command === 'workflow' && !arg) {
    const revision = run('git', ['rev-parse', 'HEAD'], harness);
    const source = run('git', ['show', revision + ':profiles/greenfield/start/consumer.yml'], harness);
    if (!source.includes('HARNESS_KIT_REVISION')) throw Error('Missing workflow source pin');
    console.log(source.replaceAll('HARNESS_KIT_REVISION', revision));
  } else throw Error('Usage: node setup.mjs doctor | install NEW_DIRECTORY | workflow');
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
