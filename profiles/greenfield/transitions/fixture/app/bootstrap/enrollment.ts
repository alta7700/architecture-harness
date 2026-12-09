import type { Transactions } from '../../infrastructure/postgres/transactions.ts';
import { createUnitOfWork } from '../../infrastructure/postgres/unit-of-work.ts';
import { bindPass } from '../../modules/access/public.ts';
import { bindRegistration, createRegistry, type EnrollmentResult } from '../../modules/registry/public.ts';

export function bindUnitOfWork(transactions: Transactions) {
  return createUnitOfWork(
    transactions,
    (session) => ({
      ...bindRegistration(session),
      issue: bindPass(session)
    }),
    (result: EnrollmentResult) => (result.status === 'confirmed' ? 'commit' : 'rollback')
  );
}
export function bindEnrollment(transactions: Transactions) {
  return createRegistry(bindUnitOfWork(transactions));
}
