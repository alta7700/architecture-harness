import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseFixture } from '../../support/database.ts';
import { serveTestApp } from '../../support/server.ts';
import { assembleLibrary } from '../../../apps/api/src/app/bootstrap/library.ts';
import { createHttpApp } from '../../../apps/api/src/app/http.ts';
import { execFileSync } from 'node:child_process';
import { connectDatabase } from '../../../apps/api/src/infrastructure/postgres/pool.ts';
test('HTTP inventory, validation and capacity', async (t) => {
  const db = await databaseFixture(t);
  const fixture = await db.shelf(2);
  const app = createHttpApp(assembleLibrary(db.pool));
  const origin = await serveTestApp(t, app);
  const post = (body: string) =>
    fetch(origin + '/v1/copies', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const read = async (id: string) => {
    const res = await fetch(origin + '/v1/shelves/' + id);
    assert.equal(res.status, 200);
    return res.json();
  };

  const document = app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'Library', version: '1' } });
  assert.ok(document.paths);
  assert.deepEqual(
    Object.entries(document.paths)
      .flatMap(([path, ops]) => Object.keys(ops ?? {}).map((op) => op + ' ' + path))
      .sort(),
    [
      'get /v1/books',
      'get /v1/shelves',
      'get /v1/shelves/{shelfId}',
      'post /v1/copies',
      'post /v1/copies/{copyId}/move'
    ]
  );
  assert.equal((await fetch(origin + '/v1/copies/CP-00001/move', { method: 'POST' })).status, 400);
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
  const refusal = responses.find((r) => r.status === 409);
  assert.ok(refusal);
  assert.deepEqual(await refusal.json(), { code: 'SHELF_FULL' });
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/setup.ts']);
  const fresh = connectDatabase();
  try {
    const res = await createHttpApp(assembleLibrary(fresh)).request('/v1/shelves/' + fixture);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      shelfId: fixture,
      name: fixture,
      capacity: 2,
      copies: copies.reverse()
    });
  } finally {
    await fresh.end();
  }
});
