import type { PoolClient } from 'pg';
import type { StorageUnitOfWork } from '../application/accept-copy.ts';
import { createIntakeRepository } from './postgres-shelf.ts';

export function createPostgresUnitOfWork(pool: { connect(): Promise<PoolClient> }): StorageUnitOfWork {
  return {
    async run(work) {
      const client = await pool.connect();
      let reusable = false;
      let active = false;
      const repository = createIntakeRepository(() => {
        if (!active) throw new Error('Storage repository used outside its Unit of Work');
        return client;
      });
      try {
        await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        active = true;
        let outcome;
        try {
          outcome = await work(repository);
        } catch (error) {
          active = false;
          await client.query('ROLLBACK');
          reusable = true;
          throw error;
        }
        active = false;
        const completion = outcome.accepted ? 'COMMIT' : 'ROLLBACK';
        const response = await client.query(completion);
        if (response.command !== completion) throw new Error('Unexpected transaction completion');
        reusable = true;
        return outcome;
      } finally {
        // A failed COMMIT can mean PostgreSQL committed before the acknowledgement was lost.
        client.release(!reusable);
      }
    }
  };
}
