import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { order } from '../../transitions/fixture/order/order.mjs';
import { acceptedLibrary } from '../library-profile/accepted-library.mjs';

const tools = resolve(
  process.env.HARNESS_GREENFIELD_TOOLS ?? fileURLToPath(new URL('../../toolchain', import.meta.url))
);
const load = (name) => import(pathToFileURL(join(tools, name)));
const { readSchema } = await load('postgres-schema.mjs');
const { inspectWriteSites } = await load('write-sites.mjs');
const { Pool } = createRequire(join(tools, 'package.json'))('pg');
const library = acceptedLibrary();
const infra = 'apps/api/src/infrastructure/postgres/';
const text = (path) => readFileSync(new URL(path, library), 'utf8');
const files = { ...order.sources };
for (const name of ['unit-of-work.ts', 'transactions.ts']) files[infra + name] = text(infra + name);
const manifests = Object.fromEntries(
  ['package.json', 'package-lock.json', 'apps/api/package.json', 'apps/web/package.json'].map((path) => [
    path,
    text(path)
  ])
);
for (const [path, source] of Object.entries(order.sources)) {
  const file = fileURLToPath(new URL(path, library));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
}
const { bindOrders } = await import(new URL('apps/api/src/app/bootstrap/order.ts', library));
const { createTransactions } = await import(new URL(infra + 'transactions.ts', library));
const { shared } = order.recipe;
const [success, secondSuccess, refusal] = shared.branches;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
let container, admin, application, schemaHash;
before(async () => {
  const password = randomBytes(20).toString('hex');
  container = docker(
    'run',
    '--rm',
    '-d',
    '-p',
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_PASSWORD=' + password,
    image
  );
  const port = Number(docker('port', container, '5432/tcp').split(':').at(-1));
  const config = { host: '127.0.0.1', port, password, database: 'postgres' };
  admin = new Pool({ ...config, user: 'postgres' });
  for (let i = 0; ; i++) {
    try {
      await admin.query('SELECT 1');
      break;
    } catch (error) {
      if (i === 100) throw error;
      await delay(100);
    }
  }
  // The direct experiment uses the same restricted application role as the worker.
  await admin.query("CREATE ROLE probe LOGIN PASSWORD '" + password + "'; CREATE ROLE probe_reader;");
  await admin.query(order.sql);
  await admin.query(order.grants);
  application = new Pool({ ...config, user: 'probe' });
  const query = (sql) =>
    docker('exec', container, 'psql', '-XAtqw', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-c', sql);
  schemaHash = readSchema(query).sha256;
});
after(async () => {
  try {
    await Promise.all([application?.end(), admin?.end()]);
  } finally {
    if (container) docker('stop', '-t', '1', container);
  }
});

async function state() {
  const result = {};
  for (const [table, sql] of Object.entries(shared.observations))
    result[table] = (await admin.query(sql)).rows;
  return result;
}

function place(client, branch, observe = () => {}) {
  const connection = {
    async query(sql, values) {
      const result = await client.query(sql, values);
      await observe(sql, result);
      return result;
    },
    // The test releases each fixed backend after the independent state check.
    release() {}
  };
  return bindOrders(createTransactions({ connect: async () => connection })).place(...branch.arguments);
}

async function waitForBlock(holder, waiter) {
  for (let i = 0; i < 120; i++) {
    const { rows } = await admin.query('SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS blocked', [
      holder.processID,
      waiter.processID
    ]);
    if (rows[0].blocked) return;
    await delay(20);
  }
  assert.fail('Expected one specific PostgreSQL backend to block the other');
}

function barrier(statement) {
  const ready = Promise.withResolvers(),
    resume = Promise.withResolvers();
  return {
    resume: resume.resolve,
    async checkpoint(sql) {
      if (sql === statement) {
        ready.resolve();
        await resume.promise;
      }
    },
    async reached(work) {
      await Promise.race([
        ready.promise,
        work.then(() => {
          throw Error('Command completed before the expected query');
        }),
        delay(4000, null, { ref: false }).then(() => {
          throw Error('Command did not reach the expected query');
        })
      ]);
    }
  };
}

// Keep the first real claim uncommitted until pg_blocking_pids identifies it
// as the blocker of the second public command. Each client owns its backend.
async function race(branch, outcome) {
  await admin.query(order.recipe.reset);
  const first = await application.connect(),
    second = await application.connect();
  const gate = barrier(shared.recovery.claim.sql);
  const firstQueries = [],
    secondQueries = [];
  let leader, follower;
  try {
    leader = place(first, branch, async (sql, row) => {
      firstQueries.push({ sql, rowCount: row.rowCount });
      await gate.checkpoint(sql);
      if (sql === shared.recovery.claim.sql && outcome === 'rollback')
        throw Error('Forced rollback after claim');
      if (sql === 'COMMIT' && outcome === 'lost') throw Error('Lost committed reply');
    });
    await gate.reached(leader);
    follower = place(second, branch, (sql, row) => secondQueries.push({ sql, rowCount: row.rowCount }));
    await waitForBlock(first, second);
    gate.resume();
    const [original, replay] = await Promise.all([leader, follower]);
    assert.deepEqual(original, outcome === 'commit' ? branch.result : shared.unknownResult);
    assert.deepEqual(replay, outcome === 'rollback' ? branch.result : branch.replayResult);
    assert.equal(firstQueries.find((q) => q.sql === shared.recovery.claim.sql)?.rowCount, 1);
    assert.equal(
      secondQueries.find((q) => q.sql === shared.recovery.claim.sql)?.rowCount,
      outcome === 'rollback' ? 1 : 0
    );
    if (outcome !== 'rollback') {
      assert.deepEqual(
        secondQueries
          .filter((q) => !['COMMIT', 'ROLLBACK'].includes(q.sql) && !q.sql.startsWith('BEGIN'))
          .map((q) => q.sql),
        [shared.recovery.claim.sql, shared.recoveryRead]
      );
    }
    assert.deepEqual(await state(), branch.state);
  } finally {
    gate.resume();
    await Promise.allSettled([leader, follower]);
    first.release(true);
    second.release(true);
  }
}

test('public orders on two PostgreSQL backends recover a committed receipt, a closed refusal and a rolled-back claim', async () => {
  await race(success, 'lost');
  await race(refusal, 'commit');
  await race(success, 'rollback');
});

test('Catalog locks protect price and stop until completion in both schedules and permit a second public reader', async () => {
  const client = await application.connect(),
    contender = await application.connect();
  try {
    for (const conflict of Object.values(shared.conflicts)) {
      for (const commandFirst of [true, false]) {
        await admin.query(order.recipe.reset);
        const gate = barrier(conflict.at);
        let command, update;
        try {
          await contender.query('BEGIN');
          if (commandFirst) {
            command = place(client, success, gate.checkpoint);
            await gate.reached(command);
            update = contender.query(conflict.sql, conflict.values);
            await waitForBlock(client, contender);
            gate.resume();
          } else {
            await contender.query(conflict.sql, conflict.values);
            command = place(client, success);
            await waitForBlock(contender, client);
          }
          await update;
          await contender.query('COMMIT');
          const expected = commandFirst ? conflict.commandFirst : conflict.contenderFirst;
          assert.deepEqual(await command, expected.result);
          assert.deepEqual(await state(), expected.state);
        } finally {
          gate.resume();
          await contender.query('ROLLBACK');
          await Promise.allSettled([command, update]);
        }
      }
    }
    await admin.query(order.recipe.reset);
    const lastRead = shared.conflicts['public.item_stops'].at;
    const a = barrier(lastRead),
      b = barrier(lastRead);
    let first, second;
    try {
      first = place(client, success, a.checkpoint);
      await a.reached(first);
      second = place(contender, secondSuccess, b.checkpoint);
      await b.reached(second);
      a.resume();
      b.resume();
      assert.deepEqual(await Promise.all([first, second]), [success.result, secondSuccess.result]);
      assert.deepEqual(await state(), shared.compatibleReaders.state);
    } finally {
      a.resume();
      b.resume();
      await Promise.allSettled([first, second]);
    }
  } finally {
    client.release(true);
    contender.release(true);
  }
});

async function verify(mutate = () => {}) {
  const c = {
    sources: { ...files },
    recipe: structuredClone(order.recipe),
    command: structuredClone(order.command)
  };
  mutate(c);
  const old = JSON.parse(readFileSync(new URL('../library-profile/ownership.json', import.meta.url)));
  const contexts = Object.fromEntries(
    order.command.participants.map((p) => [p.owner, dirname(p.repository.split('#')[0])])
  );
  const ownership = await inspectWriteSites(c.sources, {
    contexts,
    requiredPaths: Object.keys(c.sources),
    externals: ['pg'],
    transports: old.transports
  });
  ownership.witnesses = ownership.writes.map((w) => ({ ...w, owner: order.owners[w.table]?.[0] }));
  const input = {
    files: { ...c.sources, ...manifests, 'fixture.sql': order.sql },
    sources: c.sources,
    manifests,
    probes: { schemaFiles: ['fixture.sql'], grants: order.grants, commands: { 'Orders.place': c.recipe } },
    inventory: { commands: [c.command] },
    publicEntries: order.publicEntries,
    ownership,
    schemaTransition: {
      baseGrants: '',
      baseCommands: {},
      baseSchemaFiles: [],
      historyTables: [],
      expectedCatalog: schemaHash,
      expectedPrivileges: order.expectedPrivileges
    }
  };
  const proc = spawnSync(process.execPath, [join(tools, 'worker.mjs'), 'transactions'], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 300000,
    maxBuffer: 32 * 1024 * 1024
  });
  if (proc.error) throw proc.error;
  const report = JSON.parse(proc.stdout);
  assert.equal(proc.status, report.exit, proc.stderr);
  return report;
}

test('installed worker qualifies scoped Catalog reads, compatible readers, claim contention and replay responses', async () => {
  const report = await verify();
  assert.equal(report.exit, 0, JSON.stringify({ gaps: report.gaps, blocking: report.blocking }));
  const runs = report.observed;
  for (const branch of shared.branches) {
    const initial = runs.find((r) => r.mode === 'branch' && r.branch === branch.id);
    assert.deepEqual(initial.trace.value, branch.result);
    const retry = runs.find((r) => r.mode === 'retry' && r.branch === branch.id);
    assert.deepEqual(retry.trace.value, branch.replayResult);
    assert.deepEqual(retry.before, branch.state);
    assert.deepEqual(retry.after, branch.state);
    const tx = retry.trace.events.find((e) => e.command === 'BEGIN');
    const [claim] = retry.trace.events.filter((e) => e.sql === shared.recovery.claim.sql);
    const [lookup] = retry.trace.events.filter((e) => e.sql === shared.recoveryRead);
    assert.ok(claim.completed < lookup.dispatch);
    assert.ok(claim.locations.includes(shared.recovery.claim.site));
    assert.ok(lookup.locations.includes(shared.recovery.claim.lookupSite));
    assert.equal(claim.claim.parameterMatches, true);
    assert.equal(claim.rowCount, 0);
    assert.equal(lookup.rowCount, 1);
    assert.equal(lookup.recovery.parameterMatches, true);
    assert.equal(lookup.recovery.rowMatches, true);
    for (const event of [claim, lookup]) {
      assert.equal(event.session, tx.session);
      assert.equal(event.transaction, tx.transaction);
      assert.equal(event.runId, tx.runId);
      assert.equal(event.isolation, 'read committed');
    }
    for (const mode of ['race-commit', 'race-rollback']) {
      const run = runs.find((r) => r.mode === mode && r.branch === branch.id);
      assert.equal(run.trace.pair.waited, true);
      assert.equal(run.trace.pair.separateBackends, true);
      assert.deepEqual(
        run.trace.second.value,
        mode === 'race-rollback' ? branch.result : branch.replayResult
      );
      assert.deepEqual(run.after, branch.state);
    }
  }
  for (const [table, conflict] of Object.entries(shared.conflicts)) {
    for (const order of ['commandFirst', 'contenderFirst']) {
      const run = runs.find((r) => r.table === table && r.mode === 'conflict-' + order);
      assert.equal(run.trace.waited, true);
      assert.deepEqual(run.trace.value, conflict[order].result);
      assert.deepEqual(run.after, conflict[order].state);
    }
  }
  const compatible = runs.find((r) => r.mode === 'compatible-readers');
  assert.equal(compatible.trace.pair.separateBackends, true);
  assert.deepEqual(compatible.trace.first.value, success.result);
  assert.deepEqual(compatible.trace.second.value, secondSuccess.result);
  assert.deepEqual(compatible.after, shared.compatibleReaders.state);
  for (const stage of ['during', 'after']) {
    const trace = runs.find((r) => r.mode === 'late').trace;
    const fact = trace.expiry[stage].quote;
    assert.equal(fact.refused,true);
    assert.equal(fact.dispatched,0);
    assert.equal(fact.start,fact.end);
    assert.equal(fact.operation,'quote');
    assert.equal(fact.stage,stage);
    assert.equal(fact.runId,trace.events[0].runId);
  }
});

test('a price lock attributed to the stop SQL site leaves required evidence incomplete', async () => {
  const report = await verify((c) => {
    const conflicts = c.recipe.shared.conflicts;
    conflicts['public.item_prices'].site = conflicts['public.item_stops'].site;
  });
  assert.equal(report.exit, 2, JSON.stringify({ gaps: report.gaps, blocking: report.blocking }));
  assert.ok(
    report.gaps.some((g) => /reader|precondition|site/i.test(g.reason)),
    JSON.stringify(report.gaps)
  );
});

test('a closed retry returning the original stale-price refusal is a confirmed contract violation', async () => {
  const report = await verify((c) => {
    const file = 'apps/api/src/modules/orders/public.ts';
    const before = "if (attempt.outcome === 'CLOSED') return { status: 'ATTEMPT_CLOSED' };";
    assert.ok(c.sources[file].includes(before));
    c.sources[file] = c.sources[file].replace(before, before.replace('ATTEMPT_CLOSED', 'PRICE_CHANGED'));
  });
  assert.equal(report.exit, 1, JSON.stringify({ gaps: report.gaps, blocking: report.blocking }));
  assert.ok(report.blocking.length);
  const retry = report.observed.find((r) => r.mode === 'retry' && r.branch === refusal.id);
  assert.deepEqual(retry.trace.value, refusal.result);
  assert.deepEqual(retry.after, refusal.state);
});

test('the public command cannot dispatch SQL outside the UoW before its callback starts', async () => {
  const report = await verify((c) => {
    const path = order.command.useCase.split('#')[0];
    c.sources[path] =
      "import { Pool } from 'pg';\n" +
      c.sources[path].replace(
        'return await uow.run(',
        'const detached = new Pool({connectionString:process.env.DATABASE_URL});\n' +
          "        try { await detached.query('SELECT price FROM public.item_prices WHERE item = $1', [item]); } finally { await detached.end(); }\n        return await uow.run("
      );
  });
  assert.ok(report.blocking.some((b) => b.reason.includes('session')));
  const retry = report.observed.find((r) => r.mode === 'retry');
  assert.ok(retry.trace.events.some((e) => e.bypassedRunner && !e.inCallback && e.command === 'SELECT'));
});

test('stored bigint, microsecond timestamp and bytea compare in PostgreSQL without changing application decoding', async () => {
  const { captureLookup, terminalMatches } = await import(
    pathToFileURL(resolve(tools, 'terminal-evidence.mjs'))
  );
  const client = await admin.connect();
  try {
    const query =
      "SELECT 9223372036854775806::bigint AS serial, '2026-02-01 01:02:03.123456+00'::timestamptz AS at, decode('01ff','hex') AS digest";
    const captured = captureLookup(client, [query]);
    const result = await client.query(...captured.args);
    assert.ok(result.rows[0].at instanceof Date);
    assert.ok(Buffer.isBuffer(result.rows[0].digest));
    assert.equal(result.rows[0].serial, '9223372036854775806');
    const saved = (await client.query('SELECT serial::text, at, digest FROM (' + query + ') AS stored'))
      .rows[0];
    const expected = { serial: saved.serial, at: '2026-02-01T01:02:03.123456Z', digest: '\\x01ff' };
    const fields = [
      ['serial', 'bigint'],
      ['at', 'timestamp with time zone'],
      ['digest', 'bytea']
    ].map(([column, type]) => ({ column, field: column, type }));
    assert.deepEqual(await terminalMatches(client, captured.wire, result, expected, fields), {
      serial: true,
      at: true,
      digest: true
    });
    const drift = { ...expected, serial: Number(expected.serial), at: '2026-02-01T01:02:03.123457Z' };
    assert.deepEqual(await terminalMatches(client, captured.wire, result, drift, fields), {
      at: false,
      digest: true
    });
  } finally {
    client.release();
  }
});

test('a read-only replay of a durable closed attempt may roll back', async () => {
  const report = await verify((c) => {
    const path = order.command.adapter.split('#')[0];
    const original = c.sources[path];
    c.sources[path] = original.replace(
      "result.status === 'UNKNOWN' ?",
      "['UNKNOWN','ATTEMPT_CLOSED'].includes(result.status) ?"
    );
    assert.notEqual(c.sources[path], original);
  });
  assert.equal(report.exit, 0, JSON.stringify({ gaps: report.gaps, blocking: report.blocking }));
  const repeat = report.observed.find((r) => r.mode === 'race-commit' && r.branch === 'stale-price');
  assert.equal(repeat.trace.second.events.at(-1).command, 'ROLLBACK');
  assert.deepEqual(repeat.trace.second.value, refusal.replayResult);
  assert.deepEqual(repeat.after, refusal.state);
});
