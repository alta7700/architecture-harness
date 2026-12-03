import type { SqlSession } from '../../../infrastructure/postgres/transactions.ts';
import type { MoveRepository } from '../application/move-copy.ts';
import type { IntakeRepository } from '../application/accept-copy.ts';
import type { ReadShelf, ShelfSummary } from '../application/read-shelf.ts';

function copyId(id: number) {
  return 'CP-' + String(id).padStart(5, '0');
}

async function readShelfSpace(sql: SqlSession, shelfId: string, capacity: number) {
  // READ COMMITTED gives this statement a fresh snapshot after any lock wait.
  const count = await sql.query<{ occupied: number }>(
    'SELECT COUNT(*)::integer AS occupied FROM storage.copies WHERE shelf_id = $1',
    [shelfId]
  );
  return { shelfId, capacity, occupied: count.rows[0].occupied };
}

function inventoryNumber(publicId: string): number | undefined {
  const value = Number(publicId.slice(3));
  if (!Number.isInteger(value) || value < 1 || value > 2147483647 || copyId(value) !== publicId)
    return undefined;
  return value;
}

export function createMoveRepository(sql: SqlSession): MoveRepository {
  return {
    async lockCopy(publicId) {
      const id = inventoryNumber(publicId);
      if (id === undefined) return undefined;
      const result = await sql.query<{ bookId: string; shelfId: string }>(
        'SELECT book_id AS "bookId", shelf_id AS "shelfId" FROM storage.copies WHERE id = $1 FOR UPDATE',
        [id]
      );
      return result.rows[0];
    },
    async lockShelves(source, destination) {
      const locked = await sql.query<{ shelf_id: string; capacity: number }>(
        'SELECT shelf_id, capacity FROM storage.shelves WHERE shelf_id IN ($1, $2) ORDER BY shelf_id COLLATE "C" FOR UPDATE',
        [source, destination]
      );
      const target = locked.rows.find((row) => row.shelf_id === destination);
      if (!target) return undefined;
      return readShelfSpace(sql, destination, target.capacity);
    },
    async movePlacement(publicId, destination) {
      const result = await sql.query('UPDATE storage.copies SET shelf_id = $1 WHERE id = $2', [
        destination,
        inventoryNumber(publicId)
      ]);
      if (result.rowCount !== 1) throw Error('Expected to move exactly one locked copy');
    }
  };
}

export function createIntakeRepository(sql: SqlSession): IntakeRepository {
  return {
    async lockShelf(shelfId) {
      const shelf = await sql.query<{ capacity: number }>(
        'SELECT capacity FROM storage.shelves WHERE shelf_id = $1 FOR UPDATE',
        [shelfId]
      );
      if (!shelf.rows[0]) return undefined;
      return readShelfSpace(sql, shelfId, shelf.rows[0].capacity);
    },
    async addCopy(placement) {
      const result = await sql.query<{ id: number }>(
        'INSERT INTO storage.copies(book_id, shelf_id) VALUES ($1, $2) RETURNING id',
        [placement.bookId, placement.shelfId]
      );
      return { ...placement, copyId: copyId(result.rows[0].id) };
    }
  };
}

export function createReadShelf(sql: SqlSession): ReadShelf {
  return async (shelfId) => {
    const result = await sql.query<{ name: string; capacity: number; id: number | null; book_id: string }>(
      `SELECT s.name, s.capacity, c.id, c.book_id FROM storage.shelves s
       LEFT JOIN storage.copies c ON c.shelf_id = s.shelf_id
       WHERE s.shelf_id = $1 ORDER BY c.id DESC`,
      [shelfId]
    );
    const first = result.rows[0];
    if (!first) return undefined;
    const copies = result.rows.flatMap((row) =>
      row.id === null ? [] : [{ copyId: copyId(row.id), bookId: row.book_id }]
    );
    return { shelfId, name: first.name, capacity: first.capacity, copies };
  };
}

export function createListShelves(sql: SqlSession) {
  return async () => {
    const result = await sql.query<ShelfSummary>(
      'SELECT shelf_id AS "shelfId", name, capacity FROM storage.shelves ORDER BY shelf_id'
    );
    return result.rows;
  };
}
