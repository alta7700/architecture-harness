/// <reference lib="es2024.promise" />
import { witness } from '../../support/witness.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { assembleLibrary } from '../../../apps/api/src/app/bootstrap/library.ts';
import { createHttpApp } from '../../../apps/api/src/app/http.ts';
import { databaseFixture } from '../../support/database.ts';
import { serveTestApp } from '../../support/server.ts';
import { launchBrowser } from '../../support/browser.ts';

test('owner directories and reconciliation in the built client', { timeout: 90000 }, async (t) => {
  const db = await databaseFixture(t);
  const pool = db.pool,
    bookId = db.bookId(),
    shelfId = await db.shelf(4);
  await pool.query('INSERT INTO catalog.books(book_id,title,author) VALUES($1,$1,$1)', [bookId]);
  const modules = assembleLibrary(pool);
  const accepted = await modules.storage.acceptCopy(bookId, shelfId);
  assert.ok(accepted.accepted);
  const { copyId } = accepted.copy;
  const origin = await serveTestApp(t, createHttpApp(modules));
  const browser = await launchBrowser(t);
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
        await witness(pending.promise, 'the destination reconciliation GET');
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
        await page.getByText(/Приём не подтверждён/).waitFor();
        assert.equal(posts, 2);
      } finally {
        finish.resolve();
        await page.close();
      }
    }
  );
});
