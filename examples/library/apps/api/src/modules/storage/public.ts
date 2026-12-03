import type { SqlSession, Transactions } from '../../infrastructure/postgres/transactions.ts';
import { createAcceptCopy } from './application/accept-copy.ts';
import { createMoveCopy } from './application/move-copy.ts';
import { createReadShelf, createListShelves } from './infrastructure/postgres-shelf.ts';
import { createStorageUnitOfWork, createMoveUnitOfWork } from './infrastructure/postgres-unit-of-work.ts';

import type { StorageOperations } from './application/operations.ts';
export type { StorageOperations } from './application/operations.ts';
export { createStorageRoutes } from './presentation/http/routes.ts';

export function createStorage(
  sql: SqlSession,
  transactions: Transactions,
  containsBook: (bookId: string) => Promise<boolean>
): StorageOperations {
  return {
    moveCopy: createMoveCopy(createMoveUnitOfWork(transactions)),
    acceptCopy: createAcceptCopy(containsBook, createStorageUnitOfWork(transactions)),
    readShelf: createReadShelf(sql),
    listShelves: createListShelves(sql)
  };
}
