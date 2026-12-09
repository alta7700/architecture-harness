import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { cpSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';

Error.stackTraceLimit = 64;
const { Pool, Client } = createRequire('/toolchain/package.json')('pg');
const { command, recipe, mode, password, branch, faultSite, occurrence, conflict } = JSON.parse(
  readFileSync(0, 'utf8')
);
const root = '/scratch/project';
cpSync('/source', root, { recursive: true });
symlinkSync('/toolchain/node_modules', join(root, 'node_modules'));
process.chdir(root);
process.env.DATABASE_URL = 'postgresql://probe:' + password + '@localhost/harness_test?host=/db';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 4000 });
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
let inCallback = false,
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
let matches = 0;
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
  if (controlledClients.has(this) || !locations.length || (!inCallback && !checkingExpiry))
    return actualQuery.apply(this, args);
  const event = {
    sql: args[0]?.text ?? args[0],
    locations,
    inCallback,
    bypassedRunner: true,
    session: label(sessions, this.processID)
  };
  events.push(event);
  const capture = (result) => {
    event.command = result.command;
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
        const isLookup = mode === 'retry' && inCallback && sql === recipe.shared.recoveryRead;
        const recovery = recipe.shared.recovery;
        const identity = isLookup ? branch.arguments[recovery.argumentIndex] : undefined;
        const parameterMatches =
          isLookup && (args[0]?.values ?? args[1])?.[recovery.parameterIndex] === identity;
        events.push(event);
        let work = client.query(...args);
        if (mode === 'conflict-contenderFirst' && inCallback && sql === conflict.at && !attempt) {
          attempt = true;
          // Observe the actual blocker before releasing its transaction. Settling
          // this promise independently prevents an unhandled timeout rejection.
          work.catch(() => {});
          waited = await observesWait(client.processID, competing.processID);
          await competing.query('COMMIT');
        }
        const result = await work;
        event.command = result.command;
        if (isLookup && result.command === 'SELECT' && Array.isArray(result.rows)) {
          event.recovery = {
            parameterMatches,
            rows: result.rows.length,
            rowMatches: result.rows.length === 1 && result.rows[0][recovery.rowField] === identity
          };
        }
        if (inCallback || result.command === 'BEGIN') {
          const {
            rows: [row]
          } = await client.query(observe);
          event.transaction = label(ids, row.xid);
          event.session = label(sessions, client.processID);
          event.isolation = row.isolation;
        }
        if (mode === 'conflict-commandFirst' && inCallback && sql === conflict.at && !attempt) {
          attempt = true;
          pending = competing
            .query(conflict.sql, conflict.values ?? [])
            .then(() => competing.query('COMMIT'));
          pending.catch(() => {});
          waited = await observesWait(competing.processID, client.processID);
        }
        if (injectAfterWrite(sql, locations)) {
          injected = true;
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
let completion;
try {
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
    async function probeRetained() {
      const witnesses = {};
      const operations = new Set();
      for (let layer = retained; layer && layer !== Object.prototype; layer = Object.getPrototypeOf(layer)) {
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
          witnesses[op] = { refused, dispatched: events.length - count };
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
          completion = probeRetained();
        return Reflect.get(object, key);
      }
    });
    await uow.run(async (ops) => {
      retained = ops;
      return refusal;
    });
    expiry = { during: completion ? await completion : null, after: await probeRetained() };
  } else {
    const owner = (await bound(command.entry))(controlled);
    try {
      value = await owner[command.operation](...branch.arguments);
    } catch (err) {
      if (!(injected && ['before-commit', 'fault'].includes(mode))) throw err;
    }
    if (pending) await pending;
  }
  process.stdout.write(JSON.stringify({ events, injected, committed, waited, expiry, value }));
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
