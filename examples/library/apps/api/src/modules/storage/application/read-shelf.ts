export interface ShelfSummary {
  shelfId: string;
  name: string;
  capacity: number;
}

export interface ShelfContents extends ShelfSummary {
  copies: { copyId: string; bookId: string }[];
}

export type ReadShelf = (shelfId: string) => Promise<ShelfContents | undefined>;
