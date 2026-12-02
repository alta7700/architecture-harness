import type { PoolClient, QueryResult, QueryResultRow } from 'pg';

export interface SqlSession {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

type Completion<T> = { finish: 'commit' | 'rollback'; value: T };

export interface Transactions {
  run<T>(work: (sql: SqlSession) => Promise<Completion<T>>): Promise<T>;
}

export function createTransactions(pool: { connect(): Promise<PoolClient> }): Transactions {
  return {
    async run(work) {
      const connection = await pool.connect();
      let active = false;
      let reusable = false;
      const session: SqlSession = {
        async query(sql, values) {
          if (!active) throw new Error('SQL session used outside its Unit of Work');
          return connection.query(sql, values);
        }
      };
      try {
        await connection.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        active = true;
        let outcome;
        try {
          outcome = await work(session);
        } catch (error) {
          active = false;
          await connection.query('ROLLBACK');
          reusable = true;
          throw error;
        }
        active = false;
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
