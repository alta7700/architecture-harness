import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { connectDatabase } from '../apps/api/src/infrastructure/postgres/pool.ts';
import { verifyBaselineSchema } from './check-baseline.ts';

const digest = '13bf8b047ce8d08a0bf0071389b39319f98022b5d6ff47afe51a7454854f28dd';
const mismatch = 'The applied baseline migration differs from this revision.';
const dir = fileURLToPath(new URL('../db/migrations/', import.meta.url));
const historicalSql = await readFile(new URL('../db/001-baseline.sql', import.meta.url));
if (createHash('sha256').update(historicalSql).digest('hex') !== digest) throw Error(mismatch);
const files = await readdir(dir);
if (!files.includes('001-baseline.mjs')) throw Error('Migration 001 is missing.');
const definitions = new Set(files.map((file) => file.replace(/\.[^.]+$/, '')));

const pool = connectDatabase();
const db = await pool.connect();
try {
  // Share the original setup's lock through validation, migration and recording history.
  await db.query('SELECT pg_advisory_lock(17430651)');
  await db.query('SET search_path TO public');
  const {
    rows: [state]
  } = await db.query(`SELECT
    to_regclass('public.library_migrations') IS NOT NULL AS legacy,
    to_regclass('public.library_versions') IS NOT NULL AS managed,
    to_regnamespace('catalog') IS NOT NULL OR to_regnamespace('storage') IS NOT NULL AS initialized`);
  const applied: string[] = state.managed
    ? (await db.query('SELECT name FROM public.library_versions ORDER BY id')).rows.map((row) => row.name)
    : [];
  if (new Set(applied).size !== applied.length || applied.some((name) => !definitions.has(name))) {
    throw Error('Unknown or duplicate library migration history.');
  }
  if (state.legacy) {
    const history = await db.query('SELECT version,digest FROM public.library_migrations');
    if (history.rowCount !== 1 || history.rows[0].version !== 1 || history.rows[0].digest !== digest) {
      throw Error(mismatch);
    }
    if (applied.length === 0) await verifyBaselineSchema(db);
  } else if (state.initialized || applied.length > 0) {
    throw Error('Missing history for initialized library database.');
  }
  await runner({
    dbClient: db,
    dir,
    migrationsTable: 'library_versions',
    direction: 'up',
    checkOrder: true,
    singleTransaction: true,
    schema: 'public'
  });
} finally {
  // Closing this session releases the advisory lock even after an uncertain SQL outcome.
  db.release(true);
  await pool.end();
}
