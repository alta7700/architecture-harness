import type { PoolClient, QueryResult, QueryResultRow } from 'pg';

export interface SqlSession {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

export function scopeSql(sql: SqlSession) {
  let active = true;
  const session: SqlSession = {
    async query(statement, values) {
      if (!active) throw new Error('SQL session used outside its Unit of Work');
      return sql.query(statement, values);
    }
  };
  return {
    session,
    revoke() {
      active = false;
    }
  };
}

type Completion<T> = { finish: 'commit' | 'rollback'; value: T };

export interface Transactions {
  run<T>(work: (sql: SqlSession) => Promise<Completion<T>>): Promise<T>;
}

export function createTransactions(pool: { connect(): Promise<PoolClient> }): Transactions {
  return {
    async run(work) {
      const connection = await pool.connect();
      const scope = scopeSql(connection);
      let reusable = false;
      try {
        await connection.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        let outcome: Awaited<ReturnType<typeof work>>;
        try {
          outcome = await work(scope.session);
        } catch (error) {
          scope.revoke();
          await connection.query('ROLLBACK');
          reusable = true;
          throw error;
        }
        scope.revoke();
        const statement = outcome.finish === 'commit' ? 'COMMIT' : 'ROLLBACK';
        const response = await connection.query(statement);
        if (response.command !== statement) throw new Error('Unexpected transaction completion');
        reusable = true;
        return outcome.value;
      } finally {
        // A commit acknowledgement can be lost after the server committed.
        connection.release(!reusable);
      }
    }
  };
}
