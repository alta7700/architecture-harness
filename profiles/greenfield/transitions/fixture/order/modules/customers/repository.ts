import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function customerRepository(sql: SqlSession) {
  return {
    async record(key: string) {
      await sql.query('INSERT INTO public.customer_orders (attempt_key) VALUES ($1)', [key]);
    }
  };
}
