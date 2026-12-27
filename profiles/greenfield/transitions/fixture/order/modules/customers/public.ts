import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { customerRepository } from './repository.ts';

export function bindCustomer(session: SqlSession) {
  const repo = customerRepository(session);
  return async function recordCustomer(key: string) {
    await repo.record(key);
  };
}
