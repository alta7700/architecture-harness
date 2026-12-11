import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

type OrderRow = { order_number: string; created_at: Date; status: string; amount: number };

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
        'SELECT attempt_key, outcome, order_number FROM public.order_attempts WHERE attempt_key = $1 FOR UPDATE',
        [key]
      );
      if (row.rowCount !== 1) throw Error('Missing attempt');
      return row.rows[0] as { attempt_key: string; outcome: string; order_number: string | null };
    },
    async finish(key: string, outcome: string, number: string | null) {
      await sql.query(
        'UPDATE public.order_attempts SET outcome = $2, order_number = $3 WHERE attempt_key = $1',
        [key, outcome, number]
      );
    },
    async save(amount: number) {
      const result = await sql.query(
        "INSERT INTO public.orders (created_at, status, amount) VALUES (CURRENT_TIMESTAMP, 'PLACED', $1) RETURNING order_number, created_at, status, amount",
        [amount]
      );
      return result.rows[0] as OrderRow;
    },
    async load(number: string) {
      const result = await sql.query(
        'SELECT order_number, created_at, status, amount FROM public.orders WHERE order_number = $1',
        [number]
      );
      if (result.rowCount !== 1) throw Error('Missing order');
      return result.rows[0] as OrderRow;
    }
  };
}
