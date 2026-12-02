import type { BookDescription, CatalogOperations } from '../application/operations.ts';
import type { SqlSession } from '../../../infrastructure/postgres/transactions.ts';

export function createCatalogQueries(sql: SqlSession): CatalogOperations {
  return {
    async listBooks() {
      const result = await sql.query<BookDescription>(
        'SELECT book_id AS "bookId", title, author FROM catalog.books ORDER BY book_id'
      );
      return result.rows;
    },
    async containsBook(bookId: string): Promise<boolean> {
      const result = await sql.query('SELECT 1 FROM catalog.books WHERE book_id = $1', [bookId]);
      return result.rowCount === 1;
    }
  };
}
