import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function catalogRepository(sql: SqlSession) {
  return {
    async price(item: string) {
      const row = await sql.query('SELECT price FROM public.item_prices WHERE item = $1 FOR SHARE', [item]);
      return row.rows[0].price as number;
    },
    async stopped(item: string) {
      const row = await sql.query('SELECT stopped FROM public.item_stops WHERE item = $1 FOR SHARE', [item]);
      return row.rows[0].stopped as boolean;
    }
  };
}
