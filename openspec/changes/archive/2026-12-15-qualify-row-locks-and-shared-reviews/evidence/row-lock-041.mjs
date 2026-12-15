import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const checker = resolve(process.argv[2] ?? process.env.HARNESS_CHECKER ?? '');
const tools = join(checker, 'node_modules', 'architecture-harness-greenfield-tools');
const { Client } = createRequire(join(tools, 'package.json'))('pg');
const { verifyObservedPrivileges } = await import(pathToFileURL(join(tools, 'transaction-fixtures.mjs')));
const { sqlEffects } = await import(pathToFileURL(join(tools, 'sql-effects.mjs')));
const runner = JSON.parse(readFileSync(join(checker, 'runner.json'), 'utf8'));
const packageVersion = JSON.parse(readFileSync(join(tools, 'package.json'), 'utf8')).version;
assert.equal(packageVersion, '0.4.1');
assert.equal(runner.producer.revision, '46c8d4c5b84fcb36f5f8fd1711251dc34bc74ebc');
assert.equal(runner.toolPackageSha256, 'a6a8d0cd6267e09a2100b66c0e04274aa219eaa5adf6782eec265bb77ffb1d71');

const plain = 'SELECT id FROM public.desks WHERE id = $1';
const lock = plain + ' FOR UPDATE';
const update = 'UPDATE public.flags SET active = false WHERE id = $1';
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
const password = randomBytes(24).toString('hex');
const docker = (...args) => execFileSync('docker', args, {
  encoding: 'utf8', env: { ...process.env, POSTGRES_PASSWORD: password }
}).trim();
const container = docker('run', '--detach', '--rm', '--publish', '127.0.0.1::5432', '--env', 'POSTGRES_PASSWORD', image);
const clients = [];

try {
  const port = Number(docker('port', container, '5432/tcp').split(':').at(-1));
  assert.ok(port > 0);
  async function connect(role) {
    const client = new Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres', password });
    try {
      await client.connect();
    } catch (error) {
      await client.end().catch(() => {});
      throw error;
    }
    clients.push(client);
    await client.query("SET statement_timeout = '10s'");
    if (role) {
      assert.ok(['probe', 'probe_reader'].includes(role));
      await client.query('SET ROLE ' + role);
      assert.equal((await client.query('SELECT current_user AS role')).rows[0].role, role);
    }
    return client;
  }
  let db;
  for (let retries = 0; !db; retries++) {
    try { db = await connect(); } catch (error) {
      if (retries >= 150) throw error;
      await sleep(120);
    }
  }
  const server = (await db.query('SHOW server_version_num')).rows[0].server_version_num;
  assert.equal(server, '180007');
  await db.query([
    'CREATE ROLE probe', 'CREATE ROLE probe_reader',
    'CREATE TABLE public.desks (id integer PRIMARY KEY, caption text NOT NULL)',
    'CREATE TABLE public.flags (id integer PRIMARY KEY, active boolean NOT NULL)',
    "INSERT INTO public.desks VALUES (1, 'west')", 'INSERT INTO public.flags VALUES (1, true)',
    'GRANT SELECT(id) ON public.desks TO probe, probe_reader', 'GRANT SELECT(id) ON public.flags TO probe'
  ].join(';'));
  const [a, b, reader] = await Promise.all([connect('probe'), connect('probe'), connect('probe_reader')]);

  async function sqlstate(client, sql, args, expected) {
    try { await client.query(sql, args); } catch (e) {
      assert.equal(e.code, expected);
      return e.code;
    }
    throw Error('Expected SQLSTATE ' + expected);
  }
  function grant(object, role = 'probe') { return { role, object, privilege: 'UPDATE' }; }
  const narrow = grant('column:public.desks.id');
  const extra = grant('column:public.desks.caption');
  const wide = grant('table:public.desks');
  const unrelated = grant('column:public.flags.active');
  async function updateAcl() {
    return (await db.query([
      "WITH subjects(role) AS (VALUES ('probe'), ('probe_reader')), rel AS (",
      "SELECT oid, 'public.' || relname AS name FROM pg_class WHERE relnamespace = 'public'::regnamespace",
      "AND relname IN ('flags','desks')) SELECT role, object, 'UPDATE' AS privilege FROM (",
      "SELECT role, 'table:' || name AS object FROM subjects CROSS JOIN rel WHERE has_table_privilege(role, oid, 'UPDATE')",
      "UNION ALL SELECT role, 'column:' || name || '.' || a.attname FROM subjects CROSS JOIN rel",
      "JOIN pg_attribute a ON a.attrelid = rel.oid AND a.attnum > 0 AND NOT a.attisdropped",
      "WHERE has_column_privilege(role, oid, a.attnum, 'UPDATE')) p ORDER BY role, object"
    ].join(' '))).rows;
  }
  assert.deepEqual(await updateAcl(), []);
  assert.deepEqual((await a.query(plain, [1])).rows, [{ id: 1 }]);
  const denied = await sqlstate(a, lock, [1], '42501');
  await db.query('GRANT UPDATE(id) ON public.desks TO probe');
  const measuredAcl = await updateAcl();
  assert.deepEqual(measuredAcl, [narrow]);
  const readerDenied = await sqlstate(reader, lock, [1], '42501');
  await a.query('BEGIN READ ONLY');
  const readOnlyDenied = await sqlstate(a, lock, [1], '25006');
  await a.query('ROLLBACK');

  // Record PostgreSQL result.command/rowCount and transaction/session identity.
  // inCallback describes this function's scope; this is a verifier-level replay.
  async function begin(client) {
    const begin = await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const { pid, xid } = (await client.query('SELECT pg_backend_pid() AS pid, pg_current_xact_id()::text AS xid')).rows[0];
    const events = [{ command: begin.command, inCallback: false, transaction: xid, session: pid }];
    return { client, pid, xid, events };
  }
  async function dispatch(tx, sql) {
    const result = await tx.client.query(sql, [1]);
    const now = (await tx.client.query('SELECT pg_backend_pid() AS pid, pg_current_xact_id()::text AS xid')).rows[0];
    assert.deepEqual(now, { pid: tx.pid, xid: tx.xid });
    tx.events.push({ command: result.command, sql, rowCount: result.rowCount, transaction: now.xid, session: now.pid, inCallback: true });
    return result;
  }
  const observed = [];
  const observedRun = (command, tx) => ({ command, mode: 'success', before: 0, after: 0, trace: { events: tx.events } });
  async function race(first, next, holderClient, waiterClient) {
    const holder = await begin(holderClient), waiter = await begin(waiterClient);
    assert.notEqual(holder.pid, waiter.pid);
    assert.notEqual(holder.xid, waiter.xid);
    assert.deepEqual((await dispatch(holder, lock)).rows, [{ id: 1 }]);
    // This must complete while the holder is still in its transaction.
    const plainDuringLock = (await reader.query(plain, [1])).rows;
    assert.deepEqual(plainDuringLock, [{ id: 1 }]);
    const waiting = dispatch(waiter, lock).then(result => ({ result }), error => ({ error }));
    let waited = false;
    try {
      for (let i = 0; i < 200; i++) {
        const sample = await db.query('SELECT $1::integer = ANY(pg_blocking_pids($2::integer)) AS witnessed', [holder.pid, waiter.pid]);
        if (sample.rows[0].witnessed) { waited = true; break; }
        await sleep(15);
      }
    } finally { await holder.client.query('COMMIT'); }
    const outcome = await waiting;
    if (outcome.error) throw outcome.error;
    assert.deepEqual(outcome.result.rows, [{ id: 1 }]);
    await waiter.client.query('COMMIT');
    assert.equal(waited, true);
    observed.push(observedRun(first, holder), observedRun(next, waiter));
    return { holder: first, waiter: next, blockingPidMatched: waited, returnedRowCounts: [1, outcome.result.rowCount], ordinarySelectDuringLock: plainDuringLock.length };
  }
  const races = [
    await race('Desks.inspect', 'Desks.review', a, b),
    await race('Desks.review', 'Desks.inspect', b, a)
  ];
  const finalDesk = (await db.query('SELECT id, caption FROM public.desks')).rows;
  assert.deepEqual(finalDesk, [{ id: 1, caption: 'west' }]);

  const lockModel = await sqlEffects(lock);
  assert.deepEqual(lockModel, { effects: [], reads: ['public.desks'], gaps: [] });
  const schema = { catalog: { sequences: [], columns: (await db.query(
    "SELECT table_schema || '.' || table_name AS relation, column_name AS name FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position"
  )).rows } };
  async function verify(runs, privileges, production) {
    const recipes = Object.fromEntries(runs.map(r => [r.command, {}]));
    try {
      await verifyObservedPrivileges({
        probes: { commands: recipes }, inventory: { commands: Object.keys(recipes).map(id => {
          const [owner, operation] = id.split('.');
          return { owner, operation };
        }) }, ownership: { sites: production.map(sql => ({ sql })) }, schema, observed: runs,
        expectedPrivileges: privileges, baseCommands: recipes
      });
    } catch (e) {
      assert.match(e.message, /^New probe privilege lacks an observed command, conflict or observer: /);
      return e.message;
    }
    return 'accepted';
  }
  const baseline = await verify(observed, measuredAcl, [lock]);
  assert.match(baseline, /probe\|column:public.desks.id\|UPDATE$/);
  const ordinaryTx = await begin(a);
  await dispatch(ordinaryTx, plain);
  await a.query('COMMIT');
  const ordinary = await verify([observedRun('Desks.list', ordinaryTx)], [narrow], [plain]);
  assert.equal(ordinary, baseline);

  await db.query('GRANT UPDATE(caption) ON public.desks TO probe');
  const withExtra = await updateAcl();
  assert.deepEqual(withExtra, [extra, narrow]);
  const extraVerdict = await verify(observed, withExtra, [lock]);
  assert.ok(extraVerdict.includes('probe|column:public.desks.caption|UPDATE'));
  await db.query('REVOKE UPDATE(caption) ON public.desks FROM probe');
  await db.query('GRANT UPDATE ON public.desks TO probe');
  assert.deepEqual(await updateAcl(), [extra, narrow, wide]);
  const tableVerdict = await verify(observed, await updateAcl(), [lock]);
  assert.ok(tableVerdict.includes('probe|table:public.desks|UPDATE'));
  await db.query('REVOKE UPDATE ON public.desks FROM probe');
  await db.query('GRANT UPDATE(active) ON public.flags TO probe');
  const dmlTx = await begin(a);
  assert.equal((await dispatch(dmlTx, update)).rowCount, 1);
  assert.equal((await db.query('SELECT active FROM public.flags')).rows[0].active, true);
  await a.query('COMMIT');
  assert.equal((await db.query('SELECT active FROM public.flags')).rows[0].active, false);
  assert.ok((await updateAcl()).some(p => p.object === unrelated.object));
  const dmlVerdict = await verify([observedRun('Flags.deactivate', dmlTx)], [unrelated], [update]);
  assert.equal(dmlVerdict, 'accepted');
  const unrelatedVerdict = await verify(observed, [unrelated], [lock]);
  assert.ok(unrelatedVerdict.includes('probe|column:public.flags.active|UPDATE'));

  console.log(JSON.stringify({
    harness: packageVersion, producer: runner.producer.revision, kit: '6886218ff9b5ea18548f14c6c2cd6aba2aeb678e',
    postgresVersionNumber: server, isolation: 'READ COMMITTED', ordinarySelectWithSelectOnly: true,
    lockWithSelectOnlySqlstate: denied, effectiveUpdateAfterNarrowGrant: measuredAcl,
    readerLockSqlstate: readerDenied, readOnlyTransactionLockSqlstate: readOnlyDenied,
    lockingRead: lockModel, races, deskAfterBothRaces: finalDesk, publishedVerifier: {
      narrowLock: baseline, ordinarySelect: ordinary, additionalColumn: extraVerdict,
      tableGrant: tableVerdict, unrelatedColumnWithoutItsWrite: unrelatedVerdict, actualDml: dmlVerdict
    }
  }, null, 2));
} finally {
  await Promise.allSettled(clients.map(client => client.end()));
  docker('stop', '--time', '1', container);
}
