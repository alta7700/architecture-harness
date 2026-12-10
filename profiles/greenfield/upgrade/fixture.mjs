import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { prepare } from '../astro/prepare.mjs';
import { bind } from '../astro/settings.mjs';
import { commit, json, put } from '../../../scripts/history.mjs';
import { digest } from './project.mjs';
import { releases } from './releases.mjs';

const [destination, installation, kit] = process.argv.slice(2);
const project = resolve(destination),
  checker = resolve(installation);
const read = (name) => JSON.parse(readFileSync(join(project, name)));
const cmd = (program, args) =>
  execFileSync(program, args, { cwd: project, stdio: ['ignore', 'pipe', 'inherit'] });
prepare(project, 'mixed');
cmd('git', ['checkout', '-qb', 'dev']);
cmd('git', ['remote', 'remove', 'origin']);
cmd('npm', ['ci', '--ignore-scripts', '--no-fund', '--no-audit']);
cmd('npm', ['run', 'contracts']);
bind(project, checker, 'mixed');
const tasks = read('.architecture/nx-tasks.json');
tasks.targets = ['contract', 'api-types', 'web-types', 'site-types', 'domain', 'site-pages'];
const nx = read('project.json');
for (const id of Object.keys(nx.targets)) if (!tasks.targets.includes(id)) delete nx.targets[id];
for (const id of Object.keys(tasks.requiredFiles))
  if (!tasks.targets.includes(id)) delete tasks.requiredFiles[id];
json(project, 'project.json', nx);
json(project, '.architecture/nx-tasks.json', tasks);
const setup =
  "import { runner } from 'node-pg-migrate';\nawait runner({databaseUrl:process.env.DATABASE_URL,dir:'db/migrations',direction:'up',migrationsTable:'fixture_journal'});\n";
put(project, 'scripts/upgrade-fixture-migrate.mjs', setup);
const manifest = read('package.json');
manifest.scripts['db:migrate'] = 'node scripts/upgrade-fixture-migrate.mjs';
json(project, 'package.json', manifest);
const migrations = read('.architecture/migrations.json'),
  binding = migrations.bindings.library;
binding.source = 'db/migrations/001-baseline.sql';
binding.history.table = 'public.fixture_journal';
json(project, '.architecture/migrations.json', migrations);
const own = read('.architecture/ownership.json'),
  original = 'public.library_versions';
const sql =
  readFileSync(join(project, 'db/001-baseline.sql'), 'utf8') +
  "CREATE TABLE public.library_migrations(version integer PRIMARY KEY,digest text NOT NULL);\nINSERT INTO public.library_migrations VALUES (1,'" +
  own.histories[0].rows[0].digest +
  "');\n";
rmSync(join(project, 'db/migrations/001-baseline.mjs'));
put(project, binding.source, sql);
own.migrations = { [binding.source]: digest(sql) };
for (const h of own.histories) if (h.table === original) h.table = binding.history.table;
for (const t of own.schema.tables) if (t.name === original) t.name = binding.history.table;
own.schema.tables.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
json(project, '.architecture/ownership.json', own);
const policy = read('.architecture/project.json');
const probes = read(policy.greenfield.transactionProbes);
probes.schemaFiles = [binding.source];
json(project, policy.greenfield.transactionProbes, probes);
policy.greenfield.protectedInputs.push('scripts/upgrade-fixture-migrate.mjs');
json(project, '.architecture/project.json', policy);
const workflow = readFileSync(join(kit, 'profiles/greenfield/astro/consumer.yml'), 'utf8')
  .replaceAll('HARNESS_KIT_REVISION', releases['0.2.1'].kit)
  .replace('    timeout-minutes: 50', '    timeout-minutes: 55');
put(project, '.github/workflows/architecture.yml', workflow);
put(project, '.architecture/active-change', 'move-copy-between-shelves\n');
cmd(join(project, 'node_modules/.bin/biome'), ['format', '--write', '.']);
cmd('npm', ['run', 'contracts']);
const origin = commit(project, 'Define the synthetic project and SQL migration at release 0.2.1');
json(project, '.architecture/adoption.json', {
  origin,
  reviewer: 'fixture-reviewer',
  maintainer: 'fixture-owner',
  id: 'neutral-021',
  hard: [],
  exceptions: [],
  deltas: [],
  acceptedApplication: origin,
});
const base = commit(project, 'Record the neutral historical adoption for qualification');
console.log(JSON.stringify({ base, origin, targets: tasks.targets }));
