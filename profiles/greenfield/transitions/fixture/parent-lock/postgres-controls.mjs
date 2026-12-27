import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const postgres = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';

// Exercise the database observers themselves. Real public-command scheduling
// and join are qualified separately against the consumer project.
export async function qualifyParentPostgres(checker) {
  const tool = join(checker, 'node_modules/architecture-harness-greenfield-tools/parent-lock-run.mjs');
  const { captureParentLock, replayParentLock } = await import(pathToFileURL(tool));
  const secret = randomBytes(24).toString('hex');
  function docker(args, input) {
    const run = spawnSync('docker', args, {
      input,
      encoding: 'utf8',
      timeout: 45000,
      env: { ...process.env, POSTGRES_PASSWORD: secret }
    });
    if (run.error || run.status !== 0) throw Error('PostgreSQL control command failed');
    return run.stdout.trim();
  }
  const db = docker(['run', '--rm', '--detach', '--env', 'POSTGRES_PASSWORD', '--network=none', postgres]);
  try {
    const sql = (text, role = 'postgres') =>
      docker(
        ['exec', '-i', db, 'psql', '-XAtqw', '-v', 'ON_ERROR_STOP=1', '-U', role, '-d', 'postgres'],
        text
      );
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      try {
        ready =
          docker(['exec', db, 'cat', '/proc/1/comm']) === 'postgres' &&
          sql('SHOW server_version_num') === '180007';
      } catch {}
      if (!ready) await sleep(200);
    }
    assert.ok(ready, 'Start PostgreSQL 18.7');
    sql(
      [
        'CREATE ROLE probe',
        'CREATE ROLE probe_reader LOGIN',
        'ALTER ROLE probe_reader SET default_transaction_read_only TO on',
        'CREATE TABLE public.desks (id text PRIMARY KEY, weight numeric NOT NULL)',
        'GRANT SELECT(id), UPDATE(id) ON public.desks TO probe',
        'GRANT SELECT(id,weight) ON public.desks TO probe_reader'
      ].join(';')
    );
    const plan = {
      table: 'public.desks',
      keyColumn: 'id',
      parameterIndex: 0,
      value: 'west',
      sql: 'SELECT id FROM public.desks WHERE id = $1 FOR UPDATE',
      site: 'fixture/desk.ts:1',
      columns: [
        { name: 'id', type: 'text' },
        { name: 'weight', type: 'numeric' }
      ],
      first: 'a',
      second: 'b',
      orders: { AB: { state: {} }, BA: { state: {} } }
    };
    const inputs = {
      plan,
      command: { owner: 'Desks', operation: 'weigh' },
      recipe: { shared: { branches: [{ id: 'a' }, { id: 'b' }], empty: {} } },
      proofContext: { schema: 'neutral-catalog', base: 'base', head: 'head' },
      sql,
      reset: () =>
        sql(
          "TRUNCATE public.desks; INSERT INTO public.desks VALUES ('west', 12.00000000000000000001), ('east', 12.00000000000000000001)"
        ),
      observer: (q) => sql(q, 'probe_reader'),
      read: () => ({}),
      run: () => null
    };
    async function replay(overrides = {}) {
      const job = { ...inputs, ...overrides };
      const evidence = captureParentLock(job);
      const issues = await replayParentLock({ ...job, evidence });
      return { evidence, ...issues };
    }

    const initial = await replay();
    assert.deepEqual(initial.evidence.acl.facts, {
      initial: { role: 'probe', code: '00000' },
      withheld: { role: 'probe', code: '42501' },
      restored: { role: 'probe', code: '00000' }
    });
    const first = initial.evidence.trials[0].parent;
    assert.equal(first.before.facts.count, 1);
    assert.equal(first.before.facts.role, 'probe_reader');
    assert.equal(first.before.facts.readOnly, 'on');
    assert.equal(first.before.facts.rowDigest, first.after.facts.rowDigest);
    assert.deepEqual(initial.blocking, []);

    const modified = await replay({
      run: () => sql("UPDATE public.desks SET weight=12.00000000000000000002 WHERE id='west'")
    });
    assert.ok(modified.blocking.some((m) => m.includes('row was changed')));
    const deleted = await replay({ run: () => sql("DELETE FROM public.desks WHERE id='west'") });
    assert.ok(deleted.blocking.some((m) => m.includes('row was removed')));
    const wrongRow = await replay({
      observer: (q) =>
        sql(q.replace("EXECUTE parent_snapshot(E'west')", "EXECUTE parent_snapshot(E'east')"), 'probe_reader')
    });
    assert.ok(wrongRow.gaps.some((m) => m.includes('row identity')));
    const unavailable = await replay({
      observer: () => {
        throw Error('Observer unavailable');
      }
    });
    assert.ok(unavailable.gaps.some((m) => m.includes('read-only parent observation')));

    sql('REVOKE SELECT(weight) ON public.desks FROM probe_reader');
    const noColumn = await replay();
    assert.equal(noColumn.evidence.trials[0].parent.before.facts, null);
    assert.ok(noColumn.gaps.some((m) => m.includes('read-only parent observation')));
    sql('GRANT SELECT(weight) ON public.desks TO probe_reader');
    for (const grant of ['UPDATE(weight)', 'UPDATE']) {
      sql('GRANT ' + grant + ' ON public.desks TO probe');
      const redundant = await replay();
      assert.equal(redundant.evidence.acl.facts.withheld.code, '00000');
      assert.ok(redundant.gaps.some((m) => m.includes('necessity control')));
      sql('REVOKE ' + grant + ' ON public.desks FROM probe');
    }
    sql('REVOKE UPDATE(id) ON public.desks FROM probe');
    const missing = await replay();
    assert.equal(missing.evidence.acl.facts.initial.code, '42501');
    assert.ok(missing.gaps.some((m) => m.includes('necessity control')));
    assert.equal(sql("SELECT has_column_privilege('probe','public.desks','id','UPDATE')"), 'f');
    return [
      'changed high-precision value',
      'removed parent',
      'wrong key',
      'unavailable observer',
      'missing reader column',
      'redundant column grant',
      'table-wide grant',
      'absent initial grant'
    ];
  } finally {
    docker(['stop', '--time', '1', db]);
  }
}
