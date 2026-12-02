/// <reference lib="es2024.promise" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { serve } from '@hono/node-server';
import { connectDatabase } from '../apps/api/src/database.ts';
import { createHttpApp } from '../apps/api/src/http.ts';
import { assembleLibrary } from '../apps/api/src/bootstrap/library.ts';
import { createCatalog } from '../apps/api/src/catalog/public.ts';
import { createTransactions } from '../apps/api/src/infrastructure/postgres/transactions.ts';
import type { Transactions } from '../apps/api/src/infrastructure/postgres/transactions.ts';
import contract from '../contracts/openapi.json' with { type: 'json' };

interface CatalogWriter {
  add(bookId: string): Promise<void>;
}

function catalogUnitOfWork(transactions: Transactions) {
  return (work: (books: CatalogWriter) => Promise<boolean>) =>
    transactions.run(async (sql) => {
      const books: CatalogWriter = {
        async add(id) {
          await sql.query('INSERT INTO catalog.books(book_id,title,author) VALUES ($1,$1,$1)', [id]);
        }
      };
      const accepted = await work(books);
      return { finish: accepted ? 'commit' : 'rollback', value: accepted };
    });
}
test('served method/path inventory and failure guarantees match the four public operations', async () => {
  const fail = async (): Promise<never> => {
    throw Error('test operation unavailable');
  };
  const http = createHttpApp({
    catalog: { listBooks: fail },
    storage: { readShelf: fail, listShelves: fail, acceptCopy: fail }
  });
  const expected = ['GET /v1/books', 'GET /v1/shelves', 'GET /v1/shelves/:shelfId', 'POST /v1/copies'];
  const checkInventory = (routes: typeof http.routes) =>
    assert.deepEqual(
      [
        ...new Set(routes.filter((r) => r.path.startsWith('/v1/')).map((r) => r.method + ' ' + r.path))
      ].sort(),
      expected
    );
  checkInventory(http.routes);
  assert.throws(
    () => checkInventory(http.routes.filter((r) => r.path !== '/v1/books')),
    assert.AssertionError
  );
  const checkFailure = (guarantees: Record<string, unknown>) =>
    assert.deepEqual(
      guarantees['500'] &&
        (guarantees['500'] as (typeof contract.paths)['/v1/books']['get']['responses']['500']).content[
          'application/json'
        ].schema.properties.code.enum,
      ['SERVICE_UNAVAILABLE']
    );
  for (const path of ['/v1/books', '/v1/shelves', '/v1/shelves/{shelfId}', '/v1/copies'] as const) {
    const res =
      path === '/v1/copies'
        ? await http.request(path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ bookId: 'BK-101', shelfId: 'A-01' })
          })
        : await http.request(path.replace('{shelfId}', 'A-01'));
    assert.equal(res.status, 500);
    const responses =
      path === '/v1/copies' ? contract.paths[path].post.responses : contract.paths[path].get.responses;
    checkFailure(responses);
    const { 500: removed, ...withoutFailure } = responses;
    assert.ok(removed);
    assert.throws(() => checkFailure(withoutFailure), assert.AssertionError);
    assert.deepEqual(await res.json(), { code: 'SERVICE_UNAVAILABLE' });
  }
});

test('owner directories, composition, reuse and reconciliation', { timeout: 90000 }, async (t) => {
  assert.ok(process.env.DATABASE_URL);
  const pool = connectDatabase();
  t.after(() => pool.end());
  assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name, /_test$/);
  const bookId = 'ref-' + randomUUID(),
    shelfId = 'ref-' + randomUUID();
  await pool.query('INSERT INTO storage.shelves(shelf_id,name,capacity) VALUES ($1,$1,4)', [shelfId]);
  t.after(async () => {
    const cleanup = connectDatabase();
    try {
      await cleanup.query('DELETE FROM storage.copies WHERE shelf_id=$1', [shelfId]);
      await cleanup.query('DELETE FROM storage.shelves WHERE shelf_id=$1', [shelfId]);
      await cleanup.query('DELETE FROM catalog.books WHERE book_id=$1', [bookId]);
    } finally {
      await cleanup.end();
    }
  });
  const transactions = createTransactions(pool);
  const write = catalogUnitOfWork(transactions);
  const add = (commit: boolean) =>
    write(async (books) => {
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
  await assert.rejects(pool.query('DELETE FROM catalog.books WHERE book_id=$1', [bookId]), { code: '23503' });
  assert.ok(await modules.catalog.containsBook(bookId));
  assert.deepEqual((await modules.storage.readShelf(shelfId))?.copies, [{ copyId, bookId }]);

  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  t.after(
    () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  await t.test('one existing browser build reflects renamed owner data and intake choices', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin + '/?shelf=' + shelfId);
      await page.getByText(copyId, { exact: true }).waitFor();
      await pool.query('UPDATE catalog.books SET title=$2,author=$3 WHERE book_id=$1', [
        bookId,
        'Новое название',
        'Новый автор'
      ]);
      await pool.query('UPDATE storage.shelves SET name=$2 WHERE shelf_id=$1', [shelfId, 'Новая полка']);
      await page.reload();
      await page.getByRole('heading', { name: 'Новая полка' }).waitFor();
      await page.getByRole('navigation').getByText('Новая полка').waitFor();
      const card = page.getByRole('listitem').filter({ hasText: copyId });
      await card.getByRole('heading', { name: 'Новое название' }).waitFor();
      await card.locator('.card-info').getByText('Новый автор').waitFor();
      await page.getByRole('button', { name: 'Принять экземпляр' }).click();
      assert.equal(
        await page
          .getByLabel('Книга', { exact: true })
          .locator('option[value="' + bookId + '"]')
          .textContent(),
        'Новое название · Новый автор'
      );
      assert.ok(
        (
          await page
            .getByLabel('Полка', { exact: true })
            .locator('option[value="' + shelfId + '"]')
            .textContent()
        )?.includes('Новая полка')
      );
    } finally {
      await page.close();
    }
  });
  await t.test('failed directory, retry, missing selection and empty directory', async () => {
    const page = await browser.newPage();
    try {
      await page.route(
        '**/v1/books',
        (r) => r.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } }),
        { times: 1 }
      );
      await page.goto(origin + '/?shelf=missing');
      await page.getByText(/Не удалось загрузить справочники/).waitFor();
      await page.getByRole('button', { name: 'Повторить' }).click();
      await page.getByRole('button', { name: 'Принять экземпляр' }).waitFor();
      await page.getByText(/из .* мест/).waitFor();
      await page.route('**/v1/books', (r) => r.fulfill({ json: [] }));
      await page.reload();
      await page.getByText('В каталоге пока нет книг для приёма.').waitFor();
      assert.ok(await page.getByRole('button', { name: 'Принять экземпляр' }).isDisabled());
      await page.route('**/v1/shelves', (r) => r.fulfill({ json: [] }));
      await page.reload();
      await page.getByText('В библиотеке пока нет полок.').waitFor();
    } finally {
      await page.close();
    }
  });
  await t.test(
    'uncertain intake blocks this destination through delay, failed read and navigation',
    async () => {
      const page = await browser.newPage();
      let posts = 0,
        uncertain = false;
      const pending = Promise.withResolvers<void>(),
        finish = Promise.withResolvers<void>();
      try {
        await page.route('**/v1/copies', (route) => {
          posts++;
          uncertain = true;
          return route.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } });
        });
        await page.route('**/v1/shelves/' + shelfId, async (route) => {
          if (!uncertain) return route.continue();
          pending.resolve();
          await finish.promise;
          return route.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } });
        });
        await page.goto(origin + '/?shelf=' + shelfId);
        await page.getByText(copyId, { exact: true }).waitFor();
        const open = () => page.getByRole('button', { name: 'Принять экземпляр' }).click();
        const submit = page.getByRole('dialog').getByRole('button', { name: 'Принять', exact: true });
        await open();
        await submit.click();
        await pending.promise;
        await open();
        assert.ok(await submit.isDisabled());
        await page.getByRole('button', { name: 'Закрыть' }).click();
        finish.resolve();
        await page.getByText(/Не удалось загрузить полку/).waitFor();
        await page.getByRole('navigation').getByRole('button', { name: /A-01/ }).click();
        await open();
        await page.getByLabel('Полка', { exact: true }).selectOption(shelfId);
        assert.ok(await submit.isDisabled());
        await page.getByRole('button', { name: 'Закрыть' }).click();
        await page
          .getByRole('navigation')
          .getByRole('button', { name: new RegExp(shelfId) })
          .click();
        await page.getByText(/Не удалось загрузить полку/).waitFor();
        uncertain = false;
        await page.getByRole('button', { name: 'Повторить' }).click();
        await page.getByText(copyId, { exact: true }).waitFor();
        await open();
        assert.ok(await submit.isEnabled());
        assert.equal(posts, 1);
        await submit.click();
        await pending.promise;
        await page.getByText(/Приём не подтверждён/).waitFor();
        assert.equal(posts, 2);
      } finally {
        finish.resolve();
        await page.close();
      }
    }
  );
});
