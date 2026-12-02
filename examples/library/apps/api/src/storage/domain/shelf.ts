/** State relevant to placing one physical copy. The title may already have other copies here. */
export interface ShelfSpace {
  shelfId: string;
  capacity: number;
  occupied: number;
}

export interface Placement {
  bookId: string;
  shelfId: string;
}

export function placeCopy(shelf: ShelfSpace, bookId: string) {
  if (shelf.occupied >= shelf.capacity) return { accepted: false, code: 'SHELF_FULL' } as const;
  return { accepted: true, placement: { bookId, shelfId: shelf.shelfId } } as const;
}
