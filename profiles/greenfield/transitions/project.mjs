import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { commit, git, json, put, read, root } from '../../../scripts/history.mjs';
import { enrollment, enrollmentPrivileges } from './fixture/enrollment.mjs';
import { approveEnrollment, authorizeTransition, implementTransition } from './history.mjs';

const readJson = (project, path) => JSON.parse(read(project, path));
const bytes = (v) => JSON.stringify(v, null, 2) + '\n';
const hash = (text) => createHash('sha256').update(text).digest('hex');
const core = '.architecture/project.json',
  own = '.architecture/ownership.json';
const tx = '.architecture/uow.json',
  probe = '.architecture/transaction-probes.json';
const api = 'apps/api/src/';
const enrollmentTrial = {
  ...enrollment,
  change: 'confirm-enrollment',
  assembly: 'EnrollmentAssembly',
  adoption: 'enrollment-rehearsal',
  migrationNames: ['002-enrollment', '003-pass'],
  secondMigration: 'CREATE TABLE public.passes',
  expectedPrivileges: enrollmentPrivileges()
};

export async function makeProject({ project, checker, designDatabase, trial = enrollmentTrial }) {
  const { change, assembly, migrationNames, secondMigration, command } = trial;
  const bootstrap = command.entry.split('#')[0];
  const participants = command.participants.map((p) => p.owner);
  const tools = join(checker, 'node_modules/architecture-harness-greenfield-tools');
  const require = createRequire(join(tools, 'package.json'));
  const { runner } = await import(pathToFileURL(require.resolve('node-pg-migrate')));
  const { readSchemaEvidence } = await import(pathToFileURL(join(tools, 'postgres-schema.mjs')));
  const { inspectCatalog, readPostgres } = await import(pathToFileURL(join(tools, 'postgres-catalog.mjs')));
  const observe = (histories) => {
    const { full, business, applied } = readSchemaEvidence(
      (sql) => readPostgres(designDatabase, sql),
      histories
    );
    return {
      catalog: { version: 1, schemaSha256: full.sha256, businessSchemaSha256: business.sha256 },
      applied,
      schema: inspectCatalog(designDatabase, histories).schema
    };
  };
  execFileSync(process.execPath, [join(root, 'profiles/greenfield/delivery/nx/prepare.mjs'), project]);
  const policy = readJson(project, core);
  policy.greenfield.toolchain = JSON.parse(readFileSync(join(checker, 'toolchain.json')));
  policy.greenfield.protectedInputs = [
    ...new Set([
      ...policy.greenfield.protectedInputs,
      'nx.json',
      'project.json',
      '.architecture/nx-tasks.json'
    ])
  ];
  cpSync(join(checker, 'runner.json'), join(project, '.architecture/runner.json'));
  cpSync(
    join(checker, 'node_modules/architecture-harness/npm-shrinkwrap.json'),
    join(project, policy.runnerLock)
  );
  json(project, core, policy);
  const ownership = readJson(project, own);
  const directory = 'db/migrations';
  const sql = trial.sql.split(secondMigration);
  if (sql.length !== 2) throw Error('Expected two independently versioned fixture migrations');
  const migrations = {
    [directory + '/' + migrationNames[0] + '.sql']: sql[0].trim() + '\n',
    [directory + '/' + migrationNames[1] + '.sql']: secondMigration + sql[1] + '\n'
  };
  const stage = mkdtempSync(join(tmpdir(), 'harness-design-schema-'));
  let expected;
  try {
    cpSync(join(project, 'db'), join(stage, 'db'), { recursive: true });
    const migrate = () =>
      runner({
        databaseUrl: designDatabase,
        dir: join(stage, directory),
        schema: 'public',
        direction: 'up',
        migrationsTable: 'library_versions',
        singleTransaction: true,
        logger: { info() {}, warn() {}, error() {}, debug() {} }
      });
    await migrate();
    ownership.databaseSchema = observe(ownership.histories).catalog;
    json(project, own, ownership);
    for (const [path, content] of Object.entries(migrations)) put(stage, path, content);
    await migrate();
    expected = observe(ownership.histories);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  const origin = commit(project, 'Bind the existing application to the PostgreSQL release');
  json(project, '.architecture/adoption.json', {
    origin,
    id: trial.adoption,
    maintainer: 'fixture-owner',
    reviewer: 'fixture-reviewer',
    hard: [],
    exceptions: [],
    deltas: []
  });
  const baseline = commit(project, 'Adopt the unchanged application and its expected schema');
  const approvalCommit = approveEnrollment(project, change, trial.obligation);
  const config = structuredClone(policy);
  for (const name of participants) {
    const dir = api + 'modules/' + name.toLowerCase();
    config.contexts[name] = { root: dir, publicEntry: dir + '/public.ts', role: 'business' };
    config.layers.public.roots.push(dir + '/public.ts');
    config.layers.repository.roots.push(dir + '/repository.ts');
    config.budgets.push({
      scope: dir,
      metric: 'distinct-imported-contexts',
      threshold: 1,
      severity: 'warning'
    });
    config.permittedContextEdges.push([name, 'Postgres'], [assembly, name]);
    ownership.contexts[name] = dir;
    ownership.requiredPaths.push(dir + '/repository.ts');
  }
  config.contexts[assembly] = { root: bootstrap, publicEntry: bootstrap, role: 'assembly' };
  config.permittedContextEdges.push([assembly, 'Postgres']);
  Object.assign(ownership.owners, trial.owners);
  Object.assign(
    ownership.migrations,
    Object.fromEntries(Object.entries(migrations).map(([p, s]) => [p, hash(s)]))
  );
  ownership.schema = expected.schema;
  ownership.databaseSchema = expected.catalog;
  ownership.histories.forEach((h, i) => {
    h.rows = expected.applied[i];
  });
  const uow = readJson(project, tx),
    probes = readJson(project, probe);
  for (const binding of [trial, ...(trial.additionalCommands ?? [])]) {
    const { command, recipe } = binding;
    uow.commands.push({ ...command, store: 'library' });
    probes.commands[command.owner + '.' + command.operation] = recipe;
  }
  probes.schemaFiles.push(...Object.keys(migrations));
  probes.grants += ' ' + trial.grants;
  const nxFile = '.architecture/nx-tasks.json',
    nx = readJson(project, nxFile);
  nx.affectedPaths.push('db/migrations/*.sql');
  const authorization = await authorizeTransition(project, {
    checker,
    change,
    approvalCommit,
    store: 'library',
    directory,
    ordered: [directory + '/001-baseline.mjs', ...Object.keys(migrations)],
    catalog: expected.catalog,
    history: ownership.histories,
    qualification: {
      seeds: [
        {
          table: 'catalog.books',
          rows: [{ book_id: 'PROBE-17', title: 'Prior edition', author: 'A. Reader' }]
        }
      ]
    },
    expectedPrivileges: trial.expectedPrivileges,
    bindings: {
      [core]: bytes(config),
      [own]: bytes(ownership),
      [tx]: bytes(uow),
      [probe]: bytes(probes),
      [nxFile]: bytes(nx)
    },
    migrations
  });
  const implementation = await implementTransition(project, authorization, () => {
    for (const [p, s] of Object.entries(trial.sources)) put(project, p, s);
    const file = 'test/architecture/dependencies.test.ts';
    const edges = {
      [bootstrap.slice(api.length, -3)]: [
        'infrastructure/postgres/unit-of-work',
        'type infrastructure/postgres/transactions',
        ...participants.map((name) => 'modules/' + name.toLowerCase() + '/public')
      ],
      ...Object.fromEntries(
        participants
          .map((name) => name.toLowerCase())
          .flatMap((name) => [
            [
              'modules/' + name + '/public',
              ['type infrastructure/postgres/transactions', 'modules/' + name + '/repository']
            ],
            ['modules/' + name + '/repository', ['type infrastructure/postgres/transactions']]
          ])
      )
    };
    const marker = 'const bindings: Record<string, string[]> = {';
    put(
      project,
      file,
      read(project, file).replace(
        marker,
        marker +
          '\n' +
          Object.entries(edges)
            .map(([key, v]) => JSON.stringify(key) + ':' + JSON.stringify(v) + ',')
            .join('\n')
      )
    );
    const tooling = 'test/tooling/migrations.test.mjs';
    put(
      project,
      tooling,
      read(project, tooling)
        .replaceAll('002-upgrade', '004-upgrade')
        .replaceAll(
          "['001-baseline'",
          "['001-baseline'," + migrationNames.map((name) => "'" + name + "'").join(',')
        )
    );
    execFileSync(
      join(root, 'examples/library/node_modules/.bin/biome'),
      ['format', '--write', ...Object.keys(trial.sources), file, tooling],
      { cwd: project }
    );
  });
  return { baseline, authorization, implementation };
}
