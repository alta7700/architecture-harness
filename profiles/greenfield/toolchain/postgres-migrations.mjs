import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { additiveSql } from './postgres-ddl.mjs';
import { canonicalDigest, readSchemaEvidence } from './postgres-schema.mjs';
import { readPostgres } from './postgres-catalog.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const digestPattern = /^[0-9a-f]{64}$/;
function safe(path) {
  if (
    typeof path !== 'string' ||
    path.length > 1024 ||
    !/^[a-zA-Z0-9_./-]+$/.test(path) ||
    path.split('/').some((part) => !part || ['.', '..', '.git', 'node_modules'].includes(part))
  )
    throw Error('Unsupported migration input path: ' + path);
  return path;
}
export function migrationStore(migrations) {
  const stores = migrations?.stores?.filter((store) => store.engine === 'postgresql');
  if (stores?.length !== 1) throw Error('Expected one adopted PostgreSQL store');
  const id = stores[0].id;
  const binding = migrations.bindings?.[id];
  if (binding?.tool !== 'node-pg-migrate' || binding.version !== '9.0.0' || !safe(binding.source))
    throw Error('Unsupported migration runner or versioned source for ' + id);
  const directory = posix.dirname(binding.source);
  safe(directory);
  return { id, binding, directory };
}
export function inferMigrationDirectory(migrations) {
  return migrationStore(migrations).directory;
}
function sequenceVersion(raw) {
  if (raw.length === 17) {
    const date = raw.replace(/^(....)(..)(..)(..)(..)(..)(...)$/, '$1-$2-$3T$4:$5:$6.$7Z');
    const t = Date.parse(date);
    if (!Number.isFinite(t) || new Date(t).toISOString() !== date)
      throw Error('Invalid migration timestamp: ' + raw);
    return t;
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw Error('Unsupported migration number: ' + raw);
  return n;
}
function executableBaseline(path, entry, files) {
  // This historical adapter has two literal file dependencies. Only the two SQL INSERT target names
  // vary across deployments. Keep the executable template fixed and verify every project's own input bytes.
  const source = entry.content;
  const knownTemplate = '2f87bf490a5aa435b1eb2c635ef9445bcc8dd09ab46cbd0fbe5c4fcc0146b683';
  const baseDirectory = posix.dirname(posix.dirname(path));
  const dependencies = ['001-baseline.sql', 'collection.json'].map((file) => posix.join(baseDirectory, file));
  const normalized =
    typeof source === 'string' &&
    source
      .replace(
        /'INSERT INTO [a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\(book_id,title,author\) VALUES /,
        "'INSERT INTO catalog.books(book_id,title,author) VALUES "
      )
      .replace(
        /'INSERT INTO [a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\(shelf_id,name,capacity\) VALUES /,
        "'INSERT INTO storage.shelves(shelf_id,name,capacity) VALUES "
      );
  if (
    !normalized ||
    hash(normalized) !== knownTemplate ||
    !dependencies.every((file) => Object.hasOwn(files, file) && digestPattern.test(files[file]))
  )
    throw Error('Unsupported executable migration or its input dependencies: ' + path);
}
function inventory(entries, files, directory) {
  if (!entries || !files || !Object.keys(files).length)
    throw Error('Missing PostgreSQL migration input inventory');
  const prefix = directory + '/';
  const unexpected = Object.keys(entries).find(
    (path) => path.startsWith(prefix) && !Object.hasOwn(files, path)
  );
  if (unexpected) throw Error('Unlisted migration directory entry: ' + unexpected);
  const inputs = [],
    ordered = [];
  for (const path of Object.keys(files).sort()) {
    safe(path);
    const entry = entries[path];
    if (
      !entry ||
      !['100644', '100755'].includes(entry.mode) ||
      !digestPattern.test(files[path]) ||
      entry.sha256 !== files[path] ||
      (entry.content !== undefined && hash(entry.content) !== files[path])
    )
      throw Error('Missing or mismatched migration input: ' + path);
    const identity = { path, sha256: entry.sha256, mode: entry.mode };
    inputs.push(identity);
    if (path.startsWith(prefix)) {
      // The pinned runner selects all non-hidden regular files and symlinks in this directory.
      // Nested and hidden entries are rejected so a changed discovery setting cannot increase its scope.
      const filename = path.slice(prefix.length);
      const match = /^(\d+)[-_][a-zA-Z0-9_-]+\.(sql|mjs)$/.exec(filename);
      if (!match) throw Error('Unsupported migration directory entry: ' + path);
      if (match[2] !== 'sql') executableBaseline(path, entry, files);
      ordered.push({ ...identity, version: sequenceVersion(match[1]) });
    }
  }
  ordered.sort((a, b) => a.version - b.version);
  if (!ordered.length || new Set(ordered.map((row) => row.version)).size !== ordered.length)
    throw Error('Missing or duplicate migration versions in ' + directory);
  return { ordered, inputs };
}
function identities(catalog) {
  if (
    catalog?.version !== 1 ||
    !digestPattern.test(catalog.schemaSha256) ||
    !digestPattern.test(catalog.businessSchemaSha256)
  )
    throw Error('Missing adopted v1 PostgreSQL schema digests');
}
function expectedRunnerHistory(ownership, binding, ordered) {
  const journals = ownership.histories?.filter((journal) => journal.table === binding.history?.table);
  if (binding.history?.column !== 'name' || journals?.length !== 1 || !journals[0].columns.includes('name'))
    throw Error('Expected the accepted node-pg-migrate journal name projection');
  const names = ordered.map(({ path }) => posix.basename(path, posix.extname(path)));
  const bound = journals[0].rows.map((row) => row.name);
  if (!isDeepStrictEqual([...names].sort(), bound.sort()))
    throw Error('Expected migration journal names to match the verified source plan');
  return names;
}

export async function verifyMigrationPlan({
  base,
  head,
  migrations,
  ownership,
  baseOwnership = ownership,
  transition
}) {
  const { id: store, directory, binding } = migrationStore(migrations);
  const previous = inventory(base, baseOwnership.migrations, directory);
  const { ordered, inputs } = inventory(head, ownership.migrations, directory);
  expectedRunnerHistory(ownership, binding, ordered);
  if (!Object.hasOwn(baseOwnership.migrations, binding.source))
    throw Error('Missing bound migration source: ' + binding.source);
  const oldInputs = new Map(previous.inputs.map((row) => [row.path, row]));
  if (
    !previous.inputs.every((row) => inputs.some((item) => isDeepStrictEqual(row, item))) ||
    !isDeepStrictEqual(previous.ordered, ordered.slice(0, previous.ordered.length))
  )
    throw Error('An existing migration input changed or its order moved');
  const additions = inputs.filter((row) => !oldInputs.has(row.path));
  const added = ordered.slice(previous.ordered.length);
  identities(ownership.databaseSchema);
  if (!transition && additions.length)
    throw Error('Migration addition requires an approved transition: ' + additions[0].path);
  if (transition) {
    if (
      transition.store !== store ||
      transition.directory !== directory ||
      !isDeepStrictEqual(
        transition.ordered,
        ordered.map((row) => row.path)
      ) ||
      added.length !== additions.length ||
      !added.length ||
      !isDeepStrictEqual(
        transition.migrationAdditions,
        added.map(({ path, sha256 }) => ({ path, sha256 }))
      ) ||
      !isDeepStrictEqual(transition.history, ownership.histories) ||
      !isDeepStrictEqual(transition.catalog, ownership.databaseSchema)
    )
      throw Error('Migration plan differs from approved transition');
    const newTables = new Set(),
      existingTables = new Set(baseOwnership.schema.tables.map((row) => row.name));
    for (const { path, mode } of added) {
      if (!path.endsWith('.sql') || mode !== '100644' || typeof head[path].content !== 'string')
        throw Error('Expected committed plain SQL for the addition: ' + path);
      try {
        await additiveSql(head[path].content, newTables, existingTables);
      } catch (error) {
        throw Error(path + ': ' + error.message, { cause: error });
      }
    }
    for (const name of newTables) {
      const owners = ownership.owners[name];
      if (!Array.isArray(owners) || owners.length !== 1 || !Object.hasOwn(ownership.contexts, owners[0]))
        throw Error('New table lacks a unique owner: ' + name);
    }
  }
  const data = { version: 1, store, directory, ordered, inputs };
  return { ...data, added: added.map((row) => row.path), sha256: canonicalDigest(data) };
}

export function stageMigrationInputs(plan, entries, destination) {
  if (readdirSync(destination).length) throw Error('Expected a new empty migration staging directory');
  const { version, store, directory, ordered, inputs } = plan;
  if (canonicalDigest({ version, store, directory, ordered, inputs }) !== plan.sha256)
    throw Error('Migration plan digest mismatch');
  for (const item of inputs) {
    const path = safe(item.path),
      entry = entries[path];
    if (
      !entry ||
      typeof entry.content !== 'string' ||
      hash(entry.content) !== item.sha256 ||
      entry.mode !== item.mode
    )
      throw Error('Missing or changed migration bytes at staging: ' + path);
    const dest = join(destination, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, entry.content, { flag: 'wx', mode: 0o400 });
  }
}

export function observeMigrationDatabase(connection, ownership, expected, plan, migrations) {
  identities(expected);
  if (!connection) throw Error('A disposable PostgreSQL target is required');
  const database = new URL(connection).pathname;
  const { id, binding, directory } = migrationStore(migrations);
  if (id !== plan.store || directory !== plan.directory) throw Error('Migration store mismatch');
  const ordered = expectedRunnerHistory(ownership, binding, plan.ordered);
  const { server, applied, full, business, appliedOrder } = readSchemaEvidence(
    (sql) => readPostgres(connection, sql),
    ownership.histories,
    binding.history.table
  );
  for (const [index, journal] of ownership.histories.entries()) {
    if (!isDeepStrictEqual(journal.rows, applied[index]))
      throw Error(
        'Observed PostgreSQL migration journal differs from the accepted history on ' +
          database +
          ': ' +
          JSON.stringify({ table: journal.table, expected: journal.rows, observed: applied[index] })
      );
  }
  if (!isDeepStrictEqual(ordered, appliedOrder))
    throw Error(
      'Applied PostgreSQL migration order differs from the accepted plan on ' +
        database +
        ': ' +
        JSON.stringify({ table: binding.history.table, expected: ordered, observed: appliedOrder })
    );
  if (full.sha256 !== expected.schemaSha256 || business.sha256 !== expected.businessSchemaSha256)
    throw Error(
      'Live PostgreSQL schema differs from the accepted catalog on ' +
        database +
        ': ' +
        JSON.stringify({
          expected: { full: expected.schemaSha256, business: expected.businessSchemaSha256 },
          observed: { full: full.sha256, business: business.sha256 }
        })
    );
  return {
    version: 1,
    server,
    schemaSha256: full.sha256,
    businessSchemaSha256: business.sha256,
    applied,
    appliedOrder
  };
}
