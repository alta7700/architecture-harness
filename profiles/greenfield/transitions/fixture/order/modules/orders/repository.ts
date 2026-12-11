import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function attemptRepository(sql: SqlSession) {
  return {
    async claim(key: string) {
      await sql.query(
        "INSERT INTO public.order_attempts (attempt_key, outcome) VALUES ($1, 'PENDING') ON CONFLICT DO NOTHING",
        [key]
      );
    },
    async lock(key: string) {
      const row = await sql.query(
        'SELECT attempt_key, outcome, receipt FROM public.order_attempts WHERE attempt_key = $1 FOR UPDATE',
        [key]
      );
      if (row.rowCount !== 1) throw Error('Missing attempt');
      return row.rows[0] as { attempt_key: string; outcome: string; receipt: string | null };
    },
    async finish(key: string, outcome: string, receipt: string | null) {
      await sql.query('UPDATE public.order_attempts SET outcome = $2, receipt = $3 WHERE attempt_key = $1', [
        key,
        outcome,
        receipt
      ]);
    },
    async save(key: string, price: number) {
      await sql.query('INSERT INTO public.orders (attempt_key, price) VALUES ($1, $2)', [key, price]);
    }
  };
}
