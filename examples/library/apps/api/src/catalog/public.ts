import type { Pool } from 'pg';

export function createCatalog(pool: Pool) {
  return {
    async containsBook(bookId: string): Promise<boolean> {
      const result = await pool.query('SELECT 1 FROM catalog.books WHERE book_id = $1', [bookId]);
      return result.rowCount === 1;
    }
  };
}
