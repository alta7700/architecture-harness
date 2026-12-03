import { createUnitOfWork } from '../../../infrastructure/postgres/unit-of-work.ts';
import type { Transactions } from '../../../infrastructure/postgres/transactions.ts';
import type { StorageUnitOfWork } from '../application/accept-copy.ts';
import type { MoveUnitOfWork } from '../application/move-copy.ts';
import { createIntakeRepository, createMoveRepository } from './postgres-shelf.ts';

export function createStorageUnitOfWork(transactions: Transactions): StorageUnitOfWork {
  return createUnitOfWork(transactions, createIntakeRepository, complete);
}

function complete(outcome: { accepted: boolean }) {
  return outcome.accepted ? 'commit' : 'rollback';
}

export function createMoveUnitOfWork(transactions: Transactions): MoveUnitOfWork {
  return createUnitOfWork(transactions, createMoveRepository, complete);
}
