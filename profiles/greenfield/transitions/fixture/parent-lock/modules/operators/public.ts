import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { operatorRepository } from './repository.ts';

export function bindOperator(session: SqlSession) {
  const repository = operatorRepository(session);
  return async function authorize(key: string) {
    return await repository.enabled(key);
  };
}
