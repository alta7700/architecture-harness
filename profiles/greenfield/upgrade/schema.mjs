import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { command, digest, fileAt, git, jsonAt, same } from './project.mjs';

export function testConnection(value) {
  let connection;
  try { connection = new URL(value); } catch { throw Error('A disposable PostgreSQL _test database is required'); }
  if (!['postgres:', 'postgresql:'].includes(connection.protocol) ||
      !/^\/[A-Za-z0-9_]+_test$/.test(connection.pathname)) throw Error('Expected a dedicated PostgreSQL _test database');
  for (const option of connection.searchParams.keys()) {
    if (!['host', 'sslmode'].includes(option) || connection.searchParams.getAll(option).length !== 1) {
      throw Error('Unsupported PostgreSQL connection option');
    }
  }
  return connection;
}

export async function freshDatabase(adminUrl, run) {
  const admin = testConnection(adminUrl);
  const name = 'harness_upgrade_' + randomBytes(10).toString('hex') + '_test';
  const sql = (statement) => command('psql', ['-Xqw', '-d', admin.href, '-v', 'ON_ERROR_STOP=1', '-c', statement]);
  sql('CREATE DATABASE ' + name + ' TEMPLATE template0');
  const db = new URL(admin);
  db.pathname = '/' + name;
  try { return await run(db.href); }
  finally { sql('DROP DATABASE ' + name + ' WITH (FORCE)'); }
}

export async function measureSchema(project, base, installed, adminUrl) {
  const load = (file) => import(pathToFileURL(join(installed.tools, file)));
  const { migrationStore, verifyMigrationPlan, observeMigrationDatabase } = await load('postgres-migrations.mjs');
  const { inspectCatalog, readPostgres } = await load('postgres-catalog.mjs');
  const { readSchemaEvidence } = await load('postgres-schema.mjs');
  const require = createRequire(join(installed.tools, 'package.json'));
  const { runner } = await import(pathToFileURL(require.resolve('node-pg-migrate')));
  const policy = jsonAt(project, base, '.architecture/project.json');
  const ownership = jsonAt(project, base, policy.greenfield.ownership);
  const migrations = jsonAt(project, base, '.architecture/migrations.json');
  const { binding, directory } = migrationStore(migrations);
  const journal = binding.history.table;
  if (!/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(journal)) throw Error('Unsupported PostgreSQL journal');
  const projectLock = jsonAt(project, base, 'package-lock.json');
  const key = 'node_modules/node-pg-migrate';
  const integrity = require('./npm-shrinkwrap.json').packages[key]?.integrity;
  if (!integrity || projectLock.packages[key]?.integrity !== integrity) throw Error('PostgreSQL migrator lock mismatch');
  const paths = git(project, ['ls-tree', '-rz', '--name-only', base, '--', directory]).toString().split('\0').filter(Boolean);
  same(paths.sort(), Object.keys(ownership.migrations).sort(), 'Accepted SQL inventory differs from the migration directory');
  const entries = {};
  const staging = mkdtempSync(join(tmpdir(), 'harness-upgrade-migrations-'));
  try {
    for (const path of paths) {
      const file = fileAt(project, base, path);
      if (path !== directory + '/' + basename(path) || !/^\d+[-_][\w-]+\.sql$/.test(basename(path))) {
        throw Error('Upgrade baseline measurement requires reviewed versioned SQL: ' + path);
      }
      same(digest(file.bytes), ownership.migrations[path], 'Adopted migration digest differs at ' + path);
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file.bytes);
      entries[path] = { mode: file.mode, content, sha256: digest(file.bytes) };
      writeFileSync(join(staging, basename(path)), file.bytes, { flag: 'wx' });
    }
    const measure = () => freshDatabase(adminUrl, async (db) => {
      const [migrationsSchema, migrationsTable] = journal.split('.');
      await runner({ databaseUrl: db, dir: staging, schema: 'public', migrationsSchema, migrationsTable,
        direction: 'up', checkOrder: true, singleTransaction: true, logger: { info() {}, warn() {}, error() {}, debug() {} } });
      const { schema } = inspectCatalog(db, ownership.histories);
      same(schema, ownership.schema, 'Live schema differs from the accepted ownership binding');
      const journals = new Set(ownership.histories.map((history) => history.table));
      for (const table of schema.tables) {
        if (journals.has(table.name)) continue;
        const owners = ownership.owners[table.name];
        if (!Array.isArray(owners) || owners.length !== 1 || !Object.hasOwn(ownership.contexts, owners[0])) {
          throw Error('Dataset lacks a unique bound owner: ' + table.name);
        }
      }
      const observed = readSchemaEvidence((sql) => readPostgres(db, sql), ownership.histories, journal);
      const databaseSchema = { version: 1, schemaSha256: observed.full.sha256, businessSchemaSha256: observed.business.sha256 };
      const target = { ...ownership, databaseSchema };
      const plan = await verifyMigrationPlan({ base: entries, head: entries, migrations, ownership: target });
      const database = observeMigrationDatabase(db, target, databaseSchema, plan, migrations);
      return { databaseSchema, migrationSha256: plan.sha256, database };
    });
    const first = await measure();
    same(await measure(), first, 'Independently prepared PostgreSQL schema or journal differs');
    return first;
  } finally { rmSync(staging, { recursive: true, force: true }); }
}
