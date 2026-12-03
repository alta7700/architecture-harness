import type { MoveResult } from './move-copy.ts';
import type { Intake } from './accept-copy.ts';
import type { ReadShelf, ShelfSummary } from './read-shelf.ts';

export interface StorageOperations {
  acceptCopy(bookId: string, shelfId: string): Promise<Intake>;
  moveCopy(copyId: string, expectedSourceShelfId: string, destinationShelfId: string): Promise<MoveResult>;
  readShelf: ReadShelf;
  listShelves(): Promise<ShelfSummary[]>;
}
