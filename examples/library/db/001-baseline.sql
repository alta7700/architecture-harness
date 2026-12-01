CREATE SCHEMA catalog;
CREATE TABLE catalog.books (
  book_id text PRIMARY KEY,
  title text NOT NULL,
  author text NOT NULL
);
CREATE SCHEMA storage;
CREATE TABLE storage.shelves (
  shelf_id text PRIMARY KEY,
  name text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0)
);
CREATE TABLE storage.copies (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  book_id text NOT NULL REFERENCES catalog.books(book_id),
  shelf_id text NOT NULL REFERENCES storage.shelves(shelf_id)
);
CREATE INDEX copies_on_shelf ON storage.copies (shelf_id, id);
