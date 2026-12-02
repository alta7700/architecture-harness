import type { SqlSession, Transactions } from '../infrastructure/postgres/transactions.ts';
import { createAcceptCopy } from './application/accept-copy.ts';
import type { Intake } from './application/accept-copy.ts';
import type { ReadShelf, ShelfSummary } from './application/read-shelf.ts';
import { createReadShelf, createListShelves } from './infrastructure/postgres-shelf.ts';
import { createStorageUnitOfWork } from './infrastructure/postgres-unit-of-work.ts';

export interface StorageOperations {
  acceptCopy(bookId: string, shelfId: string): Promise<Intake>;
  readShelf: ReadShelf;
  listShelves(): Promise<ShelfSummary[]>;
}

export function createStorage(
  sql: SqlSession,
  transactions: Transactions,
  containsBook: (bookId: string) => Promise<boolean>
): StorageOperations {
  return {
    acceptCopy: createAcceptCopy(containsBook, createStorageUnitOfWork(transactions)),
    readShelf: createReadShelf(sql),
    listShelves: createListShelves(sql)
  };
}
