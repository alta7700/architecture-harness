import type { Transactions } from '../../infrastructure/postgres/transactions.ts';
import { createUnitOfWork } from '../../infrastructure/postgres/unit-of-work.ts';
import { bindOperator } from '../../modules/operators/public.ts';
import {
  bindInspection,
  bindReview,
  createRegistry,
  type DeskResult
} from '../../modules/registry/public.ts';

export function inspectionUnitOfWork(transactions: Transactions) {
  return createUnitOfWork(
    transactions,
    (session) => ({ ...bindInspection(session), authorize: bindOperator(session) }),
    (result: DeskResult) => (result.status === 'UNKNOWN' ? 'rollback' : 'commit')
  );
}
export function reviewUnitOfWork(transactions: Transactions) {
  return createUnitOfWork(
    transactions,
    (session) => ({ ...bindReview(session), authorize: bindOperator(session) }),
    (result: DeskResult) => (result.status === 'UNKNOWN' ? 'rollback' : 'commit')
  );
}
export function bindDeskInspections(transactions: Transactions) {
  return createRegistry(inspectionUnitOfWork(transactions));
}
export function bindDeskReviews(transactions: Transactions) {
  return createRegistry(reviewUnitOfWork(transactions));
}
