import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export async function up(pgm) {
  const { rows } = await pgm.db.query("SELECT to_regclass('public.library_migrations') AS legacy");
  if (rows[0].legacy) return; // The entry point verified the populated version 1 database under lock.

  const sql = await readFile(new URL('../001-baseline.sql', import.meta.url), 'utf8');
  const collection = JSON.parse(await readFile(new URL('../collection.json', import.meta.url), 'utf8'));
  await pgm.db.query(sql);
  for (const book of collection.books) {
    await pgm.db.query('INSERT INTO catalog.books(book_id,title,author) VALUES ($1,$2,$3)', [
      book.bookId,
      book.title,
      book.author
    ]);
  }
  for (const shelf of collection.shelves) {
    await pgm.db.query('INSERT INTO storage.shelves(shelf_id,name,capacity) VALUES ($1,$2,$3)', [
      shelf.shelfId,
      shelf.name,
      shelf.capacity
    ]);
  }
  await pgm.db.query(
    'CREATE TABLE public.library_migrations (version integer PRIMARY KEY, digest text NOT NULL)'
  );
  await pgm.db.query('INSERT INTO public.library_migrations VALUES (1,$1)', [
    createHash('sha256').update(sql).digest('hex')
  ]);
}
