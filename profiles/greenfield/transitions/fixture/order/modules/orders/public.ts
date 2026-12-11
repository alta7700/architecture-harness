import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { attemptRepository } from './repository.ts';

export function bindAttempts(session: SqlSession) {
  const repo = attemptRepository(session);
  return {
    async claim(key: string) {
      await repo.claim(key);
    },
    async lock(key: string) {
      return await repo.lock(key);
    },
    async finish(key: string, outcome: string, receipt: string | null) {
      await repo.finish(key, outcome, receipt);
    },
    async save(key: string, price: number) {
      await repo.save(key, price);
    }
  };
}

interface OrderPorts extends ReturnType<typeof bindAttempts> {
  quote(item: string): Promise<{ price: number; stopped: boolean }>;
  recordCustomer(key: string): Promise<void>;
  scheduleDelivery(key: string): Promise<void>;
}
export type OrderResult = { status: string; receipt?: string };
interface OrderUnitOfWork {
  run(work: (ports: OrderPorts) => Promise<OrderResult>): Promise<OrderResult>;
}
export function createOrders(uow: OrderUnitOfWork) {
  return {
    async place(key: string, item: string, offeredPrice: number): Promise<OrderResult> {
      try {
        return await uow.run(async (ports) => {
          await ports.claim(key);
          const attempt = await ports.lock(key);
          if (attempt.outcome === 'PLACED' && attempt.receipt !== null)
            return { status: 'PLACED', receipt: attempt.receipt };
          if (attempt.outcome === 'CLOSED') return { status: 'ATTEMPT_CLOSED' };
          if (attempt.outcome !== 'PENDING') throw Error('Unknown attempt state');
          const current = await ports.quote(item);
          if (current.stopped || current.price !== offeredPrice) {
            await ports.finish(key, 'CLOSED', null);
            return { status: current.stopped ? 'ITEM_STOPPED' : 'PRICE_CHANGED' };
          }
          const receipt = 'order-' + key;
          await ports.recordCustomer(key);
          await ports.scheduleDelivery(key);
          await ports.save(key, current.price);
          await ports.finish(key, 'PLACED', receipt);
          return { status: 'PLACED', receipt };
        });
      } catch {
        return { status: 'UNKNOWN' };
      }
    }
  };
}
