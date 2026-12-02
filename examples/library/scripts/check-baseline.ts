import type { PoolClient } from 'pg';

// The legacy setup has no schema snapshot. Verify the shape that the existing API relies on before adoption.
export async function verifyBaselineSchema(db: PoolClient) {
  const shape = await db.query<{ field: string }>(`
    SELECT concat(table_schema, '.', table_name, '.', column_name, ' ', data_type,
                  CASE WHEN identity_generation IS NOT NULL THEN ' ' || identity_generation ELSE '' END,
                  CASE WHEN is_nullable = 'YES' THEN ' nullable' ELSE '' END) AS field
    FROM information_schema.columns
    WHERE table_schema IN ('catalog','storage') OR (table_schema='public' AND table_name='library_migrations')`);
  const expected = [
    'catalog.books.author text',
    'catalog.books.book_id text',
    'catalog.books.title text',
    'public.library_migrations.version integer',
    'public.library_migrations.digest text',
    'storage.copies.id integer ALWAYS',
    'storage.copies.book_id text',
    'storage.copies.shelf_id text',
    'storage.shelves.capacity integer',
    'storage.shelves.name text',
    'storage.shelves.shelf_id text'
  ];
  const fields = shape.rows.map((row) => row.field);
  if (!expected.every((field) => fields.includes(field)) || fields.length !== expected.length) {
    throw Error('Incompatible version 1 library columns.');
  }
  // Legacy setup owns these three ordinary tables. Extra write controls can change a valid
  // second intake into an error even when every expected column and foreign key exists.
  const layout = await db.query(`SELECT c.oid::regclass AS owner FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('catalog','storage')
      AND c.relkind IN ('r','p','v','m','f')
      AND (c.oid NOT IN ('catalog.books'::regclass,'storage.copies'::regclass,'storage.shelves'::regclass)
        OR c.relkind <> 'r' OR c.relrowsecurity OR c.relispartition
        OR EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
        OR EXISTS (SELECT 1 FROM pg_rewrite r WHERE r.ev_class=c.oid)
        OR EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid AND i.indisunique AND NOT i.indisprimary))`);
  if (layout.rowCount) throw Error('Incompatible version 1 table or write constraint.');
  const constraints = await db.query<{ definition: string }>(`
    SELECT conrelid::regclass || ' ' || pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE conrelid IN ('catalog.books'::regclass,'storage.copies'::regclass,
      'storage.shelves'::regclass,'public.library_migrations'::regclass)
      AND contype <> 'n'`);
  const definitions = constraints.rows.map((row) => row.definition);
  const requiredConstraints = [
    'library_migrations PRIMARY KEY (version)',
    'catalog.books PRIMARY KEY (book_id)',
    'storage.shelves PRIMARY KEY (shelf_id)',
    'storage.shelves CHECK ((capacity > 0))',
    'storage.copies PRIMARY KEY (id)',
    'storage.copies FOREIGN KEY (book_id) REFERENCES catalog.books(book_id)',
    'storage.copies FOREIGN KEY (shelf_id) REFERENCES storage.shelves(shelf_id)'
  ];
  for (const required of requiredConstraints) {
    if (!definitions.includes(required)) throw Error('Missing version 1 constraint: ' + required);
  }
  if (definitions.length !== requiredConstraints.length) throw Error('Unexpected version 1 constraint.');
  const index =
    await db.query(`SELECT 1 FROM pg_index WHERE indexrelid = to_regclass('storage.copies_on_shelf')
    AND indrelid = 'storage.copies'::regclass AND indisvalid AND indpred IS NULL
    AND indnatts = 2 AND pg_get_indexdef(indexrelid,1,true) = 'shelf_id'
    AND pg_get_indexdef(indexrelid,2,true) = 'id'`);
  if (!index.rowCount) throw Error('Missing version 1 shelf index.');
}
