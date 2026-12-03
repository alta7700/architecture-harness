export interface BookDescription {
  bookId: string;
  title: string;
  author: string;
}
export interface CatalogOperations {
  containsBook(bookId: string): Promise<boolean>;
  listBooks(): Promise<BookDescription[]>;
}
