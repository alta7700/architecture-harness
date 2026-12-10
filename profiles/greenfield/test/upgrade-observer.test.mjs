import assert from 'node:assert/strict';
import test from 'node:test';
import { observerScope } from '../toolchain/observer-scope.mjs';
import { sqlEffects } from '../toolchain/sql-effects.mjs';

const schema = {
  relations: ['public.shelves', 'public.items'].map((name) => ({ name, relkind: 'r' })),
  columns: [
    ['public.shelves', 'label', 'text'],
    ['public.shelves', 'flag', 'boolean'],
    ['public.items', 'units', 'integer'],
    ['public.items', 'enabled', 'boolean'],
    ['public.items', 'code', 'text'],
    ['public.items', 'opaque', 'app.private_type'],
  ].map(([relation, name, type]) => ({ relation, name, type })),
};
const count = 'SELECT count(*) FROM public.shelves';
const queries = [
  [
    "SELECT CASE WHEN count(*) FILTER (WHERE flag)=0 THEN 0 WHEN count(*) FILTER (WHERE flag)=1 AND bool_or(label='east' AND flag) THEN 1 ELSE 2 END FROM public.shelves",
    ['public.shelves'],
  ],
  [
    "WITH totals AS (SELECT (SELECT count(*) FROM public.shelves) AS n, (SELECT count(*) FROM public.items) AS m) SELECT CASE WHEN n=0 AND m=0 THEN 0 WHEN n=2 AND m=3 AND EXISTS (SELECT FROM public.items WHERE units=8 AND code='p') THEN 1 ELSE 2 END FROM totals",
    ['public.items', 'public.shelves'],
  ],
  [
    "SELECT CASE WHEN count(*)=0 THEN 0 WHEN count(*)=1 AND bool_and(enabled AND code ~ '^[a-z]+$' AND units=2) THEN 1 ELSE 2 END FROM public.items",
    ['public.items'],
  ],
];
test('immutable observer queries resolve qualified tables and typed expressions independently of write analysis', async () => {
  for (const [sql, reads] of queries) {
    const scope = await observerScope(sql, schema);
    assert.deepEqual(scope.gaps, []);
    assert.deepEqual(scope.reads, reads);
    assert.ok(!Object.values(scope.columns).flat().includes('opaque'));
    assert.ok((await sqlEffects(sql)).gaps.length);
  }
  assert.deepEqual((await observerScope(count, schema)).reads, ['public.shelves']);
  assert.deepEqual(
    (await observerScope('SELECT count(*) FROM public.items WHERE units > 0', schema)).gaps,
    [],
  );
});

test('observer scope is incomplete for unresolved types, names, effects and unsupported clauses', async () => {
  for (const sql of [
    'SELECT bool_or(units) FROM public.items',
    'WITH q AS (SELECT bool_or(flag) AS f FROM public.shelves) SELECT count(*) FROM public.items',
    'SELECT bool_and(opaque=opaque) FROM public.items',
    'SELECT bool_and(unknown) FROM public.items',
    'SELECT custom.bool_or(enabled) FROM public.items',
    'SELECT max(units) FROM public.items',
    'SELECT count(*)::"pg_catalog.int4" FROM public.items',
    'SELECT "pg_catalog.bool_or"(enabled) FROM public.items',
    'SELECT bool_and(enabled) FROM public.items FOR UPDATE',
    'SELECT count(*) FROM missing',
    'SELECT count(*) INTO TEMP sample FROM public.shelves',
    count + ';' + count,
    'WITH q AS (DELETE FROM public.items RETURNING units) SELECT units FROM q',
    'WITH RECURSIVE q AS (' + count + ') SELECT count(*) FROM q',
    'WITH q AS (SELECT 1 AS n), z AS (WITH q AS (SELECT 2 AS n) SELECT n FROM q) SELECT n FROM z',
    'WITH q AS (SELECT n FROM later), later AS (SELECT 1 AS n) SELECT n FROM q',
    'SELECT count(*) FROM public.shelves UNION SELECT count(*) FROM public.items',
  ])
    assert.ok((await observerScope(sql, schema)).gaps.length, sql);
});

test('row counts reuse a column already needed by another observer', async () => {
  const { readerGrants } = await import('../toolchain/observer-scope.mjs');
  const sql = [
    'WITH n AS (SELECT count(*) AS n FROM public.items) SELECT n FROM n',
    'SELECT bool_or(enabled) FROM public.items',
  ];
  const selections = await Promise.all(
    sql.map(async (query) => ({ selection: await observerScope(query, schema), historical: false })),
  );
  assert.deepEqual(readerGrants(selections, schema), [
    'GRANT USAGE ON SCHEMA "public" TO probe_reader',
    'GRANT SELECT ("enabled") ON "public"."items" TO probe_reader',
  ]);
  assert.deepEqual(
    (await observerScope('SELECT count(*)::pg_catalog.int4 FROM public.items', schema)).gaps,
    [],
  );
});
