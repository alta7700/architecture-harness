import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { exerciseSource } from './migration-source.mjs';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const supported = { 'node-pg-migrate': ['postgresql'], dbmate: ['postgresql', 'sqlite'] };

function identifier(value) {
  if (typeof value !== 'string' || !/^[a-z_][a-z_0-9]*$/.test(value)) throw Error('Invalid SQL identifier');
  return '"' + value + '"';
}

function pgScalar(target, sql) {
  const address = new URL(target);
  const env = { ...process.env };
  if (address.password) env.PGPASSWORD = decodeURIComponent(address.password);
  address.password = '';
  try {
    return execFileSync('psql', ['-XAt', '-d', address.href, '-v', 'ON_ERROR_STOP=1', '-c', sql], {
      env,
      encoding: 'utf8',
      timeout: 10000,
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();
  } catch {
    throw Error('PostgreSQL inspection failed');
  }
}

function checkStore(project, store, binding, scratch) {
  if (
    !binding ||
    !Object.hasOwn(supported, binding.tool) ||
    !supported[binding.tool].includes(store.engine)
  ) {
    throw Error('Missing or incompatible migration tool');
  }
  const manifest = readJson(join(project, 'package.json'));
  const lock = readJson(join(project, 'package-lock.json'));
  const pin = binding.version;
  const installed = readJson(join(project, 'node_modules', binding.tool, 'package.json'));
  if (
    !pin ||
    installed.version !== pin ||
    lock.packages['node_modules/' + binding.tool]?.version !== pin ||
    (manifest.dependencies?.[binding.tool] ?? manifest.devDependencies?.[binding.tool]) !== pin
  ) {
    throw Error('Migration tool pin, installation and lock must agree');
  }
  if (!binding.script || !Object.hasOwn(manifest.scripts, binding.script))
    throw Error('Missing migration script');
  if (!statSync(join(project, binding.source)).isFile()) throw Error('Missing versioned migration input');

  if (!/^[A-Z_][A-Z_0-9]*$/.test(binding.targetEnv ?? '')) throw Error('Missing migration target selection');
  const { table, column, version } = binding.history;
  const fileVersion =
    binding.tool === 'dbmate'
      ? /^(\d+)_.*\.sql$/.exec(basename(binding.source))?.[1]
      : basename(binding.source).replace(/\.[^.]+$/, '');
  if (!fileVersion || version !== fileVersion) throw Error('Migration file and expected history disagree');
  const history = table.split('.').map(identifier).join('.');
  const object = binding.object.split('.').map(identifier).join('.');
  const canonical = (name) =>
    name.includes('.') ? name : (store.engine === 'postgresql' ? 'public.' : 'main.') + name;
  if (canonical(binding.object) === canonical(table))
    throw Error('Select an application table distinct from migration history');
  const field = identifier(column);
  if (typeof version !== 'string' || !/^[A-Za-z0-9_-]+$/.test(version))
    throw Error('Invalid expected version');
  const count = `SELECT count(*) FROM ${history} WHERE ${field} = '${version}'`;
  let url;
  const file = join(scratch, 'store.sqlite');
  if (store.engine === 'postgresql') {
    url = process.env[store.targetEnv];
    if (
      !url ||
      !/^postgres(?:ql)?:$/.test(new URL(url).protocol) ||
      !pgScalar(url, 'SELECT current_database()').endsWith('_test')
    )
      throw Error('Supply a disposable PostgreSQL _test database');
    if (
      pgScalar(
        url,
        `SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')`
      ) !== '0'
    ) {
      throw Error('PostgreSQL probe needs an empty database');
    }
  } else {
    url = 'sqlite:' + file;
  }
  const requireMissingObject = () => {
    if (store.engine === 'postgresql') {
      if (pgScalar(url, `SELECT to_regclass('${object}') IS NULL`) !== 't')
        throw Error('Application table already exists before the verified migration');
    } else if (existsSync(file)) {
      const probe = new DatabaseSync(file, { readOnly: true });
      try {
        if (probe.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(binding.object))
          throw Error('Application table already exists before the verified migration');
      } finally {
        probe.close();
      }
    }
  };
  requireMissingObject();
  exerciseSource(project, binding, url, scratch, requireMissingObject);
  if (store.engine === 'postgresql') {
    if (
      pgScalar(url, `SELECT relkind FROM pg_class WHERE oid = to_regclass('${object}')`) !== 'r' ||
      pgScalar(url, count) !== '1'
    ) {
      throw Error('PostgreSQL schema or applied version is missing');
    }
  } else {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      if (
        !db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(binding.object) ||
        db.prepare(count + ' HAVING count(*) = 1').get() === undefined
      )
        throw Error('SQLite schema or applied version is missing');
    } finally {
      db.close();
    }
  }
  return {
    tool: binding.tool,
    version: pin,
    source: binding.source,
    command: 'npm run ' + binding.script,
    object: binding.object,
    appliedVersion: version
  };
}

export function verifyMigrations(project, config) {
  if (!Array.isArray(config.stores) || !config.stores.length) throw Error('Missing reviewed store inventory');
  const names = new Set();
  return config.stores.map((store) => {
    if (!store.id || !store.engine || names.has(store.id)) throw Error('Missing or duplicate store ID');
    names.add(store.id);
    const scratch = mkdtempSync(join(tmpdir(), 'harness-migration-'));
    try {
      const evidence = checkStore(project, store, config.bindings?.[store.id], scratch);
      return { store: store.id, engine: store.engine, status: 'verified', ...evidence };
    } catch (error) {
      // A child process may echo its connection string. Report only the failed step.
      const reason = error.cmd ? 'Migration command or database inspection failed' : error.message;
      return { store: store.id, engine: store.engine, status: 'incomplete', reason };
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const project = resolve(process.argv[2] ?? '.');
    const config = readJson(join(project, '.architecture/migrations.json'));
    const results = verifyMigrations(project, config);
    console.log(JSON.stringify(results, null, 2));
    process.exitCode = results.every((r) => r.status === 'verified') ? 0 : 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
