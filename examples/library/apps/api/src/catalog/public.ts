import type { SqlSession } from '../infrastructure/postgres/transactions.ts';
import { createCatalogQueries } from './infrastructure/postgres-catalog.ts';

export interface BookDescription {
  bookId: string;
  title: string;
  author: string;
}
export interface CatalogOperations {
  containsBook(bookId: string): Promise<boolean>;
  listBooks(): Promise<BookDescription[]>;
}

export function createCatalog(sql: SqlSession): CatalogOperations {
  return createCatalogQueries(sql);
}
