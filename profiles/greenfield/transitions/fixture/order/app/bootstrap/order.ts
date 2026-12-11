import { createUnitOfWork } from '../../infrastructure/postgres/unit-of-work.ts';
import type { Transactions } from '../../infrastructure/postgres/transactions.ts';
import { bindQuote } from '../../modules/catalog/public.ts';
import { bindCustomer } from '../../modules/customers/public.ts';
import { bindDelivery } from '../../modules/delivery/public.ts';
import { bindAttempts, createOrders, type OrderResult } from '../../modules/orders/public.ts';

export function bindOrderUnitOfWork(transactions: Transactions) {
  return createUnitOfWork(
    transactions,
    (session) => ({
      ...bindAttempts(session),
      quote: bindQuote(session),
      recordCustomer: bindCustomer(session),
      scheduleDelivery: bindDelivery(session)
    }),
    (result: OrderResult) => (result.status === 'UNKNOWN' ? 'rollback' : 'commit')
  );
}
export function bindOrders(transactions: Transactions) {
  return createOrders(bindOrderUnitOfWork(transactions));
}
