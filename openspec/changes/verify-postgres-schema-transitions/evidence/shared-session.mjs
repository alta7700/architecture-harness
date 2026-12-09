import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const kit = resolve(process.env.KIT_ROOT);
const version = '8b2ca4977248c678f86e39fa0ea3fda110b203e0';
const source = 'examples/library/apps/api/src/infrastructure/postgres/';
const { Pool } = createRequire(join(kit, 'examples/library/package.json'))('pg');
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
const scratch = mkdtempSync(join(tmpdir(), 'harness-shared-uow-'));
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
let db, pool;
try {
  for (const file of ['unit-of-work.ts', 'transactions.ts']) {
    writeFileSync(join(scratch, file), execFileSync('git', ['-C', kit, 'show', version + ':' + source + file]));
  }
  const { createUnitOfWork } = await import(pathToFileURL(join(scratch, 'unit-of-work.ts')));
  const { createTransactions } = await import(pathToFileURL(join(scratch, 'transactions.ts')));
  const password = randomBytes(16).toString('hex');
  db = docker('run', '--rm', '-d', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD=' + password,
    '-e', 'POSTGRES_DB=paired_test', image);
  const port = Number(docker('port', db, '5432/tcp').split(':').pop());
  pool = new Pool({ host: '127.0.0.1', port, user: 'postgres', database: 'paired_test', password });
  for (let attempt = 0; ; attempt++) {
    try { await pool.query('SELECT 1'); break; }
    catch (error) { if (attempt === 100) throw error; await setTimeout(100); }
  }
  const server = (await pool.query('SHOW server_version')).rows[0].server_version;
  await pool.query('CREATE TABLE registrations (id integer primary key); CREATE TABLE badges (id integer primary key)');
  const visibility = () => docker('exec', db, 'psql', '-XAtqw', '-U', 'postgres', '-d', 'paired_test',
    '-c', 'SELECT (select count(*) from registrations), (select count(*) from badges)');
  function register(sql) {
    return (id) => sql.query('INSERT INTO registrations VALUES ($1) RETURNING pg_current_xact_id()::text AS xid', [id]);
  }
  function issueBadge(sql) {
    return (id) => sql.query('INSERT INTO badges VALUES ($1) RETURNING pg_current_xact_id()::text AS xid', [id]);
  }
  const uow = createUnitOfWork(createTransactions(pool), (sql) => ({ register: register(sql), issue: issueBadge(sql) }),
    (outcome) => outcome === 'accept' ? 'commit' : 'rollback');
  const results = [];
  for (const outcome of ['fault-after-first', 'refuse-after-both', 'accept']) {
    let secondUsedSameTransaction = null;
    const run = uow.run(async (participants) => {
      const first = await participants.register(17);
      if (outcome === 'fault-after-first') throw Error('Fixture registration fault');
      const second = await participants.issue(17);
      secondUsedSameTransaction = first.rows[0].xid === second.rows[0].xid;
      assert.equal(secondUsedSameTransaction, true);
      assert.equal(visibility(), '0|0');
      return outcome;
    });
    if (outcome === 'fault-after-first') await assert.rejects(run, /Fixture registration fault/);
    else assert.equal(await run, outcome);
    const persisted = visibility();
    assert.equal(persisted, outcome === 'accept' ? '1|1' : '0|0');
    results.push({ outcome, secondUsedSameTransaction, rowsFromIndependentSession: persisted });
  }
  console.log(JSON.stringify({ kit: version, node: process.version, server, results }, null, 2));
} finally {
  try { if (pool) await pool.end(); }
  finally {
    if (db) docker('stop', '-t', '1', db);
    rmSync(scratch, { recursive: true, force: true });
  }
}
