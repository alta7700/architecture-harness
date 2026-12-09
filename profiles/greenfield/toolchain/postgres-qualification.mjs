import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canonicalDigest, qualifiedName, readSchemaEvidence } from './postgres-schema.mjs';
import { readPostgres } from './postgres-catalog.mjs';
import { migrationStore, observeMigrationDatabase, stageMigrationInputs } from './postgres-migrations.mjs';

function quote(name) {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw Error('Unsupported PostgreSQL identifier');
  return '"' + name + '"';
}
const quoteTable = (table) => qualifiedName(table).split('.').map(quote).join('.');
async function runtime(packageRoot) {
  const require = createRequire(resolve(packageRoot, 'package.json'));
  if (require('node-pg-migrate/package.json').version !== '9.0.0')
    throw Error('Expected pinned node-pg-migrate 9.0.0');
  const { runner } = await import(pathToFileURL(require.resolve('node-pg-migrate')));
  const { Client } = createRequire(require.resolve('node-pg-migrate'))('pg');
  return { runner, Client };
}
function disposableUrl(url) {
  const target = new URL(url);
  if (
    !['postgres:', 'postgresql:'].includes(target.protocol) ||
    !/^\/[a-zA-Z0-9_]+_test$/.test(target.pathname)
  )
    throw Error('Expected a dedicated PostgreSQL database ending in _test');
  return target;
}
async function runStaged(plan, entries, migrations, runner, connection, inject) {
  disposableUrl(connection);
  const { binding, directory, id } = migrationStore(migrations);
  if (plan.directory !== directory || plan.store !== id) throw Error('Migration store mismatch');
  const [schema, journal] = qualifiedName(binding.history.table).split('.');
  const work = mkdtempSync(join(tmpdir(), 'harness-migration-stage-'));
  try {
    stageMigrationInputs(plan, entries, work);
    if (inject) inject(work);
    return await runner({
      databaseUrl: connection,
      dir: join(work, directory),
      schema: 'public',
      migrationsSchema: schema,
      migrationsTable: journal,
      direction: 'up',
      checkOrder: true,
      singleTransaction: true,
      logger: { info() {}, warn() {}, error() {}, debug() {} }
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
export async function applyMigration(plan, entries, migrations, packageRoot, connection) {
  const { runner } = await runtime(packageRoot);
  const completed = await runStaged(plan, entries, migrations, runner, connection);
  return completed.map((m) => m.name);
}

async function seed(client, seeds, ownership) {
  if (!Array.isArray(seeds) || !seeds.length)
    throw Error('Reviewed representative upgrade seeds are required');
  for (const { table, rows } of seeds) {
    if (!Object.hasOwn(ownership.owners, table) || !Array.isArray(rows) || !rows.length)
      throw Error('Invalid upgrade seed for an existing owned table: ' + table);
    for (const row of rows) {
      const cols = Object.keys(row);
      if (!cols.length) throw Error('An upgrade seed must name columns');
      await client.query(
        'INSERT INTO ' +
          quoteTable(table) +
          ' (' +
          cols.map(quote).join(',') +
          ') VALUES (' +
          cols.map((_, i) => '$' + (i + 1)).join(',') +
          ')',
        cols.map((col) => row[col])
      );
    }
  }
}
function sample(url, tables) {
  const result = {};
  for (const table of tables) {
    const sql =
      "SELECT jsonb_build_object('count', count(*), 'rows', coalesce(jsonb_agg(to_jsonb(r) ORDER BY to_jsonb(r)::text COLLATE \"C\"),'[]')) FROM " +
      quoteTable(table) +
      ' r';
    const rows = JSON.parse(readPostgres(url, sql));
    result[table] = { count: rows.count, sha256: canonicalDigest(rows.rows) };
  }
  return result;
}
function oldProjection(catalog, original) {
  const names = new Set(original.relations.map((row) => row.name));
  return Object.fromEntries(
    Object.entries(catalog).map(([group, rows]) => [
      group,
      rows.filter((row) => {
        if (group === 'unsupported') return true;
        if (
          group === 'triggers' &&
          row.tgisinternal &&
          row.constraint_relation &&
          !names.has(row.constraint_relation)
        )
          return false; // A child's new FK creates parent-side internal triggers.
        if (group === 'relations') return names.has(row.name);
        if (group === 'sequences') return names.has(row.owner_table);
        if (group === 'inheritance') return names.has(row.child);
        return names.has(row.relation);
      })
    ])
  );
}
function schemaAt(url, ownership) {
  return readSchemaEvidence((query) => readPostgres(url, query), ownership.histories);
}
function compareRetention(before, after, key) {
  if (!isDeepStrictEqual(before, after)) throw Error('PostgreSQL qualification differs: ' + key);
}

// The three databases are created by this invocation. The connection supplied by the caller is only the admin target.
export async function qualifyMigration(input, connection) {
  const {
    basePlan,
    headPlan,
    baseEntries,
    headEntries,
    baseOwnership,
    ownership,
    transition,
    migrations,
    packageRoot
  } = input;
  const adminUrl = disposableUrl(connection);
  if (!headPlan.added.length) throw Error('A schema transition needs at least one new migration');
  const { Client, runner } = await runtime(packageRoot);
  const admin = new Client({ connectionString: adminUrl.href });
  await admin.connect();
  const created = [];
  async function fresh(kind) {
    const name = 'harness_' + randomBytes(8).toString('hex') + '_' + kind + '_test';
    await admin.query('CREATE DATABASE ' + quote(name) + ' TEMPLATE template0');
    created.push(name);
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    return url.href;
  }
  const observeOld = (url) =>
    observeMigrationDatabase(url, baseOwnership, baseOwnership.databaseSchema, basePlan, migrations);
  async function prepareOld(url) {
    await runStaged(basePlan, baseEntries, migrations, runner, url);
    observeOld(url);
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      await seed(client, transition.qualification?.seeds, baseOwnership);
    } finally {
      await client.end();
    }
  }
  const oldTables = Object.keys(baseOwnership.owners).sort(),
    allTables = Object.keys(ownership.owners).sort();
  const observe = (url) => observeMigrationDatabase(url, ownership, transition.catalog, headPlan, migrations);
  async function stableRerun(url) {
    const first = observe(url),
      rows = sample(url, allTables);
    const rerun = await runStaged(headPlan, headEntries, migrations, runner, url);
    compareRetention([], rerun, 'unexpected reapplied migration');
    compareRetention(first, observe(url), 'repeated schema or history');
    compareRetention(rows, sample(url, allTables), 'repeated data');
    return { observation: first, rows, repeated: true };
  }
  try {
    const clean = await fresh('clean');
    await runStaged(headPlan, headEntries, migrations, runner, clean);
    const cleanInstall = await stableRerun(clean);

    const upgrade = await fresh('upgrade');
    await prepareOld(upgrade);
    const priorData = sample(upgrade, oldTables),
      priorSchema = schemaAt(upgrade, baseOwnership);
    await runStaged(headPlan, headEntries, migrations, runner, upgrade);
    compareRetention(priorData, sample(upgrade, oldTables), 'existing seeded data after upgrade');
    const upgraded = await stableRerun(upgrade);
    compareRetention(cleanInstall.observation, upgraded.observation, 'clean install and upgrade');
    const observed = schemaAt(upgrade, ownership);
    compareRetention(
      oldProjection(priorSchema.business.catalog, priorSchema.business.catalog),
      oldProjection(observed.business.catalog, priorSchema.business.catalog),
      'baseline business objects'
    );

    const rollback = await fresh('rollback');
    await prepareOld(rollback);
    const initialData = sample(rollback, oldTables);
    const initial = observeOld(rollback);
    const firstFile = headPlan.added[0];
    const { additiveSql } = await import('./postgres-ddl.mjs');
    const [firstTable] = await additiveSql(headEntries[firstFile].content);
    if (!firstTable) throw Error('A first migration must create a witness table for batch rollback');
    let witnessedFailure = false;
    try {
      await runStaged(headPlan, headEntries, migrations, runner, rollback, (work) => {
        // Only this disposable adverse run introduces a verifier-owned second migration fault.
        // Locking the first addition would fail with a different SQLSTATE if it had not actually run.
        const firstVersion = headPlan.ordered.find((row) => row.path === firstFile).version;
        const second =
          headPlan.added[1] ?? headPlan.directory + '/' + (firstVersion + 1) + '-harness-fault.sql';
        if (headPlan.added[1]) unlinkSync(join(work, second));
        writeFileSync(
          join(work, second),
          'LOCK TABLE ' + quoteTable(firstTable) + ' IN ACCESS SHARE MODE; SELECT 1 / 0;',
          { mode: 0o400, flag: 'wx' }
        );
      });
    } catch (error) {
      if (error.code !== '22012') throw error;
      witnessedFailure = true;
    }
    if (!witnessedFailure) throw Error('The second migration did not fail as expected');
    compareRetention(initial, observeOld(rollback), 'failed upgrade schema and history');
    compareRetention(initialData, sample(rollback, oldTables), 'failed upgrade data');
    return {
      version: 1,
      planSha256: headPlan.sha256,
      cleanInstall,
      upgraded,
      rollback: { sqlstate: '22012', firstTable, before: initial, retained: initialData }
    };
  } finally {
    try {
      for (const name of created) await admin.query('DROP DATABASE ' + quote(name) + ' WITH (FORCE)');
    } finally {
      await admin.end();
    }
  }
}
