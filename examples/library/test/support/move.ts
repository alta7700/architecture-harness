import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { Pool } from 'pg';
import { databaseFixture } from './database.ts';
import { appOnConnection } from './instrument.ts';

export type App = ReturnType<typeof appOnConnection>;
export type Placement = { copyId: string; bookId: string; shelfId: string };

function post(app: App, path: string, value: unknown): Promise<Response> {
  return Promise.resolve(
    app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(value)
    })
  );
}

export function move(app: App, copyId: string, expectedSourceShelfId: string, destinationShelfId: string) {
  return post(app, `/v1/copies/${encodeURIComponent(copyId)}/move`, {
    expectedSourceShelfId,
    destinationShelfId
  });
}

export function intake(app: App, bookId: string, shelfId: string) {
  return post(app, '/v1/copies', { bookId, shelfId });
}

export async function moveFixture(t: TestContext) {
  const db = await databaseFixture(t);
  const app = appOnConnection(db.pool, db.commandPool());
  async function accept(shelfId: string, bookId = 'BK-101'): Promise<Placement> {
    const response = await intake(app, bookId, shelfId);
    assert.equal(response.status, 201);
    const copy = (await response.json()) as Placement;
    assert.equal(copy.bookId, bookId);
    assert.equal(copy.shelfId, shelfId);
    assert.match(copy.copyId, /^CP-\d+$/);
    return copy;
  }
  async function placements(shelfIds: string[], expected: Placement[]) {
    // A new pool cannot reuse the command session or its transaction snapshot.
    const reader = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    const sorted = (rows: Placement[]) => [...rows].sort((a, b) => a.copyId.localeCompare(b.copyId));
    try {
      const observed = await reader.query<{ id: number; book_id: string; shelf_id: string }>(
        'SELECT id, book_id, shelf_id FROM storage.copies WHERE shelf_id = ANY($1)',
        [shelfIds]
      );
      const rows = observed.rows.map((r) => ({
        copyId: `CP-${String(r.id).padStart(5, '0')}`,
        bookId: r.book_id,
        shelfId: r.shelf_id
      }));
      assert.deepEqual(sorted(rows), sorted(expected), 'committed placements on a fresh PostgreSQL session');
      const api = appOnConnection(reader, reader);
      const visible: Placement[] = [];
      for (const shelfId of shelfIds) {
        const response = await api.request(`/v1/shelves/${encodeURIComponent(shelfId)}`);
        assert.equal(response.status, 200);
        const shelf = (await response.json()) as { shelfId: string; copies: Omit<Placement, 'shelfId'>[] };
        assert.equal(shelf.shelfId, shelfId);
        visible.push(...shelf.copies.map((copy) => ({ ...copy, shelfId })));
      }
      assert.deepEqual(sorted(visible), sorted(expected), 'published shelf contents after the command');
    } finally {
      await reader.end();
    }
  }
  return { ...db, app, accept, placements };
}
