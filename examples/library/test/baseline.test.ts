import { assembleLibrary } from '../apps/api/src/bootstrap/library.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { serve } from '@hono/node-server';
import { chromium } from 'playwright';
import { connectDatabase } from '../apps/api/src/database.ts';
import { createHttpApp } from '../apps/api/src/http.ts';

import contract from '../contracts/openapi.json' with { type: 'json' };

test('published identifier patterns accept library IDs and reject zero bytes', () => {
  const pattern =
    contract.paths['/v1/copies'].post.requestBody.content['application/json'].schema.properties.bookId
      .pattern;
  const shelfPattern = contract.paths['/v1/shelves/{shelfId}'].get.parameters[0].schema.pattern;
  for (const published of [pattern, shelfPattern]) {
    const identifier = new RegExp(published, 'u');
    for (const valid of ['A-01', 'BK-101', 'CP-00001', '未登録']) assert.ok(identifier.test(valid));
    assert.equal(identifier.test('A\u0000'), false);
  }
});

test('physical copies survive intake, a new connection and a fresh React shelf view', async (t) => {
  assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to a disposable database ending in _test');
  const pool = connectDatabase();
  t.after(() => pool.end());
  const db = await pool.query('SELECT current_database() AS name');
  assert.match(db.rows[0].name, /_test$/, 'Integration tests require a dedicated database ending in _test');
  const fixture = 'test-' + randomUUID();
  await pool.query('INSERT INTO storage.shelves(shelf_id, name, capacity) VALUES ($1, $2, 2)', [
    fixture,
    'Test shelf'
  ]);
  const uiIds: number[] = [];
  t.after(async () => {
    const cleanup = connectDatabase();
    try {
      await cleanup.query('DELETE FROM storage.copies WHERE shelf_id=$1 OR id=ANY($2::integer[])', [
        fixture,
        uiIds
      ]);
      await cleanup.query('DELETE FROM storage.shelves WHERE shelf_id=$1', [fixture]);
    } finally {
      await cleanup.end();
    }
  });
  const app = createHttpApp(assembleLibrary(pool));
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  t.after(
    () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const post = (body: string) =>
    fetch(origin + '/v1/copies', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const read = async (id: string) => {
    const res = await fetch(origin + '/v1/shelves/' + id);
    assert.equal(res.status, 200);
    return res.json();
  };
  await t.test('HTTP inventory, validation and capacity', async () => {
    const document = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'Library', version: '1' } });
    assert.ok(document.paths);
    assert.deepEqual(
      Object.entries(document.paths)
        .flatMap(([path, ops]) => Object.keys(ops!).map((op) => op + ' ' + path))
        .sort(),
      ['get /v1/books', 'get /v1/shelves', 'get /v1/shelves/{shelfId}', 'post /v1/copies']
    );
    assert.equal((await fetch(origin + '/v1/copies/CP-00001/move', { method: 'POST' })).status, 404);
    for (const [body, status, code] of [
      ['{', 400, 'INVALID_REQUEST'],
      ['{}', 400, 'INVALID_REQUEST'],
      [JSON.stringify({ bookId: 'BK-\u0000', shelfId: fixture }), 400, 'INVALID_REQUEST'],
      [JSON.stringify({ bookId: 'BK-101', shelfId: 'A\u0000' }), 400, 'INVALID_REQUEST'],
      [JSON.stringify({ bookId: '未登録', shelfId: fixture }), 404, 'BOOK_UNKNOWN'],
      [JSON.stringify({ bookId: 'BK-101', shelfId: 'missing' }), 404, 'SHELF_UNKNOWN']
    ] as const) {
      const res = await post(body);
      assert.equal(res.status, status);
      assert.deepEqual(await res.json(), { code });
    }
    const invalid = await fetch(origin + '/v1/shelves/A%00');
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { code: 'INVALID_REQUEST' });
    const missing = await fetch(origin + '/v1/shelves/missing');
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { code: 'SHELF_UNKNOWN' });
    assert.deepEqual((await read(fixture)).copies, []);
    const responses = await Promise.all(
      Array.from({ length: 3 }, () => post(JSON.stringify({ bookId: 'BK-101', shelfId: fixture })))
    );
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 201, 409]);
    const accepted = await Promise.all(responses.filter((r) => r.status === 201).map((r) => r.json()));
    const copies = accepted
      .map(({ copyId, bookId, shelfId }) => {
        assert.equal(shelfId, fixture);
        assert.equal(bookId, 'BK-101');
        assert.match(copyId, /^CP-\d+$/);
        return { copyId, bookId };
      })
      .sort((a, b) => a.copyId.localeCompare(b.copyId, undefined, { numeric: true }));
    assert.notEqual(copies[0].copyId, copies[1].copyId);
    assert.deepEqual(await responses.find((r) => r.status === 409)!.json(), { code: 'SHELF_FULL' });
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/setup.ts']);
    const fresh = connectDatabase();
    try {
      const res = await createHttpApp(assembleLibrary(fresh)).request('/v1/shelves/' + fixture);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), {
        shelfId: fixture,
        name: 'Test shelf',
        capacity: 2,
        copies: copies.reverse()
      });
    } finally {
      await fresh.end();
    }
  });
  await t.test('the built React screen accepts two physical copies and shows both after reload', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1180, height: 800 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(origin);
      const ids: string[] = [];
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Принять экземпляр' }).click();
        const dialog = page.getByRole('dialog', { name: 'Приём экземпляра' });
        await dialog.getByLabel('Книга').selectOption('BK-101');
        await dialog.getByLabel('Полка').selectOption('A-01');
        const response = page.waitForResponse(
          (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/v1/copies'
        );
        await dialog.getByRole('button', { name: 'Принять', exact: true }).click();
        const created = await response;
        assert.equal(created.status(), 201);
        const { copyId } = await created.json();
        ids.push(copyId);
        uiIds.push(Number(copyId.slice(3)));
        await page.getByText(copyId, { exact: true }).waitFor();
      }
      assert.notEqual(ids[0], ids[1]);
      await page.reload();
      for (const id of ids) {
        const card = page.getByRole('listitem').filter({ has: page.getByText(id, { exact: true }) });
        await card.getByRole('heading', { name: 'Атлас тихих морей' }).waitFor();
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole('button', { name: /C-03/ }).click();
      await page.getByRole('heading', { name: 'Город и архитектура' }).waitFor();
      await page.getByText(/из 4 мест/).waitFor();
      assert.equal(await page.getByText(ids[0], { exact: true }).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
});
