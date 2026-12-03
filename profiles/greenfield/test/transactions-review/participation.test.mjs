import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { recordObservation } from '../evidence.mjs';

import { acceptedLibrary } from '../library-profile/accepted-library.mjs';
const library = acceptedLibrary();
const worker = process.env.HARNESS_GREENFIELD_TOOLS
  ? resolve(process.env.HARNESS_GREENFIELD_TOOLS, 'worker.mjs')
  : fileURLToPath(new URL('../../toolchain/worker.mjs', import.meta.url));
const read = (file) => readFileSync(new URL(file, library), 'utf8');
const api = 'apps/api/src/';
const repository = api + 'modules/storage/infrastructure/postgres-shelf.ts';
const unitOfWork = api + 'infrastructure/postgres/unit-of-work.ts';
const insert = 'INSERT INTO storage.copies(book_id, shelf_id) VALUES ($1, $2) RETURNING id';
const placement = { bookId: 'BOOK-1', shelfId: 'SHELF-A' };
const reset = [
  'TRUNCATE storage.copies, storage.shelves, catalog.books RESTART IDENTITY',
  "INSERT INTO catalog.books VALUES ('BOOK-1','Public fixture','Fixture author')",
  "INSERT INTO storage.shelves VALUES ('SHELF-A','First shelf',10), ('SHELF-B','Second shelf',10)"
].join(';');

function mutation(source, original, replacement) {
  assert.equal(source.split(original).length, 2, 'The fixture must change exactly one reviewed expression');
  return source.replace(original, replacement);
}

function fixture() {
  const sources = {};
  for (const relative of readdirSync(new URL(api, library), { recursive: true })) {
    if (relative.endsWith('.ts')) sources[api + relative] = read(api + relative);
  }
  const manifestPaths = ['package.json', 'package-lock.json', 'apps/api/package.json', 'apps/web/package.json'];
  const manifests = Object.fromEntries(manifestPaths.map((file) => [file, read(file)]));
  const schema = 'db/001-baseline.sql';
  const command = {
    owner: 'Storage', operation: 'acceptCopy', writes: ['storage.copies'],
    entry: api + 'modules/storage/public.ts#createStorage',
    useCase: api + 'modules/storage/application/accept-copy.ts#createAcceptCopy',
    port: api + 'modules/storage/application/accept-copy.ts#StorageUnitOfWork',
    repository: repository + '#createIntakeRepository',
    adapter: api + 'modules/storage/infrastructure/postgres-unit-of-work.ts#createStorageUnitOfWork',
    unitOfWork: unitOfWork + '#createUnitOfWork',
    transactions: api + 'infrastructure/postgres/transactions.ts#createTransactions'
  };
  const recipe = {
    reset, observe: 'SELECT count(*) FROM storage.copies',
    arguments: [placement.bookId, placement.shelfId],
    dependencies: ['read-session', 'transactions', { constantResult: true }],
    refusal: { accepted: false, code: 'SHELF_FULL' },
    late: { method: 'addCopy', args: [placement] }
  };
  const probes = {
    schemaFiles: [schema], commands: { 'Storage.acceptCopy': recipe },
    grants: 'GRANT USAGE ON SCHEMA storage,catalog TO probe; GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA storage,catalog TO probe; GRANT USAGE ON ALL SEQUENCES IN SCHEMA storage TO probe;'
  };
  function run(name, ownershipGaps = []) {
    // This is the writer inventory supplied to UOW-01, independent of how that adapter observes a transaction.
    const sites = sources[repository].split('\n').flatMap((line, i) => line.includes(insert) ? [{
      location: repository + ':' + (i + 1), actor: 'Storage', sql: insert, effects: [{ table: 'storage.copies' }]
    }] : []);
    assert.ok(sites.length);
    const input = {
      sources, files: { ...sources, ...manifests, [schema]: read(schema) }, manifests,
      inventory: { commands: [command] }, probes, ownership: { sites, gaps: ownershipGaps }
    };
    const processResult = spawnSync(process.execPath, [worker, 'transactions'], {
      input: JSON.stringify(input), encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL',
      maxBuffer: 32 * 1024 * 1024
    });
    const { status, signal, stdout, stderr, error } = processResult;
    let report;
    try {
      if (error) throw error;
      report = JSON.parse(stdout);
    } catch (failure) {
      recordObservation('transactions', name, { error: failure.message, signal, stdout, stderr }, status);
      throw new Error(name + ' worker failed: ' + failure.message + '\n' + (stderr ?? ''));
    }
    recordObservation('transactions', name, stderr ? { ...report, workerStderr: stderr } : report, status);
    assert.ok([0, 1, 2].includes(status), name + ' terminated with ' + (signal ?? status) + '\n' + stderr);
    assert.equal(status, report.exit, name + ' process exit disagrees with the JSON report\n' + stderr);
    return report;
  }
  return { sources, recipe, run };
}

test('real owner-bound writes commit, roll back after a fault and expire', async () => {
  const report = await fixture().run('bound-command');
  assert.equal(report.exit, 0, JSON.stringify(report.gaps));
  assert.deepEqual(report.blocking, []);
  assert.deepEqual(report.observed.map(({ mode, before, after }) => [mode, before, after]),
    [['success', 0, 1], ['rollback', 0, 0], ['late', 0, 0]]);
  const statements = report.observed[0].trace.statements;
  const initial = statements.find((event) => event.command === 'BEGIN' && !event.inCallback);
  const write = statements.find((event) => event.sql === insert && event.inCallback);
  assert.ok(Number.isInteger(initial.transaction));
  assert.equal(write.transaction, initial.transaction);
});

test('a remaining unused export cannot attest the bound production command', async () => {
  const f = fixture();
  const useCase = api + 'modules/storage/application/accept-copy.ts';
  const entry = api + 'modules/storage/public.ts';
  f.sources[useCase] = mutation(f.sources[useCase], 'export function createAcceptCopy(',
    'export function createIntake(') +
    "\nexport function createAcceptCopy(...args: Parameters<typeof createIntake>): ReturnType<typeof createIntake> {\n" +
    "  throw new Error('Unbound legacy factory');\n}\n";
  f.sources[entry] = mutation(f.sources[entry], 'import { createAcceptCopy }', 'import { createIntake as createAcceptCopy }');
  const result = await f.run('unused-factory');
  const missingUseCase = (report) => report.gaps.some((gap) => gap.location === useCase + '#createAcceptCopy');
  assert.equal(result.exit, 2, 'Public behavior still works, but the reviewed command binding points to dead code');
  assert.ok(missingUseCase(result), JSON.stringify(result.gaps));

  f.sources[entry] = mutation(f.sources[entry], 'import { createIntake as createAcceptCopy }',
    'import { createIntake, type createAcceptCopy as LegacyFactory }');
  f.sources[entry] = mutation(f.sources[entry], 'acceptCopy: createAcceptCopy(',
    'acceptCopy: (createIntake satisfies typeof LegacyFactory)(');
  const typeReference = await f.run('type-only-factory');
  assert.equal(typeReference.exit, 2, 'An erased signature reference cannot prove runtime use of a legacy factory');
  assert.ok(missingUseCase(typeReference), JSON.stringify(typeReference.gaps));
});

test('a repository must expire at callback return, before the owner decides completion', async () => {
  const f = fixture();
  const original = '          value = await work(createRepository(scope.session));';
  const completion = 'return { finish: decideCompletion(value), value };';
  f.sources[unitOfWork] = mutation(f.sources[unitOfWork], '        ' + completion, '');
  f.sources[unitOfWork] = mutation(f.sources[unitOfWork], original, original + '\n          ' + completion);
  const report = await f.run('retained-repository');
  assert.equal(report.exit, 1, JSON.stringify(report.gaps));
  assert.ok(report.blocking.some((finding) => /repository|callback/.test(finding.reason)));
  const late = report.observed.find((entry) => entry.mode === 'late');
  assert.equal(late.after, 0, 'The business refusal still rolls back the illegally dispatched write');
  assert.ok(late.trace.duringCompletion.dispatched > 0);
  assert.ok(late.trace.refusedLate, 'The repository is revoked by the time the whole transaction finishes');
});

test('a same-session premature commit and an independent coverage gap retain their distinct outcomes', async () => {
  const f = fixture();
  f.sources[repository] = mutation(f.sources[repository], 'return { ...placement, copyId: copyId(result.rows[0].id) };',
    "await sql.query('COMMIT');\n      return { ...placement, copyId: copyId(result.rows[0].id) };");
  const early = await f.run('early-commit');
  assert.equal(early.exit, 1, JSON.stringify(early.gaps));
  assert.ok(early.blocking.some((row) => row.reason.includes('rollback')));
  const rollback = early.observed.find((entry) => entry.mode === 'rollback');
  assert.equal(rollback.after, 1);
  assert.ok(rollback.trace.statements.some((s) => s.sql === 'COMMIT' && s.command === 'COMMIT'));

  // Supply an independent incomplete observation through the same interface as the ownership adapter.
  const gap = { location: repository + ':1', reason: 'Unresolved SQL session in a second writer' };
  const incomplete = await fixture().run('unresolved-session', [gap]);
  assert.equal(incomplete.exit, 2);
  assert.deepEqual(incomplete.blocking, []);
  assert.ok(incomplete.gaps.some((row) => row.reason.includes(gap.reason)));
  const combined = await f.run('early-commit-and-unresolved-session', [gap]);
  assert.equal(combined.exit, 2);
  assert.ok(combined.gaps.some((row) => row.reason.includes(gap.reason)));
  assert.ok(combined.blocking.some((row) => row.reason.includes('rollback')));
});

test('opening another transaction on the same connection separates the lock from the write', async () => {
  const f = fixture();
  f.sources[repository] = mutation(f.sources[repository], 'async addCopy(placement) {',
    "async addCopy(placement) {\n      await sql.query('COMMIT');\n      await sql.query('BEGIN');");
  const result = await f.run('transaction-replaced-before-insert');
  assert.equal(result.exit, 1, JSON.stringify(result.gaps));
  assert.ok(result.blocking.some((row) => /changed the active PostgreSQL transaction/.test(row.reason)));
  assert.deepEqual(result.observed.map(({ before, after }) => [before, after]), [[0, 1], [0, 0], [0, 0]]);
  const statements = result.observed.find((entry) => entry.mode === 'rollback').trace.statements;
  const outer = statements.find((event) => !event.inCallback && event.command === 'BEGIN');
  const lock = statements.find((event) => event.inCallback && event.sql.includes('FOR UPDATE'));
  const inner = statements.find((event) => event.inCallback && event.command === 'BEGIN');
  const write = statements.find((event) => event.inCallback && event.sql === insert);
  assert.ok(Number.isInteger(outer.transaction) && Number.isInteger(inner.transaction));
  assert.equal(lock.transaction, outer.transaction);
  assert.equal(write.transaction, inner.transaction);
  assert.notEqual(lock.transaction, write.transaction);
});

function secondConnectionFixture() {
  const f = fixture();
  f.sources[repository] = "import { Pool } from 'pg';\n" + mutation(f.sources[repository],
    'async addCopy(placement) {',
    `async addCopy(placement) {
      if (placement.shelfId === 'SHELF-B') {
        const secondPool = new Pool({ connectionString: process.env.DATABASE_URL });
        try {
          const result = await secondPool.query<{ id: number }>(
            '${insert}',
            [placement.bookId, placement.shelfId]
          );
          return { ...placement, copyId: copyId(result.rows[0].id) };
        } finally {
          await secondPool.end();
        }
      }`);
  return f;
}

test('identical SQL at two distinct write sites requires independent transaction provenance', async () => {
  const f = secondConnectionFixture();
  // Writers still serialize. The separate session can obtain the FK key-share lock and demonstrate the escaped row.
  f.sources[repository] = mutation(f.sources[repository], 'FOR UPDATE', 'FOR NO KEY UPDATE');
  const firstShelf = await f.run('unobserved-second-write-site');
  f.recipe.arguments = [placement.bookId, 'SHELF-B'];
  const secondShelf = await f.run('second-connection');
  assert.equal(secondShelf.exit, 1, JSON.stringify(secondShelf.gaps));
  assert.ok(secondShelf.blocking.some((finding) => /outside the active transaction/.test(finding.reason)),
    'A fault after the second branch must leave a durable PostgreSQL witness');
  assert.equal(firstShelf.exit, 2, 'One SQL string cannot certify both the scoped write and the independent write');
  assert.ok(firstShelf.blocking.length || firstShelf.gaps.some((gap) => /scoped session|participant/.test(gap.reason)));
});

test('an independent writer blocked on the held shelf lock returns incomplete evidence', async () => {
  const f = secondConnectionFixture();
  f.recipe.arguments = [placement.bookId, 'SHELF-B'];
  const result = await f.run('foreign-key-lock-timeout');
  assert.equal(result.exit, 2);
  assert.ok(result.gaps.some((gap) => /lock.timeout|55P03|while locking tuple/.test(gap.reason)), JSON.stringify(result.gaps));
});
