import type { Transactions } from '../../infrastructure/postgres/transactions.ts';
import type { StorageUnitOfWork } from '../application/accept-copy.ts';
import { createIntakeRepository } from './postgres-shelf.ts';

export function createStorageUnitOfWork(transactions: Transactions): StorageUnitOfWork {
  return {
    run(work) {
      return transactions.run(async (sql) => {
        const outcome = await work(createIntakeRepository(sql));
        return { finish: outcome.accepted ? 'commit' : 'rollback', value: outcome };
      });
    }
  };
}
