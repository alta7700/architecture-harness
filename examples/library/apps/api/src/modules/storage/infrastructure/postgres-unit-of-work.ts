import { createUnitOfWork } from '../../../infrastructure/postgres/unit-of-work.ts';
import type { Transactions } from '../../../infrastructure/postgres/transactions.ts';
import type { StorageUnitOfWork } from '../application/accept-copy.ts';
import { createIntakeRepository } from './postgres-shelf.ts';

export function createStorageUnitOfWork(transactions: Transactions): StorageUnitOfWork {
  return createUnitOfWork(transactions, createIntakeRepository, (outcome: { accepted: boolean }) =>
    outcome.accepted ? 'commit' : 'rollback'
  );
}
