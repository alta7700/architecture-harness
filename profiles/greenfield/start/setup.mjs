import { doctorWitness } from '../toolchain/remote-docker.mjs';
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
  'architecture-harness-greenfield-tools-0.1.0.tgz':
    '1cbecb5bf9583f2294f47555968b5994efa63db0afaae914979d6bdaffba8fdc'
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
    ['node', ['--version'], /^v24\./],
    ['npm', ['--version'], /^\d+\./],
    ['git', ['--version'], /^git version /],
    ['docker', ['info', '--format', '{{.ServerVersion}}'], /^\d+\./],
    ['psql', ['--version'], /^psql /],
    ['openspec', ['--version'], /^2\.2\.0$/]
  ]) {
    try {
      const observed = run(command, args);
      checks.push({ command, observed, ready: expected.test(observed) });
    } catch (error) {
      checks.push({ command, ready: false, diagnostic: error.message });
    }
  }
  try {
    checks.push({ command: 'docker snapshot', observed: doctorWitness(), ready: true });
  } catch (error) {
    checks.push({ command: 'docker snapshot', ready: false, diagnostic: error.message });
  }
  console.log(JSON.stringify({ checks }, null, 2));
  if (checks.some((check) => !check.ready)) process.exitCode = 2;
}

async function install(destination, releasePin = { producer, archives }, packOnly = false) {
  const { producer: revision, archives: expectedArchives, version } = releasePin;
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
    run('git', ['archive', '--format=tar', '--output', tar, revision], harness);
    run('tar', ['-xf', tar, '-C', source]);
    if (version)
      for (const dir of [source, join(source, 'profiles/greenfield/toolchain')]) {
        for (const file of ['package.json', 'npm-shrinkwrap.json']) {
          const path = join(dir, file);
          const manifest = JSON.parse(readFileSync(path));
          manifest.version = version;
          if (manifest.packages) manifest.packages[''].version = version;
          writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
        }
      }
    run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], source);
    for (const cwd of [source, join(source, 'profiles/greenfield/toolchain')])
      run('npm', ['pack', '--pack-destination', staging], cwd);
    if (packOnly) {
      const names = ['architecture-harness', 'architecture-harness-greenfield-tools'];
      const hashes = Object.fromEntries(
        names.map((name) => {
          const file = name + '-' + version + '.tgz';
          return [
            file,
            createHash('sha256')
              .update(readFileSync(join(staging, file)))
              .digest('hex')
          ];
        })
      );
      writeFileSync(
        join(staging, 'release.json'),
        JSON.stringify({ producer: revision, version, archives: hashes }, null, 2) + '\n'
      );
      renameSync(staging, target);
      return;
    }
    const packages = Object.entries(expectedArchives).map(([name, expected]) => {
      const file = join(staging, name);
      if (createHash('sha256').update(readFileSync(file)).digest('hex') !== expected)
        throw Error('Archive SHA-256 mismatch: ' + name);
      return file;
    });
    run(
      'npm',
      ['install', '--ignore-scripts', '--install-strategy=nested', '--no-audit', '--no-fund', ...packages],
      staging
    );
    const driver = join(staging, 'node_modules/architecture-harness');
    const tools = join(staging, 'node_modules/architecture-harness-greenfield-tools');
    const { installedRunner } = await import(pathToFileURL(join(driver, 'dist/driver/installation.js')));
    const { greenfieldToolchain } = await import(pathToFileURL(join(driver, 'dist/driver/greenfield.js')));
    const [packageSha256, toolPackageSha256] = Object.values(expectedArchives);
    const release = {
      producer: { repository: 'alta7700/architecture-harness', revision },
      packageSha256,
      toolPackageSha256,
      installedSha256: installedRunner()
    };
    writeFileSync(join(staging, 'runner.json'), JSON.stringify(release, null, 2) + '\n');
    writeFileSync(
      join(staging, 'toolchain.json'),
      JSON.stringify(greenfieldToolchain(tools), null, 2) + '\n'
    );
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
  else if (command === 'install-navigation' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../navigation/release.json'))));
  else if (command === 'pack-navigation' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.4.1', archives: {} }, true);
  else if (command === 'install-remote-baseline' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/remote-baseline-release.json'))));
  else if (command === 'pack-remote-baseline' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.4.3', archives: {} }, true);
  else if (command === 'install-shared-review' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/shared-review-release.json'))));
  else if (command === 'pack-shared-review' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.4.2', archives: {} }, true);
  else if (command === 'install-readiness' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/readiness-release.json'))));
  else if (command === 'pack-readiness' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.3.5', archives: {} }, true);
  else if (command === 'install-composite-receipts' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/composite-receipt-release.json'))));
  else if (command === 'pack-composite-receipts' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.3.4', archives: {} }, true);
  else if (command === 'install-receipts' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/persisted-release.json'))));
  else if (command === 'pack-receipts' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.3.3', archives: {} }, true);
  else if (command === 'install-uow' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/uow-candidate.json'))));
  else if (command === 'pack-uow' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.3.2', archives: {} }, true);
  else if (command === 'install-upgrade' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../upgrade/release.json'))));
  else if (command === 'pack-upgrade' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.3.1', archives: {} }, true);
  else if (command === 'install-postgres' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../transitions/release.json'))));
  else if (command === 'install-project' && arg && extra.length === 2 && /^[a-f0-9]{40}$/.test(extra[1])) {
    const adopted = JSON.parse(run('git', ['show', extra[1] + ':.architecture/runner.json'], extra[0]));
    const releases = [{ producer, archives }, JSON.parse(readFileSync(join(kit, '../astro/release.json')))];
    for (const profile of ['transitions', 'upgrade', 'navigation']) {
      const file = join(kit, '..', profile, 'release.json');
      if (existsSync(file)) releases.push(JSON.parse(readFileSync(file)));
    }
    releases.push(JSON.parse(readFileSync(join(kit, '../navigation/release-0.4.0.json'))));
    for (const manifest of ['uow-candidate.json', 'persisted-release.json', 'composite-receipt-release.json', 'readiness-release.json', 'shared-review-release.json', 'remote-baseline-release.json']) {
      const file = join(kit, '../transitions', manifest);
      if (existsSync(file)) releases.push(JSON.parse(readFileSync(file)));
    }
    const release = releases.find(
      (r) =>
        r.producer === adopted.producer?.revision &&
        Object.values(r.archives)[0] === adopted.packageSha256 &&
        Object.values(r.archives)[1] === adopted.toolPackageSha256
    );
    if (!release) throw Error('Target revision has not adopted a distribution published by this kit');
    await install(arg, release);
  } else if (command === 'pack-postgres' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0]))
    await install(arg, { producer: extra[0], version: '0.3.0', archives: {} }, true);
  else if (command === 'install-astro' && arg && !extra.length)
    await install(arg, JSON.parse(readFileSync(join(kit, '../astro/release.json'))));
  else if (command === 'pack-astro' && arg && extra.length === 1 && /^[a-f0-9]{40}$/.test(extra[0])) {
    const { version } = JSON.parse(readFileSync(join(kit, '../astro/release.json')));
    await install(arg, { producer: extra[0], version, archives: {} }, true);
  } else if (['workflow', 'workflow-astro', 'workflow-postgres', 'workflow-navigation'].includes(command) && !arg) {
    const revision = run('git', ['rev-parse', 'HEAD'], harness);
    const template = command === 'workflow' ? 'start' : 'astro';
    const source = run(
      'git',
      ['show', revision + ':profiles/greenfield/' + template + '/consumer.yml'],
      harness
    );
    if (!source.includes('HARNESS_KIT_REVISION')) throw Error('Missing workflow source pin');
    console.log(source.replaceAll('HARNESS_KIT_REVISION', revision));
  } else
    throw Error(
      'Usage: node setup.mjs doctor | install-remote-baseline NEW_DIRECTORY | pack-remote-baseline NEW_DIRECTORY PRODUCER_SHA | install-shared-review NEW_DIRECTORY | pack-shared-review NEW_DIRECTORY PRODUCER_SHA | install-project NEW_DIRECTORY PROJECT_DIR ACCEPTED_SHA | install-navigation NEW_DIRECTORY | pack-navigation NEW_DIRECTORY PRODUCER_SHA | workflow-navigation | install NEW_DIRECTORY | install-readiness NEW_DIRECTORY | pack-readiness NEW_DIRECTORY PRODUCER_SHA | install-composite-receipts NEW_DIRECTORY | pack-composite-receipts NEW_DIRECTORY PRODUCER_SHA | install-receipts NEW_DIRECTORY | pack-receipts NEW_DIRECTORY PRODUCER_SHA | install-uow NEW_DIRECTORY | pack-uow NEW_DIRECTORY PRODUCER_SHA | install-astro NEW_DIRECTORY | pack-astro NEW_DIRECTORY PRODUCER_SHA | workflow | workflow-astro'
    );
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
