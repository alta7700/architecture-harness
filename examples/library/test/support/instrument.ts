import type { Pool, PoolClient, QueryResult } from 'pg';
import { createHttpApp } from '../../apps/api/src/app/http.ts';
import { createTransactions } from '../../apps/api/src/infrastructure/postgres/transactions.ts';
import { createCatalog } from '../../apps/api/src/modules/catalog/public.ts';
import { createStorage } from '../../apps/api/src/modules/storage/public.ts';

// Instrument only the connection supplied to the production adapter. Every delegated query runs on PostgreSQL.
type Intercept = (client: PoolClient, statement: string, values?: unknown[]) => Promise<QueryResult>;
export function instrument(pool: Pool, intercept: Intercept, released?: (destroy: boolean) => void) {
  return {
    async connect() {
      const client = await pool.connect();
      return new Proxy(client, {
        get(target, key) {
          if (key === 'query') return (sql: string, values?: unknown[]) => intercept(target, sql, values);
          if (key === 'release')
            return (destroy = false) => {
              released?.(destroy);
              target.release(destroy);
            };
          return Reflect.get(target, key);
        }
      });
    }
  };
}

export function appOnConnection(observer: Pool, connectionProvider: { connect(): Promise<PoolClient> }) {
  const catalog = createCatalog(observer);
  return createHttpApp({
    catalog,
    storage: createStorage(observer, createTransactions(connectionProvider), catalog.containsBook)
  });
}
