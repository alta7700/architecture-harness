export interface ShelfContents {
  shelfId: string;
  name: string;
  capacity: number;
  copies: { copyId: string; bookId: string }[];
}

export type ReadShelf = (shelfId: string) => Promise<ShelfContents | undefined>;
