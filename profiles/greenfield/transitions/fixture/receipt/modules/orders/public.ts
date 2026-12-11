import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { attemptRepository } from './repository.ts';

export function bindAttempts(session: SqlSession) {
  const repo = attemptRepository(session);
  return {
    claim: (key: string) => repo.claim(key),
    lock: (key: string) => repo.lock(key),
    finish: (key: string, outcome: string, number: string | null) => repo.finish(key, outcome, number),
    save: (amount: number) => repo.save(amount),
    load: (number: string) => repo.load(number)
  };
}

interface OrderPorts extends ReturnType<typeof bindAttempts> {
  quote(item: string): Promise<{ price: number; stopped: boolean }>;
  recordCustomer(number: string): Promise<void>;
  scheduleDelivery(number: string): Promise<void>;
}
export type OrderResult = {
  status: string;
  receipt?: { attempt: string; number: string; createdAt: string; status: string; amount: number };
};
interface OrderUnitOfWork {
  run(work: (ports: OrderPorts) => Promise<OrderResult>): Promise<OrderResult>;
}

function placed(attempt: string, order: Awaited<ReturnType<OrderPorts['save']>>): OrderResult {
  return {
    status: 'PLACED',
    receipt: {
      attempt,
      number: order.order_number,
      createdAt: order.created_at.toISOString(),
      status: order.status,
      amount: order.amount
    }
  };
}

export function createOrders(uow: OrderUnitOfWork) {
  return {
    async place(attempt: string, item: string, offeredPrice: number): Promise<OrderResult> {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(attempt));
      const key = Buffer.from(digest).toString('hex');
      try {
        return await uow.run(async (ports) => {
          await ports.claim(key);
          const previous = await ports.lock(key);
          if (previous.outcome === 'PLACED' && previous.order_number !== null)
            return placed(attempt, await ports.load(previous.order_number));
          if (previous.outcome === 'CLOSED') return { status: 'ATTEMPT_CLOSED' };
          if (previous.outcome !== 'PENDING') throw Error('Unknown attempt state');
          const current = await ports.quote(item);
          if (current.stopped || current.price !== offeredPrice) {
            await ports.finish(key, 'CLOSED', null);
            return { status: current.stopped ? 'ITEM_STOPPED' : 'PRICE_CHANGED' };
          }
          const order = await ports.save(current.price);
          await ports.recordCustomer(order.order_number);
          await ports.scheduleDelivery(order.order_number);
          await ports.finish(key, 'PLACED', order.order_number);
          return placed(attempt, order);
        });
      } catch {
        return { status: 'UNKNOWN' };
      }
    }
  };
}
