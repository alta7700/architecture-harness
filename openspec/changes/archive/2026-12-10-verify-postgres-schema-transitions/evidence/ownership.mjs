// Diagnostic fixture for the released adapter. Invoke from the Harness repository root.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const kit = '8b2ca4977248c678f86e39fa0ea3fda110b203e0';
const checker = resolve(process.argv[2]);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim();
const release = JSON.parse(run('git', ['show', kit + ':profiles/greenfield/astro/release.json']));
for (const [file, hash] of Object.entries(release.archives)) {
  assert.equal(sha(readFileSync(join(checker, file))), hash);
}
const require = createRequire(resolve('examples/library/package.json'));
const { runner } = await import(pathToFileURL(require.resolve('node-pg-migrate')));
assert.equal(require('node-pg-migrate/package.json').version, '9.0.0');
const packages = join(checker, 'node_modules');
const load = (file) => import(pathToFileURL(join(packages, 'architecture-harness/dist/driver', file)));
const { verifyInstallation } = await load('installation.js');
const { Snapshot } = await load('git.js');
const { projectOwnership, greenfieldToolchain } = await load('greenfield.js');
const installation = verifyInstallation(readFileSync(join(checker, 'runner.json')));
assert.equal(installation.producer.revision, release.producer);
process.env.HARNESS_GREENFIELD_TOOLS = join(packages, 'architecture-harness-greenfield-tools');
const toolchain = greenfieldToolchain(process.env.HARNESS_GREENFIELD_TOOLS);
assert.equal(toolchain.contentSha256, '768b67dffee7b82ada4f42a2bda67bf5ce1d8eef3fccbda7522356dfdca33886');

const work = mkdtempSync(join(tmpdir(), 'harness-schema-proof-'));
const previous = process.cwd();
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
const password = randomBytes(18).toString('hex');
let container;

try {
  process.chdir(work);
  const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_COMMITTER_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => run('git', args, { env: gitEnv });
  const put = (file, bytes) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  };
  const commit = (name) => {
    git('add', '.');
    git('commit', '-qm', name);
    return new Snapshot(git('rev-parse', 'HEAD'));
  };
  git('init', '-q', '--object-format=sha1', '-b', 'dev');
  const src = 'src/ledger/repository.ts';
  const baseFile = 'migrations/1700000000000-entries.sql';
  const newFile = 'migrations/1700000001000-notes.sql';
  const baseSQL = '-- Up Migration\nCREATE TABLE public.entries (id integer PRIMARY KEY);\n';
  const newSQL = '-- Up Migration\nCREATE TABLE public.notes (id integer PRIMARY KEY);\n';
  const ownerFile = 'settings/ownership.json';
  const binding = {
    contexts: { Ledger: 'src/ledger' }, owners: { 'public.entries': ['Ledger'] },
    requiredPaths: [src], transports: {}, externals: [], migrations: { [baseFile]: sha(baseSQL) },
    histories: [{ table: 'public.versions', columns: ['name'], rows: [{ name: '1700000000000-entries' }] }],
    schema: { tables: ['public.entries', 'public.versions'].map(name => ({ name, kind: 'r', rls: false })),
      triggers: [], rules: [], foreignKeys: [], inheritance: [] }
  };
  put(ownerFile, JSON.stringify(binding, null, 2) + '\n');
  put(src, "export function append(db: {query(sql: string): unknown}) {\n  return db.query('INSERT INTO public.entries (id) VALUES (1)');\n}\n");
  put(baseFile, baseSQL);
  const base = commit('Baseline');
  container = run('docker', ['run', '--rm', '-d', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD=' + password, image]);
  const docker = (...args) => run('docker', ['exec', container, ...args]);
  for (let attempt = 0; ; attempt++) {
    try { docker('pg_isready', '-q', '-U', 'postgres', '-h', '127.0.0.1'); break; }
    catch (error) { if (attempt === 99) throw error; await setTimeout(200); }
  }
  const port = run('docker', ['port', container, '5432/tcp']).split(':').at(-1);
  function fresh(name) {
    docker('createdb', '-U', 'postgres', name);
    return 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/' + name;
  }
  const baseDb = fresh('base_test'), candidateDb = fresh('candidate_test');
  const migrate = databaseUrl => runner({ databaseUrl, dir: resolve('migrations'), direction: 'up',
    migrationsTable: 'versions', log: () => {} });
  await migrate(baseDb);
  put(newFile, newSQL);
  const head = commit('Add the notes table');
  await migrate(candidateDb);
  const approved = new Map([[ownerFile, base.read(ownerFile)]]);
  const input = { baseCommit: base.commit, headCommit: head.commit };
  const policy = { greenfield: { ownership: ownerFile, toolchain } };
  const rows = [{ rule: 'OWN-01', check: 'postgres-write-ownership', expected: [src], scope: 'fixture' }];
  function check(db, snap = head, bindings = approved) {
    process.env.HARNESS_POSTGRES_URL = db;
    const { raw } = projectOwnership(snap, policy, { ...input, headCommit: snap.commit }, rows, bindings);
    assert.ok(raw.witnesses.some(w => w.actor === 'Ledger' && w.table === 'public.entries'));
    return { exit: raw.exit, server: raw.catalog.server, tables: raw.catalog.schema.tables.map(t => t.name),
      history: raw.catalog.applied[0].map(r => r.name), gaps: raw.gaps, blocking: raw.blocking };
  }
  const baseline = check(baseDb, base), oldSchema = check(baseDb), migratedSchema = check(candidateDb);
  assert.deepEqual([baseline.exit, oldSchema.exit, migratedSchema.exit], [0, 0, 2]);
  assert.deepEqual(migratedSchema.gaps.map(g => g.location).sort(), ['pg_catalog', 'public.notes', 'public.versions']);
  const sql = (db, query) => run('psql', ['-XAtqw', '-v', 'ON_ERROR_STOP=1', '-c', query], {
    env: { PATH: process.env.PATH, PGHOST: '127.0.0.1', PGPORT: port, PGUSER: 'postgres', PGPASSWORD: password,
      PGDATABASE: new URL(db).pathname.slice(1) }
  });
  sql(baseDb, 'ALTER TABLE public.entries ADD COLUMN label text');
  const columns = sql(baseDb, "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='entries' ORDER BY ordinal_position").split('\n');
  const columnDrift = check(baseDb);
  assert.deepEqual(columns, ['id', 'label']);
  assert.deepEqual(columnDrift, oldSchema);
  const expanded = { ...binding, contexts: { ...binding.contexts, Notes: 'src/notes' } };
  const premature = check(baseDb, base, new Map([[ownerFile, Buffer.from(JSON.stringify(expanded))]]));
  assert.equal(premature.exit, 2);
  assert.ok(premature.gaps.some(g => g.location === 'src/notes'));
  const fkReset = sql(baseDb, `
    BEGIN;
    CREATE TEMP TABLE parent_fixture (id integer PRIMARY KEY);
    CREATE TEMP TABLE child_fixture (id integer REFERENCES parent_fixture);
    DO $probe$ BEGIN
      BEGIN TRUNCATE parent_fixture;
        RAISE EXCEPTION 'Expected the isolated parent reset to fail';
      EXCEPTION WHEN feature_not_supported THEN
        PERFORM set_config('probe.parent_code', SQLSTATE, true);
      END;
    END $probe$;
    TRUNCATE child_fixture, parent_fixture;
    INSERT INTO parent_fixture VALUES (1);
    INSERT INTO child_fixture VALUES (1);
    SELECT current_setting('probe.parent_code'), (SELECT count(*) FROM parent_fixture),
      (SELECT count(*) FROM child_fixture);
    ROLLBACK;`);
  assert.equal(fkReset, '0A000|1|1');
  console.log(JSON.stringify({ kit, producer: release.producer, version: release.version, node: process.version,
    migrator: 'node-pg-migrate@9.0.0', base: base.commit, head: head.commit,
    ownershipBindingSha256: sha(base.read(ownerFile)), addedMigration: { path: newFile, sha256: sha(head.read(newFile)) },
    baseline, oldSchema, migratedSchema, columnDrift: { columns, exit: columnDrift.exit },
    futureContextOnBase: { exit: premature.exit, gaps: premature.gaps },
    fkReset: { parentOnlySqlState: fkReset.split('|')[0], afterJointResetAndSeed: [1, 1] } }, null, 2));
} finally {
  process.chdir(previous);
  try { if (container) run('docker', ['stop', container]); }
  finally { rmSync(work, { recursive: true, force: true }); }
}
