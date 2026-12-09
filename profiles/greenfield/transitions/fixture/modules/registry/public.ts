import type { SqlSession } from '../../infrastructure/postgres/transactions.ts';
import { registrationRepository } from './repository.ts';

export function bindRegistration(session: SqlSession) {
  const repository = registrationRepository(session);
  return {
    isOpen: repository.isOpen,
    exists: repository.exists,
    async register(id: string) {
      await repository.save(id);
    }
  };
}

interface EnrollmentScope {
  isOpen(): Promise<boolean>;
  exists(id: string): Promise<boolean>;
  register(id: string): Promise<void>;
  issue(id: string): Promise<void>;
}
export type EnrollmentResult = { status: 'confirmed' | 'closed' | 'unknown' };
export interface EnrollmentUnitOfWork {
  run(work: (scope: EnrollmentScope) => Promise<EnrollmentResult>): Promise<EnrollmentResult>;
}
export function createRegistry(uow: EnrollmentUnitOfWork) {
  return {
    async enroll(id: string): Promise<EnrollmentResult> {
      try {
        return await uow.run(async (scope) => {
          const open = await scope.isOpen();
          if (await scope.exists(id)) return { status: 'confirmed' };
          if (!open || id.length === 0) return { status: 'closed' };
          await scope.register(id);
          await scope.issue(id);
          return { status: 'confirmed' };
        });
      } catch {
        return { status: 'unknown' };
      }
    }
  };
}
