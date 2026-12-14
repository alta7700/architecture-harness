import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { inspectionRepository, reviewRepository } from './repository.ts';

export function bindInspection(session: SqlSession) {
  const repository = inspectionRepository(session);
  return {
    ...repository,
    async lock(desk: string) {
      return await repository.lock(desk);
    },
    async append(key: string, desk: string, version: number) {
      await repository.append(key, desk, version);
    }
  };
}

export function bindReview(session: SqlSession) {
  const repository = reviewRepository(session);
  return {
    ...repository,
    async lock(desk: string) {
      return await repository.lock(desk);
    },
    async append(key: string, desk: string, version: number) {
      await repository.append(key, desk, version);
    }
  };
}

interface DeskPorts extends ReturnType<typeof bindInspection> {
  authorize(operator: string): Promise<boolean>;
}
export type DeskResult = { status: string; key?: string };
interface DeskUnitOfWork {
  run(work: (scope: DeskPorts) => Promise<DeskResult>): Promise<DeskResult>;
}

export function createRegistry(uow: DeskUnitOfWork) {
  async function record(key: string, desk: string, version: number): Promise<DeskResult> {
    try {
      return await uow.run(async (scope) => {
        if (!(await scope.lock(desk))) return { status: 'UNKNOWN_DESK' };
        if (!(await scope.authorize('sam'))) return { status: 'DENIED' };
        if (await scope.recorded(key)) return { status: 'RECORDED', key };
        if ((await scope.latest(desk)) !== version) return { status: 'STALE' };
        await scope.append(key, desk, version + 1);
        return { status: 'RECORDED', key };
      });
    } catch {
      return { status: 'UNKNOWN' };
    }
  }
  return { inspect: record, review: record };
}
