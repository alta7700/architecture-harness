import { placeCopy, type ShelfSpace } from '../domain/shelf.ts';

interface LockedCopy {
  bookId: string;
  shelfId: string;
}

export interface MoveRepository {
  lockCopy(copyId: string): Promise<LockedCopy | undefined>;
  lockShelves(source: string, destination: string): Promise<ShelfSpace | undefined>;
  movePlacement(copyId: string, destination: string): Promise<void>;
}

export interface MoveUnitOfWork {
  run<T extends { accepted: boolean }>(work: (repository: MoveRepository) => Promise<T>): Promise<T>;
}

export type MoveResult =
  | { accepted: true; copy: { copyId: string; shelfId: string } }
  | {
      accepted: false;
      code: 'INVALID_REQUEST' | 'COPY_UNKNOWN' | 'COPY_MOVED' | 'SHELF_UNKNOWN' | 'SHELF_FULL';
    };

export function createMoveCopy(uow: MoveUnitOfWork) {
  return async function moveCopy(copyId: string, source: string, destination: string): Promise<MoveResult> {
    if (source === destination) return { accepted: false, code: 'INVALID_REQUEST' };
    return uow.run<MoveResult>(async (repository) => {
      const current = await repository.lockCopy(copyId);
      if (!current) return { accepted: false, code: 'COPY_UNKNOWN' };
      if (current.shelfId !== source) return { accepted: false, code: 'COPY_MOVED' };
      const target = await repository.lockShelves(source, destination);
      if (!target) return { accepted: false, code: 'SHELF_UNKNOWN' };
      const decision = placeCopy(target, current.bookId);
      if (!decision.accepted) return decision;
      await repository.movePlacement(copyId, decision.placement.shelfId);
      return { accepted: true, copy: { copyId, shelfId: destination } };
    });
  };
}
