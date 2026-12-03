import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isolatedDatabase } from '../../../examples/library/test/support/migration-database.mjs';

const fixture = fileURLToPath(new URL('./fixture/', import.meta.url));
const library = fileURLToPath(new URL('../../../examples/library/', import.meta.url));
const cli = fileURLToPath(new URL('../verify-migrations.mjs', import.meta.url));
const configPath = '.architecture/migrations.json';
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

function run(project, env = {}) {
  const result = spawnSync(process.execPath, [cli, project], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 60000
  });
  assert.ifError(result.error);
  return { exit: result.status, stores: JSON.parse(result.stdout) };
}

async function projectCopy(t) {
  const project = await mkdtemp(join(tmpdir(), 'binding-project-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  for (const path of ['db', 'package.json', 'package-lock.json', '.architecture']) {
    await cp(join(fixture, path), join(project, path), { recursive: true });
  }
  await symlink(join(fixture, 'node_modules'), join(project, 'node_modules'), 'dir');
  return project;
}

test('library onboarding observes its real PostgreSQL target, history and table', async (t) => {
  const db = await isolatedDatabase(t);
  const result = run(library, { LIBRARY_MIGRATION_PROBE_URL: db.url });
  assert.equal(result.exit, 0, JSON.stringify(result));
  assert.equal(result.stores[0].appliedVersion, '001-baseline');
});

test('one project can bind both engines independently', async (t) => {
  const db = await isolatedDatabase(t);
  const project = await projectCopy(t);
  const config = await readJson(join(project, configPath));
  config.stores.push({ id: 'warehouse', engine: 'postgresql', targetEnv: 'WAREHOUSE_TEST_URL' });
  config.bindings.warehouse = { ...config.bindings.editions };
  await writeFile(join(project, configPath), JSON.stringify(config));
  const target = new URL(db.url);
  target.searchParams.set('sslmode', 'disable');
  const result = run(project, { WAREHOUSE_TEST_URL: target.href });
  assert.equal(result.exit, 0, JSON.stringify(result));
  assert.deepEqual(
    result.stores.map((s) => s.engine),
    ['sqlite', 'postgresql']
  );
});

for (const defect of [
  'missing binding',
  'incompatible tool',
  'no effect',
  'wrong file',
  'wrong version',
  'unused source',
  'history only',
  'unused tool'
]) {
  test('SQLite migration binding fails incomplete: ' + defect, async (t) => {
    const project = await projectCopy(t);
    const config = await readJson(join(project, configPath));
    const pkg = await readJson(join(project, 'package.json'));
    if (defect === 'missing binding') delete config.bindings.editions;
    if (defect === 'incompatible tool') config.bindings.editions.tool = 'node-pg-migrate';
    if (defect === 'no effect') pkg.scripts['db:migrate'] = 'node --version';
    if (defect === 'wrong file')
      pkg.scripts['db:migrate'] = 'dbmate --url sqlite:other.sqlite --no-dump-schema migrate';
    if (defect === 'wrong version') config.bindings.editions.history.version = '002';
    if (defect === 'unused source') {
      await mkdir(join(project, 'inactive'));
      config.bindings.editions.source = 'inactive/20260101000000_create_edition.sql';
      await writeFile(
        join(project, config.bindings.editions.source),
        '-- migrate:up\nCREATE TABLE other(id integer);\n-- migrate:down\n'
      );
    }
    if (defect === 'history only') {
      await writeFile(join(project, config.bindings.editions.source), '-- migrate:up\nSELECT 1;\n-- migrate:down\n');
      config.bindings.editions.object = 'schema_migrations';
    }
    if (defect === 'unused tool') {
      pkg.scripts['db:migrate'] = 'node alternate.mjs';
      await writeFile(
        join(project, 'alternate.mjs'),
        `import { DatabaseSync } from 'node:sqlite';
        import {readFileSync} from 'node:fs';
        const db = new DatabaseSync(process.env.DATABASE_URL.slice(7));
        const source = readFileSync('db/migrations/20260101000000_create_edition.sql', 'utf8');
        db.exec(source.split('-- migrate:down')[0]);
        db.exec("CREATE TABLE schema_migrations(version TEXT); INSERT INTO schema_migrations VALUES ('20260101000000')");`
      );
    }
    await writeFile(join(project, configPath), JSON.stringify(config));
    await writeFile(join(project, 'package.json'), JSON.stringify(pkg));
    const result = run(project);
    assert.equal(result.exit, 2, JSON.stringify(result));
    assert.equal(result.stores[0].status, 'incomplete');
  });
}

for (const index of [0, 1, 2]) {
  test(
    'the application table must appear at the declared version, actual version ' + (index + 1),
    async (t) => {
      const project = await projectCopy(t);
      const config = await readJson(join(project, configPath));
      const input = config.bindings.editions;
      const versions = ['20260101000000', '20260102000000', '20260103000000'];
      const names = ['create_edition', 'second', 'third'];
      for (const [i, version] of versions.entries()) {
        const file = 'db/migrations/' + version + '_' + names[i] + '.sql';
        await writeFile(
          join(project, file),
          '-- migrate:up\nCREATE TABLE ' + (i === index ? 'edition' : 'other_' + i) + ' (id integer);\n-- migrate:down\n'
        );
        if (i === 1) {
          input.history.version = version;
          input.source = file;
        }
      }
      await writeFile(join(project, configPath), JSON.stringify(config));
      const result = run(project);
      assert.equal(result.exit, index === 1 ? 0 : 2, JSON.stringify(result));
      if (index === 0) assert.match(result.stores[0].reason, /exists before the declared file/);
      if (index === 2) assert.match(result.stores[0].reason, /must create the application table/);
    }
  );
}
