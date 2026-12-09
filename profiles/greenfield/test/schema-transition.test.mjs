import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { readPostgres } from '../toolchain/postgres-catalog.mjs';
import { readSchemaEvidence } from '../toolchain/postgres-schema.mjs';
import { additiveSql } from '../toolchain/postgres-ddl.mjs';
import { verifyMigrationPlan, observeMigrationDatabase } from '../toolchain/postgres-migrations.mjs';
import { qualifyMigration, applyMigration } from '../toolchain/postgres-qualification.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(root, '../toolchain');
const fixture = ['001-entries.sql', '002-passes.sql', '003-enrollments.sql'];
const paths = fixture.map((name) => 'db/migrations/' + name);
const migration = {
  stores: [{ id: 'events', engine: 'postgresql' }],
  bindings: {
    events: {
      tool: 'node-pg-migrate',
      version: '9.0.0',
      source: paths[0],
      history: { table: 'public.versions', column: 'name', version: '001-entries' }
    }
  }
};
function entry(content) {
  return { mode: '100644', content, sha256: createHash('sha256').update(content).digest('hex') };
}
const head = Object.fromEntries(
  paths.map((path, i) => [path, entry(readFileSync(join(root, 'schema-transition', fixture[i]), 'utf8'))])
);
const base = { [paths[0]]: head[paths[0]] };
function ownership(files, tables) {
  return {
    contexts: { Registry: 'src/registry', Access: 'src/access' },
    owners: tables,
    schema: { tables: Object.keys(tables).map((name) => ({ name })) },
    migrations: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.sha256])),
    histories: [
      {
        table: 'public.versions',
        columns: ['name'],
        rows: Object.keys(files).map((file) => ({ name: file.split('/').pop().slice(0, -4) }))
      }
    ],
    databaseSchema: { version: 1, schemaSha256: '0'.repeat(64), businessSchemaSha256: '0'.repeat(64) }
  };
}
const old = ownership(base, { 'public.entries': ['Registry'] });
const current = ownership(head, {
  ...old.owners,
  'public.passes': ['Access'],
  'public.enrollments': ['Registry']
});
const transition = {
  store: 'events',
  directory: 'db/migrations',
  ordered: paths,
  migrationAdditions: paths.slice(1).map((path) => ({ path, sha256: head[path].sha256 })),
  history: current.histories,
  catalog: current.databaseSchema,
  qualification: { seeds: [{ table: 'public.entries', rows: [{ id: 7, name: 'fixture entry' }] }] }
};
const candidate = () => ({
  base,
  head,
  migrations: migration,
  baseOwnership: old,
  ownership: current,
  transition
});

test('inventory checks the entire directory against approved additions before execution', async () => {
  const ordinary = { base, head, migrations: migration, ownership: old };
  await assert.rejects(verifyMigrationPlan(ordinary), /Unlisted migration/);
  const approved = await verifyMigrationPlan(candidate());
  assert.deepEqual(approved.added, paths.slice(1));
  assert.deepEqual(
    approved.ordered.map((r) => r.version),
    [1, 2, 3]
  );
  const vary = (path, replacement) => ({ ...candidate(), head: { ...head, [path]: replacement } });
  await assert.rejects(
    verifyMigrationPlan(vary(paths[1], entry('CREATE TABLE public.other(id int);'))),
    /mismatched/
  );
  await assert.rejects(
    verifyMigrationPlan(vary(paths[1], { ...head[paths[1]], mode: '120000' })),
    /mismatched/
  );
  await assert.rejects(verifyMigrationPlan(vary('db/migrations/nested/004.sql', entry(''))), /Unlisted/);
  await assert.rejects(
    verifyMigrationPlan({ ...candidate(), transition: { ...transition, ordered: [...paths].reverse() } }),
    /differs/
  );
  await assert.rejects(verifyMigrationPlan({ ...candidate(), head: base }), /Missing or mismatched/);
  const timestampEntries = Object.fromEntries([
    ['db/migrations/20261209091011234-before.sql', entry('CREATE TABLE public.first(id integer);')],
    ['db/migrations/20261209091011235-after.sql', entry('CREATE TABLE public.second(id integer);')]
  ]);
  const timestampStore = structuredClone(migration);
  timestampStore.bindings.events.source = Object.keys(timestampEntries)[0];
  const timestampPlan = await verifyMigrationPlan({
    base: timestampEntries,
    head: timestampEntries,
    migrations: timestampStore,
    ownership: ownership(timestampEntries, { 'public.first': ['Registry'], 'public.second': ['Access'] })
  });
  assert.deepEqual(
    timestampPlan.ordered.map((r) => r.version),
    [Date.parse('2026-12-09T09:10:11.234Z'), Date.parse('2026-12-09T09:10:11.235Z')]
  );
});
test('SQL grammar permits ordinary constraints and rejects unsupported additive inputs', async () => {
  const initial = new Set(['public.entries']);
  for (const sql of [
    'ALTER TABLE public.entries ADD COLUMN label text',
    'CREATE TABLE public.entries(id integer)',
    'CREATE TABLE public.other (id integer REFERENCES public.entries ON DELETE CASCADE)',
    'CREATE TABLE public.other(label text DEFAULT current_user)',
    'CREATE INDEX on_existing ON public.entries(id)',
    'CREATE TABLE public.other(id integer); -- footer\n-- Down Migration\nDROP TABLE public.other',
    'CREATE TABLE public.other(id integer CHECK (length(id::text)>1))'
  ]) {
    await assert.rejects(additiveSql(sql, new Set(), initial));
  }
  const created = new Set();
  for (const path of paths.slice(1)) await additiveSql(head[path].content, created, initial);
  assert.deepEqual([...created], ['public.passes', 'public.enrollments']);
});
test('PostgreSQL 18 compares three independent paths with its real migration journal', async (t) => {
  const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
  const pass = randomBytes(18).toString('hex');
  const id = docker(
    'run',
    '--rm',
    '-d',
    '-p',
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_PASSWORD=' + pass,
    '-e',
    'POSTGRES_DB=admin_test',
    image
  );
  t.after(() => docker('stop', '-t', '1', id));
  for (let i = 0; ; i++) {
    try {
      docker('exec', id, 'pg_isready', '-qh', '127.0.0.1', '-U', 'postgres');
      break;
    } catch (error) {
      if (i === 120) throw error;
      await setTimeout(200);
    }
  }
  const port = docker('port', id, '5432/tcp').split(':').pop();
  const url = (db) => 'postgresql://postgres:' + pass + '@127.0.0.1:' + port + '/' + db;
  for (const name of ['initial_test', 'expected_test', 'wrong_test', 'library_test', 'numeric_order_test'])
    docker('exec', id, 'createdb', '-U', 'postgres', name);
  const oldPlan = await verifyMigrationPlan({ base, head: base, migrations: migration, ownership: old });
  const newPlan = await verifyMigrationPlan(candidate());
  async function measure(plan, files, db, owner, bindings = migration) {
    await applyMigration(plan, files, bindings, packageRoot, url(db));
    const { full, business, applied } = readSchemaEvidence((q) => readPostgres(url(db), q), owner.histories);
    assert.deepEqual(
      applied,
      owner.histories.map((h) => h.rows)
    );
    return { version: 1, schemaSha256: full.sha256, businessSchemaSha256: business.sha256 };
  }
  old.databaseSchema = await measure(oldPlan, base, 'initial_test', old);
  current.databaseSchema = transition.catalog = await measure(newPlan, head, 'expected_test', current);
  assert.notEqual(old.databaseSchema.businessSchemaSha256, current.databaseSchema.businessSchemaSha256);
  const observed = await qualifyMigration(
    {
      basePlan: oldPlan,
      headPlan: newPlan,
      baseEntries: base,
      headEntries: head,
      baseOwnership: old,
      ownership: current,
      transition,
      migrations: migration,
      packageRoot
    },
    url('admin_test')
  );
  assert.equal(observed.rollback.sqlstate, '22012');
  assert.equal(observed.upgraded.rows['public.entries'].count, 1);
  assert.equal(observed.cleanInstall.rows['public.entries'].count, 0);
  assert.deepEqual(observed.cleanInstall.observation, observed.upgraded.observation);
  const numericFiles = {
    'db/migrations/2-entries.sql': head[paths[0]],
    'db/migrations/10-passes.sql': head[paths[1]]
  };
  const numericBinding = structuredClone(migration);
  numericBinding.bindings.events.source = 'db/migrations/2-entries.sql';
  numericBinding.bindings.events.history.version = '2-entries';
  const numericOwner = ownership(numericFiles, {
    'public.entries': ['Registry'],
    'public.passes': ['Access']
  });
  numericOwner.histories[0].rows = [{ name: '10-passes' }, { name: '2-entries' }];
  const numericPlan = await verifyMigrationPlan({
    base: numericFiles,
    head: numericFiles,
    migrations: numericBinding,
    ownership: numericOwner
  });
  numericOwner.databaseSchema = await measure(
    numericPlan,
    numericFiles,
    'numeric_order_test',
    numericOwner,
    numericBinding
  );
  const numeric = observeMigrationDatabase(
    url('numeric_order_test'),
    numericOwner,
    numericOwner.databaseSchema,
    numericPlan,
    numericBinding
  );
  assert.deepEqual(numeric.applied[0], numericOwner.histories[0].rows);
  assert.deepEqual(numeric.appliedOrder, ['2-entries', '10-passes']);
  const withOne = Object.fromEntries(Object.entries(head).slice(0, 2));
  const oneOwner = ownership(withOne, { ...old.owners, 'public.passes': ['Access'] });
  const oneTransition = {
    ...transition,
    ordered: paths.slice(0, 2),
    migrationAdditions: transition.migrationAdditions.slice(0, 1),
    history: oneOwner.histories,
    catalog: oneOwner.databaseSchema
  };
  const onePlan = await verifyMigrationPlan({
    ...candidate(),
    head: withOne,
    ownership: oneOwner,
    transition: oneTransition
  });
  oneOwner.databaseSchema = oneTransition.catalog = await measure(onePlan, withOne, 'wrong_test', oneOwner);
  const one = await qualifyMigration(
    {
      basePlan: oldPlan,
      headPlan: onePlan,
      baseEntries: base,
      headEntries: withOne,
      baseOwnership: old,
      ownership: oneOwner,
      transition: oneTransition,
      migrations: migration,
      packageRoot
    },
    url('admin_test')
  );
  assert.equal(one.rollback.firstTable, 'public.passes');
  const observeAt = (db, owner, plan) =>
    observeMigrationDatabase(url(db), owner, owner.databaseSchema, plan, migration);
  // A column-only drift is invisible to the original ownership schema inventory.
  docker(
    'exec',
    id,
    'psql',
    '-Xq',
    '-U',
    'postgres',
    '-d',
    'initial_test',
    '-c',
    'ALTER TABLE entries ADD COLUMN label text'
  );
  assert.throws(() => observeAt('initial_test', old, oldPlan), /differs from the accepted catalog/);
  assert.throws(() => observeAt('initial_test', current, newPlan), /journal differs/);
  const mutate = (sql) => docker('exec', id, 'psql', '-Xq', '-U', 'postgres', '-d', 'wrong_test', '-c', sql);
  mutate("UPDATE public.versions SET run_on = '2000-01-01' WHERE name = '002-passes'");
  assert.throws(() => observeAt('wrong_test', oneOwner, onePlan), /migration order differs/);
  mutate("UPDATE public.versions SET run_on = '2099-01-01' WHERE name = '002-passes'");
  assert.deepEqual(observeAt('wrong_test', oneOwner, onePlan).appliedOrder, ['001-entries', '002-passes']);
  for (const [change, restore] of [
    ['CREATE INDEX entry_name_idx ON public.entries(name)', 'DROP INDEX public.entry_name_idx'],
    [
      'ALTER TABLE public.entries ADD CHECK (id>=0)',
      'ALTER TABLE public.entries DROP CONSTRAINT entries_id_check'
    ],
    [
      'ALTER TABLE public.entries ENABLE ROW LEVEL SECURITY',
      'ALTER TABLE public.entries DISABLE ROW LEVEL SECURITY'
    ]
  ]) {
    mutate(change);
    assert.throws(() => observeAt('wrong_test', oneOwner, onePlan), /differs from the accepted catalog/);
    mutate(restore);
    observeAt('wrong_test', oneOwner, onePlan);
  }
  mutate("CREATE TYPE public.unbound_tag AS ENUM ('plain')");
  assert.throws(() => observeAt('wrong_test', oneOwner, onePlan), /Unsupported PostgreSQL catalog object/);
  const read = (rel) => JSON.parse(readFileSync(join(root, '../../..', rel), 'utf8'));
  const libraryOwner = read('profiles/greenfield/test/library-profile/ownership.json');
  const libraryBinding = read('examples/library/.architecture/migrations.json');
  const libraryFiles = Object.fromEntries(
    Object.keys(libraryOwner.migrations).map((path) => [
      path,
      entry(readFileSync(join(root, '../../../examples/library', path), 'utf8'))
    ])
  );
  libraryOwner.databaseSchema = old.databaseSchema;
  const libraryPlan = await verifyMigrationPlan({
    base: libraryFiles,
    head: libraryFiles,
    migrations: libraryBinding,
    ownership: libraryOwner
  });
  const libraryCatalog = await measure(
    libraryPlan,
    libraryFiles,
    'library_test',
    libraryOwner,
    libraryBinding
  );
  assert.deepEqual(libraryCatalog, {
    version: 1,
    schemaSha256: '62d2ce79419d9e22cdbb5fcc734fa74db4d9fbf1df5736d29faef019c38d1269',
    businessSchemaSha256: '543e5477dfc4064cbe7238e98f12d10c3996c8628d473a9e8e8cbc97d0ed9a0b'
  });
});
