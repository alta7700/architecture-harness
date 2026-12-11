import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { deliveryRepository } from './repository.ts';

export function bindDelivery(session: SqlSession) {
  const repo = deliveryRepository(session);
  return async function scheduleDelivery(key: string) {
    await repo.schedule(key);
  };
}
