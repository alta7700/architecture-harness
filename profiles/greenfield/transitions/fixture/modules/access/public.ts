import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { passRepository } from './repository.ts';

export function bindPass(session: SqlSession) {
  const repository = passRepository(session);
  return async function issue(id: string) {
    await repository.save(id);
  };
}
