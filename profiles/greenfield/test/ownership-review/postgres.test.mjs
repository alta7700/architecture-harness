import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { recordObservation } from '../evidence.mjs';
import { after, before, beforeEach, test } from 'node:test';
import { toolPath } from '../tools.mjs';

const migrationPath = 'migrations/001.sql';
const migration = `CREATE SCHEMA catalog;
CREATE SCHEMA storage;
CREATE TABLE catalog.titles(id integer PRIMARY KEY);
ALTER TABLE catalog.titles ENABLE ROW LEVEL SECURITY;
CREATE TABLE storage.bins(id integer PRIMARY KEY, label text NOT NULL);
CREATE TABLE public.versions(version text PRIMARY KEY, sha256 text NOT NULL);
`;
const hash = (source) => createHash('sha256').update(source).digest('hex');
const acceptedHash = hash(migration);
const storagePath = 'src/modules/storage/repository.ts';
const catalogPath = 'src/modules/catalog/public.ts';
const binding = {
  contexts: { Storage: 'src/modules/storage', Catalog: 'src/modules/catalog' },
  owners: { 'storage.bins': ['Storage'], 'catalog.titles': ['Catalog'] },
  requiredPaths: [storagePath, catalogPath],
  transports: {},
  externals: ['pg'],
  migrations: { [migrationPath]: acceptedHash },
  histories: [
    {
      table: 'public.versions',
      columns: ['version', 'sha256'],
      rows: [{ version: migrationPath, sha256: acceptedHash }]
    }
  ],
  schema: {
    tables: [
      { name: 'catalog.titles', kind: 'r', rls: true },
      { name: 'public.versions', kind: 'r', rls: false },
      { name: 'storage.bins', kind: 'r', rls: false }
    ],
    triggers: [],
    rules: [],
    foreignKeys: [],
    inheritance: []
  }
};
const write = `import type { PoolClient } from 'pg';
export function rename(client: PoolClient, label: string) {
  return client.query('UPDATE storage.bins SET label = $1 WHERE id = $2', [label, 11]);
}`;
const worker = toolPath('worker');
const dbName = 'own01_' + randomUUID().replaceAll('-', '') + '_test';
let admin;
let target;
let created = false;

function sql(database, statement) {
  const run = spawnSync('psql', ['-XAtqw', '-v', 'ON_ERROR_STOP=1'], {
    input: statement,
    env: {
      ...process.env,
      PGDATABASE: decodeURIComponent(database.pathname.slice(1)),
      PGHOST: database.searchParams.get('host') ?? database.hostname,
      PGPORT: database.port || '5432',
      PGUSER: decodeURIComponent(database.username),
      PGPASSWORD: decodeURIComponent(database.password)
    },
    encoding: 'utf8',
    timeout: 10000
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim();
}

before(() => {
  assert.ok(
    process.env.OWN01_REVIEW_ADMIN_URL,
    'Set OWN01_REVIEW_ADMIN_URL to a disposable PostgreSQL 18 database ending in _test'
  );
  admin = new URL(process.env.OWN01_REVIEW_ADMIN_URL);
  assert.ok(['postgres:', 'postgresql:'].includes(admin.protocol) && /_test$/.test(admin.pathname));
  assert.match(sql(admin, "SELECT current_setting('server_version_num');"), /^18\d{4}$/);
  target = new URL(admin);
  target.pathname = '/' + dbName;
  sql(admin, 'CREATE DATABASE ' + dbName + ' TEMPLATE template0;');
  created = true;
  sql(
    target,
    migration + "INSERT INTO public.versions VALUES ('" + migrationPath + "', '" + acceptedHash + "');"
  );
});

after(() => {
  if (created) sql(admin, 'DROP DATABASE ' + dbName + ';');
});

let caseName, attempt;
beforeEach((context) => {
  caseName = context.name;
  attempt = 0;
});
function observe({
  declaration = binding,
  source = write,
  sourcePath = storagePath,
  migrationSource = migration
} = {}) {
  const files = { [storagePath]: 'export {};', [catalogPath]: 'export {};', [sourcePath]: source };
  const run = spawnSync(process.execPath, [worker, 'ownership'], {
    env: { PATH: process.env.PATH, HARNESS_POSTGRES_URL: target.href },
    input: JSON.stringify({
      binding: declaration,
      files,
      migrationFiles: { [migrationPath]: migrationSource }
    }),
    encoding: 'utf8',
    timeout: 15000
  });
  assert.ifError(run.error);
  const report = JSON.parse(run.stdout);
  assert.equal(run.status, report.exit);
  assert.equal(report.catalog?.database, dbName);
  recordObservation('ownership', caseName + ' ' + ++attempt, report, run.status);
  return report;
}

test('the owner can write with matching source, schema and applied history', () => {
  const report = observe();
  assert.deepEqual(report.gaps, []);
  assert.equal(report.exit, 0);
  assert.ok(report.witnesses.some((w) => w.actor === 'Storage' && w.table === 'storage.bins'));
});

test('the same statement from Catalog has a confirmed owner violation', () => {
  const report = observe({ sourcePath: catalogPath });
  assert.deepEqual(report.gaps, []);
  assert.equal(report.exit, 1);
  assert.ok(
    report.blocking.some((w) => w.actor === 'Catalog' && w.owner === 'Storage' && w.table === 'storage.bins')
  );
});

test('changed migration bytes leave a gap even with a matching database ledger', () => {
  const report = observe({ migrationSource: migration + '\n' });
  assert.equal(report.exit, 2);
  assert.ok(report.gaps.some((g) => g.location === migrationPath));
});

test('a different ledger value leaves a gap even with matching migration bytes', () => {
  sql(target, "UPDATE public.versions SET sha256 = '" + hash('different applied source') + "';");
  try {
    const report = observe();
    assert.equal(report.exit, 2);
    assert.ok(report.gaps.some((g) => g.location === 'public.versions'));
  } finally {
    sql(target, "UPDATE public.versions SET sha256 = '" + acceptedHash + "';");
  }
});

test('an unclassified read policy produces a located coverage gap', () => {
  const source = `import type { PoolClient } from 'pg';
export function read(client: PoolClient) {
  return client.query('SELECT id FROM catalog.titles');
}`;
  const report = observe({ source, sourcePath: catalogPath });
  assert.equal(report.exit, 2);
  assert.ok(
    report.gaps.some((g) => g.location === catalogPath + ':3' && g.reason.includes('catalog.titles'))
  );
});

test('each business dataset has an owning context even without a current writer', () => {
  const declaration = structuredClone(binding);
  delete declaration.owners['catalog.titles'];
  const report = observe({ declaration });
  assert.equal(report.exit, 2);
  assert.ok(report.gaps.some((g) => JSON.stringify(g).includes('catalog.titles')));
});

test('finite SQL choices, known foreign effects and incomplete sites preserve their own evidence', () => {
  const bounded = write.replace(
    "'UPDATE storage.bins SET label = $1 WHERE id = $2'",
    "label ? 'UPDATE storage.bins SET label = $1 WHERE id = $2' : 'UPDATE storage.bins SET label = $1 WHERE id = $2 RETURNING id'"
  );
  assert.equal(observe({ source: bounded }).exit, 0);
  const source = write.replace('  return client.query', '  client.query(label);\n  return client.query');
  const combined = observe({ source, sourcePath: catalogPath });
  assert.equal(combined.exit, 2);
  assert.ok(combined.gaps.length);
  assert.ok(combined.blocking.some((b) => b.table === 'storage.bins'));
});

test('both sides of a disposable ownership reassignment use the changed binding', () => {
  const declaration = structuredClone(binding);
  declaration.owners['storage.bins'] = ['Catalog'];
  assert.equal(observe({ declaration, sourcePath: catalogPath }).exit, 0);
  assert.equal(observe({ declaration, sourcePath: storagePath }).exit, 1);
});

test('a live unclassified trigger on a permitted table leaves an ownership gap', () => {
  sql(
    target,
    `CREATE FUNCTION storage.record_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN UPDATE catalog.titles SET id=id WHERE id=NEW.id; RETURN NEW; END $$;
    CREATE TRIGGER record_change AFTER UPDATE ON storage.bins FOR EACH ROW EXECUTE FUNCTION storage.record_change();`
  );
  try {
    const report = observe();
    assert.equal(report.exit, 2);
    assert.ok(
      report.gaps.some((g) => g.location?.startsWith(storagePath + ':') && /trigger/i.test(g.reason))
    );
  } finally {
    sql(target, 'DROP TRIGGER record_change ON storage.bins; DROP FUNCTION storage.record_change();');
  }
});

test('the originating writer owns every target of a live foreign-key cascade', () => {
  sql(
    target,
    'ALTER TABLE catalog.titles ADD CONSTRAINT cascade_review FOREIGN KEY (id) REFERENCES storage.bins(id) ON DELETE CASCADE'
  );
  try {
    const declaration = structuredClone(binding);
    declaration.schema.foreignKeys = [
      {
        name: 'cascade_review',
        parent: 'storage.bins',
        child: 'catalog.titles',
        update: 'a',
        delete: 'c',
        parentColumns: ['id'],
        childColumns: ['id']
      }
    ];
    const report = observe({
      declaration,
      source: write.replace(
        'UPDATE storage.bins SET label = $1 WHERE id = $2',
        'DELETE FROM storage.bins WHERE id = $2'
      )
    });
    assert.ok(report.blocking.some((b) => b.table === 'catalog.titles' && b.actor === 'Storage'));
    assert.equal(report.exit, 2); // The target also has unclassified RLS.
  } finally {
    sql(target, 'ALTER TABLE catalog.titles DROP CONSTRAINT cascade_review');
  }
});
