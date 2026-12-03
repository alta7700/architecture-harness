import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { createCatalogQueries } from './infrastructure/postgres-catalog.ts';

import type { CatalogOperations } from './application/operations.ts';
export type { BookDescription, CatalogOperations } from './application/operations.ts';
export { createCatalogRoutes } from './presentation/http/routes.ts';

export function createCatalog(sql: SqlSession): CatalogOperations {
  return createCatalogQueries(sql);
}
