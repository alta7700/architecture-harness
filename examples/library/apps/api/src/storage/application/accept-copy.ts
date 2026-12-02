import { placeCopy } from '../domain/shelf.ts';
import type { Placement, ShelfSpace } from '../domain/shelf.ts';

export interface StoredCopy extends Placement {
  copyId: string;
}

export interface IntakeRepository {
  lockShelf(shelfId: string): Promise<ShelfSpace | undefined>;
  addCopy(placement: Placement): Promise<StoredCopy>;
}

export interface StorageUnitOfWork {
  run<T extends { accepted: boolean }>(work: (repository: IntakeRepository) => Promise<T>): Promise<T>;
}

export type Intake =
  | { accepted: true; copy: StoredCopy }
  | { accepted: false; code: 'BOOK_UNKNOWN' | 'SHELF_UNKNOWN' | 'SHELF_FULL' };

export function createAcceptCopy(containsBook: (bookId: string) => Promise<boolean>, uow: StorageUnitOfWork) {
  return async function acceptCopy(bookId: string, shelfId: string): Promise<Intake> {
    if (!(await containsBook(bookId))) return { accepted: false, code: 'BOOK_UNKNOWN' };
    return uow.run<Intake>(async (repository) => {
      const shelf = await repository.lockShelf(shelfId);
      if (!shelf) return { accepted: false, code: 'SHELF_UNKNOWN' };
      const decision = placeCopy(shelf, bookId);
      if (!decision.accepted) return decision;
      const copy = await repository.addCopy(decision.placement);
      return { accepted: true, copy };
    });
  };
}
