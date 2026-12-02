import { instrument } from '../../support/instrument.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { assembleLibrary } from '../../../apps/api/src/app/bootstrap/library.ts';
import { createHttpApp } from '../../../apps/api/src/app/http.ts';
import { databaseFixture } from '../../support/database.ts';
import { createUnitOfWork } from '../../../apps/api/src/infrastructure/postgres/unit-of-work.ts';
import {
  createTransactions,
  type SqlSession
} from '../../../apps/api/src/infrastructure/postgres/transactions.ts';
import { createCatalog } from '../../../apps/api/src/modules/catalog/public.ts';

interface CatalogWriter {
  add(id: string): Promise<void>;
}

function catalogRepository(sql: SqlSession): CatalogWriter {
  return {
    async add(id) {
      await sql.query('INSERT INTO catalog.books(book_id,title,author) VALUES ($1,$1,$1)', [id]);
    }
  };
}

test('directories, shared Catalog instance, second owner and non-cascading FK', async (t) => {
  const db = await databaseFixture(t);
  const pool = db.pool,
    bookId = db.bookId(),
    shelfId = await db.shelf(4);
  const transactions = createTransactions(pool);
  const uow = createUnitOfWork(transactions, catalogRepository, (accepted: boolean) =>
    accepted ? 'commit' : 'rollback'
  );
  const add = (commit: boolean) =>
    uow.run(async (books) => {
      // @ts-expect-error The Catalog callback cannot access Storage's writer.
      assert.equal(books.addCopy, undefined);
      await books.add(bookId);
      return commit;
    });
  assert.equal(await add(false), false);
  assert.equal(await createCatalog(pool).containsBook(bookId), false);
  assert.equal(await add(true), true);
  let constructions = 0,
    lookups = 0,
    lists = 0;
  const modules = assembleLibrary(
    pool,
    (sql) => {
      constructions++;
      const catalog = createCatalog(sql);
      return {
        async containsBook(id) {
          lookups++;
          return catalog.containsBook(id);
        },
        async listBooks() {
          lists++;
          return catalog.listBooks();
        }
      };
    },
    transactions
  );
  const app = createHttpApp(modules);
  const res = await app.request('/v1/copies', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ bookId, shelfId })
  });
  assert.equal(res.status, 201);
  const { copyId } = await res.json();
  const books = await (await app.request('/v1/books')).json();
  assert.ok(books.some((b: { bookId: string }) => b.bookId === bookId));
  assert.deepEqual([constructions, lookups, lists], [1, 1, 1]);
  const shelfDirectory = await modules.storage.listShelves();
  for (const ids of [books.map((b: { bookId: string }) => b.bookId), shelfDirectory.map((s) => s.shelfId)]) {
    // Fixture identifiers are ASCII. Check order even when other tests add rows.
    const reference = ids.filter((id: string) => /^(BK-\d+|[A-C]-\d+)$/.test(id));
    assert.ok(reference.length >= 3);
    assert.deepEqual(reference, [...reference].sort());
  }
  await pool.query('UPDATE catalog.books SET title=$2,author=$3 WHERE book_id=$1', [
    bookId,
    'Updated title',
    'Updated author'
  ]);
  await pool.query('UPDATE storage.shelves SET name=$2 WHERE shelf_id=$1', [shelfId, 'Renamed shelf']);
  assert.deepEqual(
    (await modules.catalog.listBooks()).find((b) => b.bookId === bookId),
    { bookId, title: 'Updated title', author: 'Updated author' }
  );
  assert.deepEqual(
    (await modules.storage.listShelves()).find((s) => s.shelfId === shelfId),
    { shelfId, name: 'Renamed shelf', capacity: 4 }
  );
  await assert.rejects(pool.query('DELETE FROM catalog.books WHERE book_id=$1', [bookId]), { code: '23503' });
  assert.ok(await modules.catalog.containsBook(bookId));
  assert.deepEqual((await modules.storage.readShelf(shelfId))?.copies, [{ copyId, bookId }]);
});

test('repository SQL is revoked before completion and rollback', async (t) => {
  const db = await databaseFixture(t);
  const commands = db.commandPool(1);
  const sent: string[] = [];
  let retained: CatalogWriter;
  let observedLateCall: Promise<void> | undefined;
  let probeRollback = false;
  const late = db.bookId();
  function probe() {
    // Capture the rejected promise immediately so it cannot become unhandled.
    observedLateCall = assert.rejects(retained.add(late), /outside its Unit of Work/);
  }
  const runner = createTransactions(
    instrument(commands, async (client, sql, values) => {
      if (sql.startsWith('INSERT')) sent.push(String(values?.[0]));
      if (sql === 'ROLLBACK' && probeRollback) probe();
      return client.query(sql, values);
    })
  );
  function binding(decide: (result: boolean) => 'commit' | 'rollback') {
    return createUnitOfWork(runner, catalogRepository, decide);
  }
  const staged = db.bookId();
  await binding(() => {
    probe();
    return 'commit';
  }).run(async (books) => {
    retained = books;
    await books.add(staged);
    return true;
  });
  assert.ok(observedLateCall);
  await observedLateCall;
  assert.deepEqual(sent, [staged]);
  const catalog = createCatalog(db.pool);
  assert.ok(await catalog.containsBook(staged));
  assert.equal(await catalog.containsBook(late), false);

  const failed = db.bookId();
  await assert.rejects(
    binding(() => {
      throw Error('completion failed');
    }).run(async (books) => {
      await books.add(failed);
      return true;
    }),
    /completion failed/
  );
  assert.equal(await catalog.containsBook(failed), false);

  observedLateCall = undefined;
  probeRollback = true;
  const afterFailure = binding(() => 'commit');
  await assert.rejects(
    afterFailure.run(async (books) => {
      retained = books;
      await books.add(failed);
      throw Error('callback failed');
    }),
    /callback failed/
  );
  assert.ok(observedLateCall);
  await observedLateCall;
  assert.equal(await catalog.containsBook(failed), false);
  assert.equal(await catalog.containsBook(late), false);
  const next = db.bookId();
  assert.ok(
    await afterFailure.run(async (books) => {
      await books.add(next);
      return true;
    })
  );
  assert.ok(await catalog.containsBook(next));
  assert.deepEqual(sent, [staged, failed, failed, next]);
});
