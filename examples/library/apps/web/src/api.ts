import createClient from 'openapi-fetch';
import type { operations, paths } from './api.generated';

export const client = createClient<paths>({ baseUrl: window.location.origin, cache: 'no-store' });
export type Shelf = operations['readShelf']['responses'][200]['content']['application/json'];
export type Copy = Shelf['copies'][number];
export type Book = operations['listBooks']['responses'][200]['content']['application/json'][number];
export type ShelfSummary = operations['listShelves']['responses'][200]['content']['application/json'][number];
export interface Directories {
  books: Book[];
  shelves: ShelfSummary[];
}
