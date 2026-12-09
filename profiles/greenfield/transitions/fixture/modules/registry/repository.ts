import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function registrationRepository(sql: SqlSession) {
  return {
    async isOpen() {
      const result = await sql.query('SELECT enabled FROM public.enrollment_slots WHERE id = 1 FOR UPDATE');
      return result.rows[0].enabled === true;
    },
    async exists(id: string) {
      const result = await sql.query('SELECT id FROM public.enrollments WHERE id = $1', [id]);
      return result.rowCount === 1;
    },
    async save(id: string) {
      await sql.query('INSERT INTO public.enrollments (id) VALUES ($1)', [id]);
    }
  };
}
