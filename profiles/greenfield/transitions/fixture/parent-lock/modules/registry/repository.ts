import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';

function revisionQueries(sql: SqlSession) {
  return {
    async recorded(key: string) {
      const row = await sql.query('SELECT request_key FROM public.desk_revisions WHERE request_key = $1', [
        key
      ]);
      return row.rowCount === 1;
    },
    async latest(desk: string) {
      const row = await sql.query(
        'SELECT version FROM public.desk_revisions WHERE desk_id = $1 ORDER BY version DESC LIMIT 1',
        [desk]
      );
      return Number(row.rows[0]?.version ?? 0);
    }
  };
}

export function inspectionRepository(sql: SqlSession) {
  return {
    ...revisionQueries(sql),
    async lock(desk: string) {
      const row = await sql.query('SELECT desk_id FROM public.desks WHERE desk_id = $1 FOR UPDATE', [desk]);
      return row.rowCount === 1;
    },
    async append(key: string, desk: string, version: number) {
      await sql.query(
        "INSERT INTO public.desk_revisions (request_key, desk_id, version, kind) VALUES ($1, $2, $3, 'inspection')",
        [key, desk, version]
      );
    }
  };
}

export function reviewRepository(sql: SqlSession) {
  return {
    ...revisionQueries(sql),
    async lock(desk: string) {
      const row = await sql.query('SELECT desk_id FROM public.desks WHERE desk_id = $1 FOR UPDATE', [desk]);
      return row.rowCount === 1;
    },
    async append(key: string, desk: string, version: number) {
      await sql.query(
        "INSERT INTO public.desk_revisions (request_key, desk_id, version, kind) VALUES ($1, $2, $3, 'review')",
        [key, desk, version]
      );
    }
  };
}
