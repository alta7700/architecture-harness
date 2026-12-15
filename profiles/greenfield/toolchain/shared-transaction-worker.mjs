import { attemptKey, captureLookup, terminalMatches } from './terminal-evidence.mjs';
import { createHmac, randomBytes } from 'node:crypto';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { cpSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';

Error.stackTraceLimit = 64;
const { Pool, Client } = createRequire('/toolchain/package.json')('pg');
const request = JSON.parse(readFileSync(0, 'utf8'));
const { command, recipe, mode, password, branch, faultSite, occurrence, conflict, runId, pairClient } =
  request;
const root = '/scratch/project';
if (!pairClient) {
  cpSync('/source', root, { recursive: true });
  symlinkSync('/toolchain/node_modules', join(root, 'node_modules'));
}
process.chdir(root);
process.env.DATABASE_URL = 'postgresql://probe:' + password + '@localhost/harness_test?host=/db';
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 4000
});
async function bound(selector) {
  const [file, name] = selector.split('#');
  const op = (await import(pathToFileURL(join(root, file))))[name];
  if (typeof op !== 'function') throw Error('Missing production selector ' + selector);
  return op;
}
async function observesWait(blocked, holder) {
  const start = Date.now();
  do {
    const { rows } = await lockObserver.query('SELECT $2::integer = ANY(pg_blocking_pids($1)) AS waiting', [
      blocked,
      holder
    ]);
    if (rows[0].waiting) return true;
    await setTimeout(15);
  } while (Date.now() - start < 2000);
  return false;
}
const events = [],
  ids = new Map(),
  sessions = new Map();
function label(index, key) {
  if (!index.has(key)) index.set(key, index.size + 1);
  return index.get(key);
}
let publicInvocation = false,
  inCallback = false,
  checkingExpiry = false,
  injected = false,
  committed = false,
  waited = false,
  competing,
  lockObserver,
  pending,
  attempt,
  value,
  expiry;
let matches = 0,
  completed = 0,
  barrierEntered = false,
  blocker;
function record(event) {
  if (runId) Object.assign(event, { runId, dispatch: events.length + 1 });
  events.push(event);
}
function completedQuery(event, result) {
  event.command = result.command;
  if (runId) Object.assign(event, { completed: ++completed, rowCount: result.rowCount });
}
const reachedBarriers = new Set();
async function barrier(stage, sql, locations, pid, dispatch) {
  if (!pairClient || !inCallback) return;
  const allocation = recipe.shared.persistedReceipt?.allocation;
  if (
    barrierEntered &&
    request.schedule &&
    allocation?.sql === sql &&
    locations.includes(allocation.site)
  ) {
    const waiting = once(process, 'message');
    process.send({ pid, site: allocation.site, stage, runId, dispatch });
    const [action] = await waiting;
    if (action !== 'continue') throw Error('Unexpected allocation barrier decision');
    return;
  }
  if (barrierEntered || stage !== pairClient.stage) return;
  const target = pairClient.targets.find((t) => t.sql === sql && locations.includes(t.site));
  if (!target) return;
  reachedBarriers.add(target.site);
  if (!pairClient.targets.every((t) => reachedBarriers.has(t.site))) return;
  barrierEntered = true;
  const response = once(process, 'message');
  process.send({ pid, stage, site: target.site, dispatch, ...(request.parentTrial ? { runId } : {}) });
  const [action] = await response;
  if (action === 'rollback') {
    injected = true;
    throw Error('Fixture rollback of first claim');
  }
  if (action !== 'continue') throw Error('Missing fixture barrier decision');
}
function injectAfterWrite(sql, locations) {
  return (
    mode === 'fault' &&
    inCallback &&
    sql === faultSite?.sql &&
    locations.includes(faultSite.location) &&
    ++matches === occurrence
  );
}
const sourceLocations = () =>
  [...(new Error().stack ?? '').matchAll(/file:\/\/\/scratch\/project\/([^():]+):(\d+):\d+/g)].map(
    (m) => m[1] + ':' + m[2]
  );
const controlledClients = new WeakSet();
const actualQuery = Client.prototype.query;
const actualPoolQuery = Pool.prototype.query;
const origin = new AsyncLocalStorage();
Pool.prototype.query = function (...args) {
  return origin.run(sourceLocations(), () => actualPoolQuery.apply(this, args));
};
// A command may open another pooled connection. Observe statements from project
// sources on that connection too, so we can attribute a confirmed escape.
Client.prototype.query = function (...args) {
  const locations = [...new Set([...(origin.getStore() ?? []), ...sourceLocations()])];
  if (
    controlledClients.has(this) ||
    !locations.length ||
    (!publicInvocation && !inCallback && !checkingExpiry)
  )
    return actualQuery.apply(this, args);
  const event = {
    sql: args[0]?.text ?? args[0],
    locations,
    inCallback,
    bypassedRunner: true,
    session: pairClient ? this.processID : label(sessions, this.processID)
  };
  record(event);
  const capture = (result) => {
    completedQuery(event, result);
    if (injectAfterWrite(event.sql, locations)) {
      injected = true;
      throw Error('Fixture fault after an independent participant write');
    }
    return result;
  };
  if (typeof args.at(-1) === 'function') {
    const callback = args.pop();
    args.push((err, result) => {
      if (err) return callback(err);
      try {
        capture(result);
      } catch (fault) {
        return callback(fault);
      }
      callback(null, result);
    });
    return actualQuery.apply(this, args);
  }
  return actualQuery.apply(this, args).then(capture);
};
const observe =
  "SELECT pg_current_xact_id()::text AS xid, current_setting('transaction_isolation') AS isolation";
const poolAdapter = {
  async connect() {
    const client = await pool.connect();
    controlledClients.add(client);
    return {
      async query(...args) {
        const sql = args[0]?.text ?? args[0];
        const locations = sourceLocations();
        const event = { sql, locations, inCallback };
        const isLookup =
          (mode === 'retry' || recipe.shared.recovery.claim) &&
          inCallback &&
          sql === recipe.shared.recoveryRead;
        const recovery = recipe.shared.recovery;
        const identity = attemptKey(recipe.shared, branch);
        const params = args[0]?.values ?? args[1] ?? [];
        if (inCallback && recovery.claim && sql === recovery.claim.sql) {
          event.claim = {
            parameterMatches: params[recovery.claim.parameterIndex] === identity,
            nullParameters: params.flatMap((v, i) => (v === null ? [i] : []))
          };
        }
        const parameterMatches =
          isLookup && (args[0]?.values ?? args[1])?.[recovery.parameterIndex] === identity;
        record(event);
        await barrier('before', sql, locations, client.processID, event.dispatch);
        const persisted = recipe.shared.persistedReceipt;
        const allocating =
          persisted &&
          inCallback &&
          locations.includes(persisted.allocation.site) &&
          sql === persisted.allocation.sql;
        const parent = request.parentTrial;
        const locking = parent && inCallback && sql === parent.sql && locations.includes(parent.site);
        const captured = (isLookup && request.terminal) || allocating || locking ? captureLookup(client, args) : null;
        let work = client.query(...(captured?.args ?? args));
        if (mode === 'conflict-contenderFirst' && inCallback && sql === conflict.at && !attempt) {
          attempt = true;
          // Observe the actual blocker before releasing its transaction. Settling
          // this promise independently prevents an unhandled timeout rejection.
          work.catch(() => {});
          waited = await observesWait(client.processID, competing.processID);
          if (waited)
            blocker = {
              blocked: label(sessions, client.processID),
              holder: label(sessions, competing.processID),
              dispatch: event.dispatch
            };
          await competing.query('COMMIT');
        }
        const result = await work;
        completedQuery(event, result);
        if (
          pairClient &&
          inCallback &&
          Object.values(recipe.shared.conflicts).some(
            (c) => c.site && c.at === sql && locations.includes(c.site)
          )
        ) {
          event.selection = createHmac('sha256', pairClient.salt)
            .update(JSON.stringify([sql, params, result.rows]))
            .digest('hex');
        }
        function wireFields(pairs) {
          const values = {};
          if (result.rowCount !== 1 || captured?.wire?.length !== result.fields.length) return values;
          for (const [key, field] of pairs) {
            const index = result.fields.findIndex((f) => f.name === field);
            if (index >= 0 && captured.wire[index].format === 'text')
              values[key] = captured.wire[index].value;
          }
          return values;
        }
        if (allocating)
          event.allocation = wireFields([
            ['number', persisted.number],
            ['createdAt', persisted.createdAt]
          ]);
        if (isLookup && result.command === 'SELECT' && Array.isArray(result.rows)) {
          const saved = branch.state[recovery.table]?.find(
            (r) => recovery.claim && r[recovery.claim.keyColumn] === identity
          );
          const terminal =
            !persisted && request.terminal && result.rows.length === 1
              ? await terminalMatches(client, captured.wire, result, saved, request.terminal)
              : undefined;
          event.recovery = {
            ...(terminal ? { terminal } : {}),
            ...(persisted ? { stored: wireFields(request.terminal.map((f) => [f.column, f.field])) } : {}),
            parameterMatches,
            rows: result.rows.length,
            rowMatches: result.rows.length === 1 && result.rows[0][recovery.rowField] === identity
          };
        }
        if (inCallback || result.command === 'BEGIN') {
          const {
            rows: [row]
          } = await client.query(locking ? observe + ', current_user AS role' : observe);
          if (locking) {
            const field = result.fields.findIndex((f) => f.name === parent.keyColumn);
            const returned = captured.wire[field];
            event.parentLock = {
              role: row.role,
              parameterMatches: params[parent.parameterIndex] === parent.value,
              rowMatches: result.rowCount === 1 && returned?.format === 'text' && returned.value === String(parent.value)
            };
          }
          event.transaction = pairClient ? row.xid : label(ids, row.xid);
          event.session = pairClient ? client.processID : label(sessions, client.processID);
          event.isolation = row.isolation;
        }
        if (mode === 'conflict-commandFirst' && inCallback && sql === conflict.at && !attempt) {
          attempt = true;
          pending = competing
            .query(conflict.sql, conflict.values ?? [])
            .then(() => competing.query('COMMIT'));
          pending.catch(() => {});
          waited = await observesWait(competing.processID, client.processID);
          if (waited)
            blocker = {
              blocked: label(sessions, competing.processID),
              holder: label(sessions, client.processID),
              dispatch: event.dispatch
            };
        }
        await barrier('after', sql, locations, client.processID, event.dispatch);
        if (injectAfterWrite(sql, locations)) {
          injected = true;
          if (runId) event.fault = { location: faultSite.location, occurrence: matches };
          throw Error('Fixture fault after a participant write');
        }
        if (mode === 'lost-commit' && result.command === 'COMMIT' && !injected) {
          injected = true;
          committed = true;
          throw Error('Connection interrupted after commit');
        }
        return result;
      },
      release: (discard) => {
        controlledClients.delete(client);
        client.release(discard);
      }
    };
  }
};
// Each command has its own process, SQL instrumentation and callback lifetime.
async function concurrentCommands() {
  const claimant = recipe.shared.recovery.claim;
  const readers = mode === 'compatible-readers';
  const targets = request.parentTrial
    ? [{ site: request.parentTrial.site, sql: request.parentTrial.sql }]
    : readers ? Object.values(recipe.shared.conflicts)
        .filter((c) => c.owner && c.site)
        .map((c) => ({ site: c.site, sql: c.at }))
    : [{ site: claimant.site, sql: claimant.sql }];
  const children = [];
  const salt = randomBytes(32).toString('hex');
  function launch(b, side, stage) {
    const child = fork(fileURLToPath(import.meta.url), [], { stdio: ['pipe', 'pipe', 'pipe', 'ipc'] });
    children.push(child);
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.resume();
    const done = once(child, 'close').then(([code]) => {
      if (code !== 0) throw Error('Concurrent fixture process failed');
      return JSON.parse(output);
    });
    const ready = Promise.race([
      once(child, 'message').then(([msg]) => msg),
      done.then(() => {
        throw Error('Command did not reach its bound barrier');
      })
    ]);
    child.stdin.end(
      JSON.stringify({
        ...request,
        mode: 'pair-client',
        branch: b,
        runId: runId + '/' + side,
        pairClient: { stage, targets, salt }
      })
    );
    return { child, ready, done };
  }
  lockObserver = await pool.connect();
  let deadline;
  try {
    async function schedule() {
      const first = launch(branch, 'first', 'after'),
        a = await first.ready;
      const second = launch(request.secondBranch ?? branch, 'second', readers ? 'after' : 'before'),
        b = await second.ready;
      if (a.pid === b.pid) throw Error('Concurrent commands share a backend');
      if (request.parentTrial && (a.runId !== runId + '/first' || b.runId !== runId + '/second'))
        throw Error('Mismatched parent lock barrier identity');
      const pair = {
        site: a.site,
        ...(request.parentTrial ? { runId } : {}),
        separateBackends: true,
        firstStage: a.stage,
        secondStage: b.stage,
        firstBarrier: { site: a.site, dispatch: a.dispatch, ...(request.parentTrial ? { runId: a.runId } : {}) },
        secondBarrier: { site: b.site, dispatch: b.dispatch, ...(request.parentTrial ? { runId: b.runId } : {}) }
      };
      const backends = new Map(),
        transactions = new Map();
      pair.firstBarrier.session = label(backends, a.pid);
      pair.secondBarrier.session = label(backends, b.pid);
      if (readers && request.schedule) {
        const order = request.schedule;
        const sides = order === 'AB' ? ['first', 'second'] : ['second', 'first'];
        pair.allocation = { order, events: [] };
        for (const side of sides) {
          const runner = side === 'first' ? first : second;
          for (const stage of ['before', 'after']) {
            const reached = Promise.race([
              once(runner.child, 'message').then(([msg]) => msg),
              runner.done.then(() => {
                throw Error('Missing allocating participant');
              })
            ]);
            runner.child.send('continue');
            const msg = await reached;
            if (
              msg.pid !== (side === 'first' ? a.pid : b.pid) ||
              msg.runId !== runId + '/' + side ||
              msg.site !== recipe.shared.persistedReceipt.allocation.site ||
              msg.stage !== stage
            )
              throw Error('Mismatched allocation barrier');
            pair.allocation.events.push({
              side,
              stage,
              site: msg.site,
              runId: msg.runId,
              dispatch: msg.dispatch,
              session: label(backends, msg.pid)
            });
          }
        }
        first.child.send('continue');
        second.child.send('continue');
      } else {
        second.child.send('continue');
      }
      if (!readers) {
        pair.waited = await observesWait(b.pid, a.pid);
        if (pair.waited) {
          const { rows } = await lockObserver.query(
            'SELECT $1::integer AS blocked, unnest(pg_blocking_pids($1)) AS holder',
            [b.pid]
          );
          const witnessed = request.parentTrial ? rows.filter((r) => r.holder === a.pid) : rows;
          pair.blockers = witnessed.map((r) => ({
            blocked: label(backends, r.blocked),
            holder: label(backends, r.holder),
            dispatch: b.dispatch,
            ...(request.parentTrial ? { runId, holderRunId: a.runId, blockedRunId: b.runId } : {})
          }));
        }
      }
      if (!readers || !request.schedule)
        first.child.send(mode === 'race-rollback' ? 'rollback' : 'continue');
      const [left, right] = await Promise.all([first.done, second.done]);
      const selections = new Map();
      for (const trace of [left, right])
        for (const event of trace.events ?? []) {
          if (event.selection) event.selection = label(selections, event.selection);
          if (event.session) event.session = label(backends, event.session);
          if (event.transaction) event.transaction = label(transactions, event.transaction);
        }
      return { pair, first: left, second: right };
    }
    const timeout = new Promise((_, reject) => {
      deadline = globalThis.setTimeout(
        () => reject(Error('Concurrent command observation timed out')),
        15000
      );
    });
    return await Promise.race([schedule(), timeout]);
  } finally {
    clearTimeout(deadline);
    for (const child of children) if (child.exitCode === null) child.kill();
  }
}
let completion;
try {
  if (['race-commit', 'race-rollback', 'compatible-readers', 'parent-lock'].includes(mode)) {
    process.stdout.write(JSON.stringify(await concurrentCommands()));
  } else {
    const real = (await bound(command.transactions))(poolAdapter);
    const controlled = {
      run: (work) =>
        real.run(async (sql) => {
          inCallback = true;
          try {
            const out = await work(sql);
            if (completion) await completion;
            if (mode === 'before-commit') {
              injected = true;
              throw Error('Fixture fault before commit');
            }
            return out;
          } finally {
            inCallback = false;
          }
        })
    };
    if (mode.startsWith('conflict-')) {
      competing = await pool.connect();
      lockObserver = await pool.connect();
      controlledClients.add(competing);
      controlledClients.add(lockObserver);
      await competing.query('BEGIN');
      if (mode === 'conflict-contenderFirst') await competing.query(conflict.sql, conflict.values ?? []);
    }
    if (mode === 'late') {
      const uow = (await bound(command.adapter))(controlled);
      let retained;
      async function probeRetained(stage) {
        const witnesses = {};
        const operations = new Set();
        for (
          let layer = retained;
          layer && layer !== Object.prototype;
          layer = Object.getPrototypeOf(layer)
        ) {
          for (const key of Reflect.ownKeys(layer)) {
            if (key !== 'constructor' && typeof retained[key] === 'function') operations.add(key);
          }
        }
        if (
          !operations.size ||
          [...operations].some((op) => typeof op !== 'string' || !Array.isArray(recipe.shared.late[op])) ||
          Object.keys(recipe.shared.late).some((op) => !operations.has(op))
        ) {
          throw Error('Every retained operation requires an expiry probe');
        }
        checkingExpiry = true;
        try {
          for (const op of operations) {
            const count = events.length;
            let refused = false;
            try {
              await retained[op](...recipe.shared.late[op]);
            } catch {
              refused = true;
            }
            witnesses[op] = {
              refused,
              dispatched: events.length - count,
              ...(runId ? { runId, operation: op, stage, start: count, end: events.length } : {})
            };
          }
        } finally {
          checkingExpiry = false;
        }
        return witnesses;
      }
      const refuse =
        branch.kind === 'refusal'
          ? branch.result
          : recipe.shared.branches.find((b) => b.kind === 'refusal').result;
      const refusal = new Proxy(refuse, {
        get(object, key) {
          if (typeof key === 'string' && Object.hasOwn(object, key) && !completion)
            completion = probeRetained('during');
          return Reflect.get(object, key);
        }
      });
      await uow.run(async (ops) => {
        retained = ops;
        return refusal;
      });
      expiry = { during: completion ? await completion : null, after: await probeRetained('after') };
    } else {
      publicInvocation = true;
      try {
        const owner = (await bound(command.entry))(controlled);
        value = await owner[command.operation](...branch.arguments);
      } catch (err) {
        if (!(injected && ['before-commit', 'fault', 'pair-client'].includes(mode))) throw err;
      } finally {
        publicInvocation = false;
      }
      if (pending) await pending;
    }
    process.stdout.write(JSON.stringify({ events, injected, committed, waited, blocker, expiry, value }));
  }
} catch (error) {
  process.stdout.write(JSON.stringify({ events, injected, committed, waited, failure: error.message }));
} finally {
  if (competing) {
    await competing.query('ROLLBACK').catch(() => {});
    competing.release();
  }
  lockObserver?.release();
  Client.prototype.query = actualQuery;
  Pool.prototype.query = actualPoolQuery;
  await pool.end();
}
