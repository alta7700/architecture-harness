import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { Pool } from 'pg';

export async function databaseFixture(t: TestContext) {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, 'Set DATABASE_URL to a disposable database ending in _test');
  const pool = new Pool({ connectionString });
  const shelves: string[] = [],
    books: string[] = [];
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name, /_test$/);
  } catch (error) {
    await pool.end();
    throw error;
  }
  t.after(async () => {
    try {
      await pool.query('DELETE FROM storage.copies WHERE shelf_id=ANY($1)', [shelves]);
      await pool.query('DELETE FROM storage.shelves WHERE shelf_id=ANY($1)', [shelves]);
      await pool.query('DELETE FROM catalog.books WHERE book_id=ANY($1)', [books]);
    } finally {
      await pool.end();
    }
  });
  return {
    pool,
    async shelf(capacity = 1) {
      const id = 'test-' + randomUUID();
      shelves.push(id);
      await pool.query('INSERT INTO storage.shelves(shelf_id,name,capacity) VALUES($1,$1,$2)', [
        id,
        capacity
      ]);
      return id;
    },
    bookId() {
      const id = 'book-' + randomUUID();
      books.push(id);
      return id;
    },
    async copies(id: string) {
      return (await pool.query('SELECT id FROM storage.copies WHERE shelf_id=$1', [id])).rows.length;
    },
    commandPool(max = 2) {
      const commands = new Pool({ connectionString, max });
      t.after(() => commands.end());
      return commands;
    }
  };
}
