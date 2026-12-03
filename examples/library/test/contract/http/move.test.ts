import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import type { TestContext } from 'node:test';
import test from 'node:test';
import { assembleLibrary } from '../../../apps/api/src/app/bootstrap/library.ts';
import { createHttpApp } from '../../../apps/api/src/app/http.ts';
import { databaseFixture } from '../../support/database.ts';

type Placement = { copyId: string; bookId: string; shelfId: string };

async function moveFixture(t: TestContext) {
  const db = await databaseFixture(t);
  const writer = createHttpApp(assembleLibrary(db.commandPool()));
  // Public reads use a separate pool so they can observe only committed placements.
  const reader = createHttpApp(assembleLibrary(db.pool));
  const source = await db.shelf(4);
  const destination = await db.shelf(3);
  const full = await db.shelf(1);
  const shelves = [source, destination, full];

  async function accept(shelfId: string, bookId: string): Promise<Placement> {
    const response = await writer.request('/v1/copies', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookId, shelfId })
    });
    assert.equal(response.status, 201);
    return response.json();
  }

  const selected = await accept(source, 'BK-101');
  const sibling = await accept(source, 'BK-101');
  const other = await accept(full, 'BK-102');
  const original = [selected, sibling, other];

  async function assertPlacement(expected: Placement[]) {
    const actual: Placement[] = [];
    for (const shelfId of shelves) {
      const response = await reader.request('/v1/shelves/' + shelfId);
      assert.equal(response.status, 200);
      const shelf = await response.json();
      assert.equal(shelf.shelfId, shelfId);
      for (const copy of shelf.copies) actual.push({ ...copy, shelfId: shelf.shelfId });
    }
    const byId = (a: Placement, b: Placement) => a.copyId.localeCompare(b.copyId);
    assert.deepEqual(actual.sort(byId), [...expected].sort(byId), 'complete public placement');
  }

  function post(copyId: string, body?: string) {
    return writer.request('/v1/copies/' + encodeURIComponent(copyId) + '/move', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body
    });
  }
  function move(copyId: string, expectedSourceShelfId: string, destinationShelfId: string) {
    return post(copyId, JSON.stringify({ expectedSourceShelfId, destinationShelfId }));
  }
  await assertPlacement(original);
  return { db, selected, source, full, destination, original, assertPlacement, post, move };
}

async function outcome(response: Response, status: number, body: object) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json\b/);
  assert.deepEqual(await response.json(), body);
}

test('public full-shelf refusal preserves every placement', async (t) => {
  const f = await moveFixture(t);
  await outcome(await f.move(f.selected.copyId, f.source, f.full), 409, { code: 'SHELF_FULL' });
  await f.assertPlacement(f.original);
});

test('public move validates input before lookup and preserves siblings for every result', async (t) => {
  const f = await moveFixture(t);
  const { copyId } = f.selected;
  for (const body of [
    undefined,
    '{',
    'null',
    '[]',
    '{}',
    JSON.stringify({ expectedSourceShelfId: f.source }),
    JSON.stringify({ destinationShelfId: f.destination }),
    JSON.stringify({ expectedSourceShelfId: f.source, destinationShelfId: f.destination, extra: true }),
    JSON.stringify({ expectedSourceShelfId: 1, destinationShelfId: f.destination })
  ]) {
    await outcome(await f.post(copyId, body), 400, { code: 'INVALID_REQUEST' });
    await f.assertPlacement(f.original);
  }
  for (const [id, source, dest] of [
    ['x'.repeat(65), f.source, f.destination],
    ['CP-\u0000', f.source, f.destination],
    [copyId, '', f.destination],
    [copyId, f.source, '\u0000'],
    [copyId, f.source, 's'.repeat(65)],
    ['missing', f.full, f.full]
  ]) {
    await outcome(await f.move(id, source, dest), 400, { code: 'INVALID_REQUEST' });
    await f.assertPlacement(f.original);
  }
  for (const id of [
    'missing',
    'CP-' + '0' + copyId.slice(3),
    'CP-2147483648',
    'CP-' + '9'.repeat(61),
    '未登録'
  ]) {
    await outcome(await f.move(id, 'missing-source', 'missing-destination'), 404, { code: 'COPY_UNKNOWN' });
    await f.assertPlacement(f.original);
  }

  await outcome(await f.move(copyId, 'missing-source', f.destination), 409, { code: 'COPY_MOVED' });
  await f.assertPlacement(f.original);
  await outcome(await f.move(copyId, f.source, 'missing-destination'), 404, { code: 'SHELF_UNKNOWN' });
  await f.assertPlacement(f.original);
  await outcome(await f.move(copyId, f.source, f.destination), 200, { copyId, shelfId: f.destination });
  const moved = f.original.map((copy) =>
    copy.copyId === copyId ? { ...copy, shelfId: f.destination } : copy
  );
  await f.assertPlacement(moved);
  for (const destination of [f.destination, f.full, 'missing-destination']) {
    await outcome(await f.move(copyId, f.source, destination), 409, { code: 'COPY_MOVED' });
    await f.assertPlacement(moved);
  }
});

test('a public inventory ID above 99,999 resolves exactly', async (t) => {
  const f = await moveFixture(t);
  // Reserve a high fixture ID without advancing the sequence used by concurrent intake tests.
  let id: number;
  for (;;) {
    id = randomInt(100_000, 2_000_000_000);
    const inserted = await f.db.pool.query(
      'INSERT INTO storage.copies(id,book_id,shelf_id) OVERRIDING SYSTEM VALUE VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',
      [id, 'BK-101', f.source]
    );
    if (inserted.rowCount === 1) break;
  }
  const copy = { copyId: 'CP-' + id, bookId: 'BK-101', shelfId: f.source };
  const expected = [...f.original, copy];
  await f.assertPlacement(expected);
  await outcome(await f.move('CP-0' + id, f.source, f.destination), 404, { code: 'COPY_UNKNOWN' });
  await f.assertPlacement(expected);
  await outcome(await f.move(copy.copyId, f.source, f.destination), 200, {
    copyId: copy.copyId,
    shelfId: f.destination
  });
  await f.assertPlacement([...f.original, { ...copy, shelfId: f.destination }]);
});
