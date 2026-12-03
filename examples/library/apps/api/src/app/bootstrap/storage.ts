import type { CatalogOperations } from '../../modules/catalog/public.ts';
import type { SqlSession, Transactions } from '../../infrastructure/postgres/transactions.ts';
import { createStorage } from '../../modules/storage/public.ts';

export function assembleStorage(
  sql: SqlSession,
  transactions: Transactions,
  catalog: Pick<CatalogOperations, 'containsBook'>
) {
  return createStorage(sql, transactions, catalog.containsBook);
}
