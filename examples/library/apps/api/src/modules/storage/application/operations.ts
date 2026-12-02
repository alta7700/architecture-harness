import type { Intake } from './accept-copy.ts';
import type { ReadShelf, ShelfSummary } from './read-shelf.ts';

export interface StorageOperations {
  acceptCopy(bookId: string, shelfId: string): Promise<Intake>;
  readShelf: ReadShelf;
  listShelves(): Promise<ShelfSummary[]>;
}
