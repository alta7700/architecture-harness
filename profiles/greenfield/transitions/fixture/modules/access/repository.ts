import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function passRepository(sql: SqlSession) {
  return {
    async save(id: string) {
      await sql.query('INSERT INTO public.passes (id) VALUES ($1)', [id]);
    }
  };
}
