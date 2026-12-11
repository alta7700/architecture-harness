import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { catalogRepository } from './repository.ts';

export function bindQuote(session: SqlSession) {
  const repo = catalogRepository(session);
  return async function quote(item: string) {
    const price = await repo.price(item);
    const stopped = await repo.stopped(item);
    return { price, stopped };
  };
}
