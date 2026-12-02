import { createAcceptCopy } from './application/accept-copy.ts';
import type { StorageUnitOfWork } from './application/accept-copy.ts';
import type { ReadShelf } from './application/read-shelf.ts';

export function createStorage(dependencies: {
  containsBook: (bookId: string) => Promise<boolean>;
  unitOfWork: StorageUnitOfWork;
  readShelf: ReadShelf;
}) {
  return {
    acceptCopy: createAcceptCopy(dependencies.containsBook, dependencies.unitOfWork),
    readShelf: dependencies.readShelf
  };
}

export type StorageOperations = ReturnType<typeof createStorage>;
export { createPostgresUnitOfWork } from './infrastructure/postgres-unit-of-work.ts';
export { createReadShelf } from './infrastructure/postgres-shelf.ts';
