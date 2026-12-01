import type { Pool } from 'pg';

interface StorageDependencies {
  containsBook: (bookId: string) => Promise<boolean>;
}

interface PhysicalCopy {
  copyId: string;
  bookId: string;
}
interface Shelf {
  shelfId: string;
  name: string;
  capacity: number;
  copies: PhysicalCopy[];
}
type Intake =
  | { accepted: true; copy: PhysicalCopy & { shelfId: string } }
  | { accepted: false; code: 'BOOK_UNKNOWN' | 'SHELF_UNKNOWN' | 'SHELF_FULL' };

function copyId(id: number) {
  return 'CP-' + String(id).padStart(5, '0');
}

export function createStorage(pool: Pool, { containsBook }: StorageDependencies) {
  return {
    async readShelf(shelfId: string): Promise<Shelf | undefined> {
      const result = await pool.query<{ name: string; capacity: number; id: number | null; book_id: string }>(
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
    },

    async acceptCopy(bookId: string, shelfId: string): Promise<Intake> {
      if (!(await containsBook(bookId))) return { accepted: false, code: 'BOOK_UNKNOWN' };
      const connection = await pool.connect();
      try {
        await connection.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        // Every intake for a shelf takes this same lock before reading its occupancy.
        const shelf = await connection.query<{ capacity: number }>(
          'SELECT capacity FROM storage.shelves WHERE shelf_id = $1 FOR UPDATE',
          [shelfId]
        );
        let result: Intake;
        if (!shelf.rows[0]) {
          result = { accepted: false, code: 'SHELF_UNKNOWN' };
        } else {
          const used = await connection.query<{ occupied: number }>(
            'SELECT COUNT(*)::integer AS occupied FROM storage.copies WHERE shelf_id = $1',
            [shelfId]
          );
          if (used.rows[0].occupied >= shelf.rows[0].capacity) {
            result = { accepted: false, code: 'SHELF_FULL' };
          } else {
            const created = await connection.query<{ id: number }>(
              'INSERT INTO storage.copies(book_id, shelf_id) VALUES ($1, $2) RETURNING id',
              [bookId, shelfId]
            );
            result = { accepted: true, copy: { copyId: copyId(created.rows[0].id), bookId, shelfId } };
          }
        }
        await connection.query('COMMIT');
        return result;
      } catch (error) {
        await connection.query('ROLLBACK');
        throw error;
      } finally {
        connection.release();
      }
    }
  };
}
