import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function deliveryRepository(sql: SqlSession) {
  return {
    async schedule(key: string) {
      await sql.query('INSERT INTO public.deliveries (attempt_key) VALUES ($1)', [key]);
    }
  };
}
