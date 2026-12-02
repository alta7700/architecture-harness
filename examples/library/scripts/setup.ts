import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { connectDatabase } from '../apps/api/src/infrastructure/postgres/pool.ts';
import collection from '../db/collection.json' with { type: 'json' };

const sql = await readFile(new URL('../db/001-baseline.sql', import.meta.url), 'utf8');
const digest = createHash('sha256').update(sql).digest('hex');
const pool = connectDatabase();
const connection = await pool.connect();
try {
  await connection.query('BEGIN');
  await connection.query('SELECT pg_advisory_xact_lock(17430651)');
  await connection.query(
    'CREATE TABLE IF NOT EXISTS public.library_migrations (version integer PRIMARY KEY, digest text NOT NULL)'
  );
  const previous = await connection.query('SELECT digest FROM public.library_migrations WHERE version = 1');
  if (previous.rowCount === 0) {
    await connection.query(sql);
    for (const book of collection.books) {
      await connection.query('INSERT INTO catalog.books(book_id, title, author) VALUES ($1, $2, $3)', [
        book.bookId,
        book.title,
        book.author
      ]);
    }
    for (const shelf of collection.shelves) {
      await connection.query('INSERT INTO storage.shelves(shelf_id, name, capacity) VALUES ($1, $2, $3)', [
        shelf.shelfId,
        shelf.name,
        shelf.capacity
      ]);
    }
    await connection.query('INSERT INTO public.library_migrations(version, digest) VALUES (1, $1)', [digest]);
  } else if (previous.rows[0].digest !== digest) {
    throw new Error('The applied baseline migration differs from this revision.');
  }
  await connection.query('COMMIT');
} catch (error) {
  await connection.query('ROLLBACK');
  throw error;
} finally {
  connection.release();
  await pool.end();
}
