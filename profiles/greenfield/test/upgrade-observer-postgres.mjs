import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { freshDatabase } from '../upgrade/schema.mjs';
import { readSchema } from '../toolchain/postgres-schema.mjs';
import { analyzeSelect, observerScope, readerGrants } from '../toolchain/observer-scope.mjs';

// Each query returns 0 (absent), 1 (correct state) or 2 (unexpected state).
// The domain operation refuses extra units before modifying the two tables.
const queries = [
  "SELECT CASE WHEN count(*) FILTER (WHERE ready)=0 THEN 0 WHEN count(*) FILTER (WHERE ready)=1 AND bool_or(label='east' AND ready) THEN 1 ELSE 2 END FROM public.bays",
  "WITH totals AS (SELECT (SELECT count(*) FROM public.bays) AS n,(SELECT count(*) FROM public.items) AS m) SELECT CASE WHEN n=0 AND m=0 THEN 0 WHEN n=1 AND m=1 AND EXISTS(SELECT FROM public.items WHERE code='p' AND units=2) THEN 1 ELSE 2 END FROM totals",
  "SELECT CASE WHEN count(*)=0 THEN 0 WHEN count(*)=1 AND bool_and(available AND code ~ '^[a-z]+$' AND units=2) THEN 1 ELSE 2 END FROM public.items",
];
await freshDatabase(process.env.HARNESS_POSTGRES_URL, async (db) => {
  const sql = (query) =>
    execFileSync('psql', ['-XAtqw', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', query], {
      encoding: 'utf8',
    }).trim();
  const role = 'observer_' + new URL(db).pathname.split('_')[2];
  try {
    sql('CREATE ROLE ' + role);
    sql(
      'CREATE TABLE public.bays(label text,ready boolean,internal text); CREATE TABLE public.items(code text,units integer,available boolean,internal text)',
    );
    const schema = readSchema(sql).catalog;
    const selections = [];
    for (const query of queries) {
      const selection = await observerScope(query, schema);
      assert.deepEqual(selection.gaps, []);
      selections.push({ selection, historical: false });
    }
    for (const grant of readerGrants(selections, schema))
      sql(grant.replace(/ TO probe_reader$/, ' TO ' + role));
    for (const query of [
      'SELECT count(*) FROM public.items WHERE available IS NULL',
      'SELECT count(*) FROM public.items JOIN public.bays ON available=ready',
    ])
      assert.deepEqual((await observerScope(query, schema, (q) => analyzeSelect(sql, q))).gaps, []);
    const check = (state) => {
      for (const query of queries)
        assert.equal(
          sql(
            'BEGIN READ ONLY; SET LOCAL ROLE ' +
              role +
              '; SET LOCAL search_path=pg_catalog; ' +
              query +
              '; ROLLBACK',
          ),
          String(state),
        );
    };
    assert.equal(sql("SELECT has_column_privilege('" + role + "','public.items','internal','SELECT')"), 'f');
    function receive(units, completion) {
      if (units > 2) return 'refused';
      sql(
        "BEGIN; INSERT INTO public.bays VALUES ('east',true); INSERT INTO public.items VALUES ('p'," +
          units +
          ',true); ' +
          completion,
      );
      return completion;
    }
    check(0);
    assert.equal(receive(3, 'COMMIT'), 'refused');
    check(0);
    receive(2, 'ROLLBACK');
    check(0);
    receive(2, 'COMMIT');
    check(1);
    console.log('Three restricted observers independently confirmed refusal, rollback and commit.');
  } finally {
    sql('DROP OWNED BY ' + role + '; DROP ROLE ' + role);
  }
});
