import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { appendFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import { Client } from 'pg';
import { isolatedDatabase } from '../support/migration-database.mjs';
import { comparisonRelease, copyRelease, root } from '../support/release.mjs';
import { serveTestApp } from '../support/server.ts';

const exec = promisify(execFile);
const next = '002-upgrade';
const effect = 'public.upgrade_witness';
const sql = 'CREATE TABLE public.upgrade_witness (id integer PRIMARY KEY);';

function run(cwd, url, command = 'db:migrate') {
  return exec('npm', ['run', command], { cwd, env: { ...process.env, DATABASE_URL: url }, timeout: 30000 });
}

async function observe(pool) {
  const {
    rows: [state]
  } = await pool.query(
    `SELECT to_regclass($1) IS NOT NULL AS applied,
    to_regclass('public.library_versions') IS NOT NULL AS managed`,
    [effect]
  );
  const history = state.managed
    ? (await pool.query('SELECT name FROM public.library_versions ORDER BY id')).rows
    : [];
  return { effect: state.applied, versions: history.map((row) => row.name) };
}

async function api(t, release, pool) {
  const code = join(release, 'apps/api/src/app');
  const { assembleLibrary } = await import(pathToFileURL(join(code, 'bootstrap/library.ts')).href);
  const { createHttpApp } = await import(pathToFileURL(join(code, 'http.ts')).href);
  return serveTestApp(t, createHttpApp(assembleLibrary(pool)));
}

test('the comparison release upgrades in place and preserves live directory values and physical placement', async (t) => {
  const db = await isolatedDatabase(t);
  const old = await comparisonRelease(t);
  const candidate = await copyRelease(t);
  await run(old, db.url, 'db:setup');
  const legacy = await api(t, old, db.pool);
  const placement = { bookId: 'BK-101', shelfId: 'A-01' };
  const intake = await fetch(legacy + '/v1/copies', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(placement)
  });
  assert.equal(intake.status, 201);
  const copy = await intake.json();
  assert.match(copy.copyId, /^CP-\d+$/);
  assert.deepEqual(copy, { ...placement, copyId: copy.copyId });
  await db.pool.query("UPDATE catalog.books SET title='Edited title' WHERE book_id=$1", [placement.bookId]);
  await db.pool.query("UPDATE storage.shelves SET name='Edited shelf' WHERE shelf_id=$1", [
    placement.shelfId
  ]);
  await writeFile(join(candidate, 'db/migrations', next + '.sql'), sql);
  const current = await api(t, candidate, db.pool);
  for (let attempt = 0; attempt < 2; attempt++) {
    await run(candidate, db.url);
    assert.deepEqual(await observe(db.pool), { effect: true, versions: ['001-baseline', next] });
    const read = async (path) => {
      const res = await fetch(current + path);
      assert.equal(res.status, 200);
      return res.json();
    };
    assert.equal((await read('/v1/books')).find((b) => b.bookId === placement.bookId).title, 'Edited title');
    assert.equal(
      (await read('/v1/shelves')).find((s) => s.shelfId === placement.shelfId).name,
      'Edited shelf'
    );
    const shelf = await read('/v1/shelves/A-01');
    assert.equal(shelf.shelfId, placement.shelfId);
    assert.deepEqual(shelf.copies, [{ copyId: copy.copyId, bookId: placement.bookId }]);
  }
});

test('simultaneous initial installation seeds once and the old command remains idempotent', async (t) => {
  const db = await isolatedDatabase(t);
  await Promise.all([run(root, db.url), run(root, db.url)]);
  await run(root, db.url, 'db:setup');
  assert.deepEqual(await observe(db.pool), { effect: false, versions: ['001-baseline'] });
  const counts = await db.pool.query(
    'SELECT (SELECT count(*)::int FROM catalog.books) AS books,(SELECT count(*)::int FROM storage.shelves) AS shelves'
  );
  assert.deepEqual(counts.rows, [{ books: 4, shelves: 3 }]);
});

for (const stage of ['legacy digest', 'legacy FK', 'legacy uniqueness', 'recorded digest', 'packaged SQL']) {
  test('a pending 002 is blocked by invalid ' + stage, async (t) => {
    const db = await isolatedDatabase(t);
    const candidate = await copyRelease(t);
    const legacy = stage.startsWith('legacy');
    if (legacy) await run(await comparisonRelease(t), db.url, 'db:setup');
    else await run(candidate, db.url);
    if (stage.endsWith('digest'))
      await db.pool.query("UPDATE public.library_migrations SET digest='changed'");
    if (stage === 'legacy FK')
      await db.pool.query('ALTER TABLE storage.copies DROP CONSTRAINT copies_book_id_fkey');
    if (stage === 'legacy uniqueness') {
      await db.pool.query('CREATE UNIQUE INDEX one_copy_per_book ON storage.copies(book_id)');
    }
    if (stage === 'packaged SQL') await appendFile(join(candidate, 'db/001-baseline.sql'), '\n');
    await writeFile(join(candidate, 'db/migrations', next + '.sql'), sql);
    await assert.rejects(
      run(candidate, db.url),
      stage === 'legacy FK'
        ? /Missing version 1 constraint/
        : stage === 'legacy uniqueness'
          ? /Incompatible version 1 table or write constraint/
          : /applied baseline migration differs/
    );
    assert.deepEqual(await observe(db.pool), { effect: false, versions: legacy ? [] : ['001-baseline'] });
  });
}

test('a failed 002 rolls back its DDL and can be corrected and retried', async (t) => {
  const db = await isolatedDatabase(t);
  const dir = await copyRelease(t);
  await run(dir, db.url);
  const file = join(dir, 'db/migrations', next + '.sql');
  await writeFile(file, sql + '\nSELECT 1 / 0;');
  await assert.rejects(run(dir, db.url), /division by zero/);
  assert.deepEqual(await observe(db.pool), { effect: false, versions: ['001-baseline'] });
  await writeFile(file, sql);
  await run(dir, db.url);
  assert.deepEqual(await observe(db.pool), { effect: true, versions: ['001-baseline', next] });
});

test('migration fixture lets an independent session finish before dropping its database', async () => {
  let teardown;
  const db = await isolatedDatabase({
    after: (fn) => {
      teardown = fn;
    }
  });
  const client = new Client({ connectionString: db.url });
  try {
    await client.connect();
  } catch (error) {
    await teardown();
    throw error;
  }
  const closing = client.query('SELECT pg_sleep(0.35)').finally(() => client.end());
  const [session, cleanup] = await Promise.allSettled([closing, teardown()]);
  assert.equal(session.status, 'fulfilled', session.reason?.message);
  assert.equal(cleanup.status, 'fulfilled', cleanup.reason?.message);
});
