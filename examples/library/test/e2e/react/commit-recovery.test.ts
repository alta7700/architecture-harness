/// <reference lib="es2024.promise" />
import { witness } from '../../support/witness.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseFixture } from '../../support/database.ts';
import { serveTestApp } from '../../support/server.ts';
import { launchBrowser } from '../../support/browser.ts';
import { appOnConnection, instrument } from '../../support/instrument.ts';

test('Chromium rereads the selected destination after lost acknowledgement', async (t) => {
  const db = await databaseFixture(t),
    commands = db.commandPool();
  const id = await db.shelf(2);
  const inserted: number[] = [];
  let posts = 0;
  const http = appOnConnection(
    db.pool,
    instrument(commands, async (client, sql, values) => {
      const result = await client.query(sql, values);
      if (sql.startsWith('INSERT')) inserted.push(result.rows[0].id);
      if (sql === 'COMMIT') {
        posts++;
        throw new Error('test lost the commit acknowledgement');
      }
      return result;
    })
  );
  const origin = await serveTestApp(t, http);
  const browser = await launchBrowser(t);
  const page = await browser.newPage();
  await page.goto(origin + '/?shelf=A-01');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Принять экземпляр' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Книга').selectOption('BK-101');
    await dialog.getByLabel('Полка').selectOption(id);
    const refresh = page.waitForResponse(
      (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/v1/shelves/' + id
    );
    await dialog.getByRole('button', { name: 'Принять', exact: true }).click();
    assert.equal((await refresh).status(), 200);
    await page.getByText(/Приём не подтверждён/).waitFor();
    await page.getByText('CP-' + String(inserted[i]).padStart(5, '0'), { exact: true }).waitFor();
    assert.equal(posts, i + 1);
  }
});

test('reload after a committed intake preserves the destination until a fresh read succeeds', async (t) => {
  const db = await databaseFixture(t),
    commands = db.commandPool();
  const id = await db.shelf(2);
  const { copies } = db;
  const committed = Promise.withResolvers<void>(),
    ack = Promise.withResolvers<void>();
  const http = appOnConnection(
    db.pool,
    instrument(commands, async (client, sql, values) => {
      const result = await client.query(sql, values);
      if (sql === 'COMMIT') {
        committed.resolve();
        await ack.promise;
      }
      return result;
    })
  );
  const origin = await serveTestApp(t, http);
  const browser = await launchBrowser(t);
  const page = await browser.newPage();
  const reading = Promise.withResolvers<void>(),
    failRead = Promise.withResolvers<void>();
  try {
    let requests = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && new URL(req.url()).pathname === '/v1/copies') requests++;
    });
    await page.goto(origin + '/?shelf=' + id);
    await page.getByText('На этой полке пока нет экземпляров.').waitFor();
    const dialog = page.getByRole('dialog');
    const open = () => page.getByRole('button', { name: 'Принять экземпляр' }).click();
    const submit = dialog.getByRole('button', { name: 'Принять', exact: true });
    await open();
    await dialog.getByLabel('Книга').selectOption('BK-101');
    await submit.click();
    await witness(committed.promise, 'PostgreSQL to commit intake');
    assert.equal(await copies(id), 1);
    await page.route(
      '**/v1/shelves/' + id,
      async (route) => {
        reading.resolve();
        await failRead.promise;
        await route.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } });
      },
      { times: 1 }
    );
    await page.reload();
    await witness(reading.promise, 'the reloaded page to read the destination');
    await open();
    assert.ok(await submit.isDisabled());
    await dialog.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
    await dialog.getByRole('button', { name: 'Закрыть' }).click();
    failRead.resolve();
    await page.getByText(/Не удалось загрузить полку/).waitFor();
    await open();
    assert.ok(await submit.isDisabled());
    await dialog.getByRole('button', { name: 'Закрыть' }).click();
    assert.equal(requests, 1);
    assert.equal(await copies(id), 1);
    ack.resolve();
    await page.getByRole('button', { name: 'Повторить' }).click();
    await page.getByText('1 из 2 мест').waitFor();
    await open();
    assert.ok(await submit.isEnabled());
    await submit.click();
    await page.getByText('2 из 2 мест').waitFor();
    assert.equal(requests, 2);
    assert.equal(await copies(id), 2);
  } finally {
    ack.resolve();
    failRead.resolve();
  }
});
