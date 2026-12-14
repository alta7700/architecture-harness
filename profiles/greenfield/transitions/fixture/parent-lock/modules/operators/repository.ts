import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

export function operatorRepository(sql: SqlSession) {
  return {
    async enabled(key: string) {
      const row = await sql.query(
        'SELECT enabled FROM public.desk_operators WHERE operator_key = $1 FOR SHARE',
        [key]
      );
      return Boolean(row.rows[0]?.enabled);
    }
  };
}
