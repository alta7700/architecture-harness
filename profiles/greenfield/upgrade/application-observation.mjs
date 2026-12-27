import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest, fileAt, git, jsonAt, same } from './project.mjs';
import { releases, versionOf } from './releases.mjs';

const [repo, base, origin, checker] = process.argv.slice(2);
git(repo, ['merge-base', '--is-ancestor', base, origin]);
const pin = jsonAt(repo, origin, '.architecture/runner.json'),
  version = versionOf(pin),
  release = releases[version];
const modules = join(checker, 'node_modules');
const driver = join(modules, 'architecture-harness/dist/driver');
const tools = join(modules, 'architecture-harness-greenfield-tools');
const load = (path) => import(pathToFileURL(path));
const { verifyInstallation } = await load(join(driver, 'installation.js'));
const { greenfieldToolchain } = await load(join(driver, 'greenfield.js'));
const { verifyMigrationPlan, observeMigrationDatabase } = await load(join(tools, 'postgres-migrations.mjs'));
const installation = verifyInstallation(readFileSync(join(checker, 'runner.json')));
same(installation, pin, 'Application verification distribution differs from proposed pin');
for (const [name, sha] of [
  ['architecture-harness', release.driver],
  ['architecture-harness-greenfield-tools', release.tools],
])
  same(
    digest(readFileSync(join(checker, name + '-' + version + '.tgz'))),
    sha,
    'Application archive mismatch',
  );
const policy = jsonAt(repo, origin, '.architecture/project.json'),
  toolchain = greenfieldToolchain(tools);
same(toolchain, policy.greenfield.toolchain, 'Application analyzer installation differs from proposal');
const binding = jsonAt(repo, origin, policy.greenfield.ownership),
  migrations = jsonAt(repo, base, '.architecture/migrations.json');
const entries = {};
for (const name of Object.keys(binding.migrations)) {
  const { mode, bytes } = fileAt(repo, base, name);
  same(fileAt(repo, origin, name), { mode, bytes }, 'Application migration changed');
  entries[name] = { mode, content: bytes.toString(), sha256: digest(bytes) };
}
const plan = await verifyMigrationPlan({ base: entries, head: entries, migrations, ownership: binding });
const database = observeMigrationDatabase(
  process.env.DATABASE_URL,
  binding,
  binding.databaseSchema,
  plan,
  migrations,
);
console.log(
  JSON.stringify({ base, origin, installation, toolchain, database, migrationSha256: plan.sha256 }),
);
