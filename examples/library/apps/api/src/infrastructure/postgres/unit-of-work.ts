import { scopeSql, type SqlSession, type Transactions } from './transactions.ts';

export function createUnitOfWork<Repository, Outcome>(
  transactions: Transactions,
  createRepository: (sql: SqlSession) => Repository,
  decideCompletion: (outcome: Outcome) => 'commit' | 'rollback'
) {
  return {
    run<Result extends Outcome>(work: (repository: Repository) => Promise<Result>): Promise<Result> {
      return transactions.run(async (sql) => {
        const scope = scopeSql(sql);
        let value: Result;
        try {
          value = await work(createRepository(scope.session));
        } finally {
          scope.revoke();
        }
        return { finish: decideCompletion(value), value };
      });
    }
  };
}
