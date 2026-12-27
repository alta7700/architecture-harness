import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { command, digest, fileAt, git, jsonAt, same } from './project.mjs';

const latest = JSON.parse(readFileSync(new URL('./release.json', import.meta.url)));
export const releases = {
  '0.3.1': {
    kit: '5d24373b7890a2d26ae1482840f87fa4b70bee97',
    producer: latest.producer,
    driver: latest.archives['architecture-harness-0.3.1.tgz'],
    tools: latest.archives['architecture-harness-greenfield-tools-0.3.1.tgz'],
    manifest: 'profiles/greenfield/upgrade/release.json',
    install: 'install-upgrade',
  },
  '0.2.1': {
    kit: '8b2ca4977248c678f86e39fa0ea3fda110b203e0',
    producer: '75b4867551e5727e25f4a28e24689c24993922dd',
    driver: 'ddbbe37c27df3851c282e5f199a50b1007f826b941b607fb4fd1474beda18f23',
    tools: 'e432de750756884215f267ceab0c9fc74f231b4c189c5a8384a35a2f8f413386',
    manifest: 'profiles/greenfield/astro/release.json',
    install: 'install-astro',
  },
  '0.3.0': {
    kit: '0095f7a54e153a076cb896b598412d0f7ca22893',
    producer: '88bf2d3d5f08d22edcb6024c1ebd10dfb5169d1a',
    driver: 'f8ed1950f511fc4c190775ea072fb52fedd9e71259e3e167f1c5a65d833da28b',
    tools: 'cd3377885cc5aa8d68c6558212863920bc90cbb19fc393834469defbcf21b6e3',
    manifest: 'profiles/greenfield/transitions/release.json',
    install: 'install-postgres',
  },
};
export function versionOf(runner) {
  for (const [version, pin] of Object.entries(releases)) {
    if (
      runner.producer?.repository === 'alta7700/architecture-harness' &&
      runner.producer.revision === pin.producer &&
      runner.packageSha256 === pin.driver &&
      runner.toolPackageSha256 === pin.tools
    )
      return version;
  }
  throw Error('The adopted distribution does not match the supported release catalog');
}

export function installRelease(mirror, temp, version) {
  if (!Object.hasOwn(releases, version)) throw Error('Unsupported Harness release');
  const pin = releases[version];
  const kit = join(temp, 'kit-' + version),
    checker = join(temp, 'checker-' + version);
  // Only Git objects are cached across invocations. Both working trees and installs are freshly materialized.
  command('git', ['clone', '--quiet', '--local', '--no-checkout', '--', mirror, kit]);
  git(kit, ['checkout', '--quiet', '--detach', pin.kit]);
  const manifest = jsonAt(kit, pin.kit, pin.manifest);
  same(
    manifest,
    {
      producer: pin.producer,
      version,
      archives: {
        ['architecture-harness-' + version + '.tgz']: pin.driver,
        ['architecture-harness-greenfield-tools-' + version + '.tgz']: pin.tools,
      },
    },
    'Mismatch in upstream release manifest for ' + version,
  );
  command(process.execPath, [join(kit, 'profiles/greenfield/start/setup.mjs'), pin.install, checker], {
    cwd: kit,
  });
  for (const [file, hash] of Object.entries(manifest.archives)) {
    same(digest(readFileSync(join(checker, file))), hash, 'Archive digest mismatch for ' + file);
  }
  const runner = JSON.parse(readFileSync(join(checker, 'runner.json')));
  same(versionOf(runner), version, 'Installation returned the wrong release');
  return {
    version,
    kit,
    checker,
    runner,
    toolchain: JSON.parse(readFileSync(join(checker, 'toolchain.json'))),
    lock: readFileSync(join(checker, 'node_modules/architecture-harness/npm-shrinkwrap.json')),
    tools: join(checker, 'node_modules/architecture-harness-greenfield-tools'),
  };
}

export function verifyReleasePins(project, base, installed) {
  const adoption = jsonAt(project, base, '.architecture/adoption.json');
  if (!/^[a-f0-9]{40}$/.test(adoption.origin)) throw Error('Missing adopted origin');
  git(project, ['merge-base', '--is-ancestor', adoption.origin, base]);
  for (const sha of [base, adoption.origin]) {
    const policy = jsonAt(project, sha, '.architecture/project.json');
    same(jsonAt(project, sha, '.architecture/runner.json'), installed.runner, 'Runner differs at ' + sha);
    same(policy.greenfield.toolchain, installed.toolchain, 'Toolchain differs at ' + sha);
    if (!['npm-shrinkwrap.json', '.architecture/runner-shrinkwrap.json'].includes(policy.runnerLock)) {
      throw Error('Unsupported adopted runner lock');
    }
    same(fileAt(project, sha, policy.runnerLock).bytes, installed.lock, 'Runner lock differs at ' + sha);
  }
  return adoption;
}

export function verifyCurrent(project, base, installed) {
  const adoption = verifyReleasePins(project, base, installed);
  const entry = fileURLToPath(new URL('./source-policy.mjs', import.meta.url));
  const evidence = JSON.parse(
    command(process.execPath, [entry, installed.checker, base], {
      cwd: project,
      env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: '1' },
    }),
  );
  if (evidence.problems.length || evidence.findings.length) {
    throw Error(
      'Source adoption is incomplete: ' +
        [...evidence.problems, ...evidence.findings.map((f) => f.location)].join(', '),
    );
  }
  const config = jsonAt(project, adoption.origin, '.architecture/project.json').greenfield;
  const ownership = jsonAt(project, adoption.origin, config.ownership);
  for (const path of [
    '.architecture/migrations.json',
    '.architecture/nx-tasks.json',
    ...Object.keys(ownership.migrations),
  ]) {
    const original = fileAt(project, adoption.origin, path);
    same(fileAt(project, base, path), original, 'Upgrade input differs from adopted origin at ' + path);
    if (Object.hasOwn(ownership.migrations, path)) {
      same(
        digest(original.bytes),
        ownership.migrations[path],
        'Adoption has an inconsistent migration digest at ' + path,
      );
    }
  }
  return adoption;
}
