import type { Pool } from 'pg';
import { createCatalog } from '../../modules/catalog/public.ts';
import { createTransactions } from '../../infrastructure/postgres/transactions.ts';
import { assembleStorage } from './storage.ts';

export function assembleLibrary(
  pool: Pool,
  catalogFactory = createCatalog,
  transactions = createTransactions(pool)
) {
  const catalog = catalogFactory(pool);
  const storage = assembleStorage(pool, transactions, catalog);
  return { catalog, storage };
}
