import { createRequire } from 'node:module';
import { Session } from 'node:inspector/promises';
import { cpSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { Pool } = createRequire('/toolchain/package.json')('pg');
const { command, recipe, mode, password } = JSON.parse(readFileSync(0, 'utf8'));
const root = '/scratch/project';
cpSync('/source', root, { recursive: true });
symlinkSync('/toolchain/node_modules', join(root, 'node_modules'));
process.chdir(root);
const url = 'postgresql://probe:' + password + '@localhost/harness_test?host=/db';
process.env.DATABASE_URL = url;
const pool = new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 4000 });
async function bound(selector) {
  const [file, name] = selector.split('#');
  const op = (await import(pathToFileURL(join(root, file))))[name];
  if (typeof op !== 'function') throw Error('Missing bound operation ' + selector);
  return op;
}
const statements = [];
const transactionIds = new Map();
let inCallback = false;
const instrumented = {
  async connect() {
    const connection = await pool.connect();
    return {
      async query(...args) {
        const text = typeof args[0] === 'string' ? args[0] : args[0]?.text;
        const locations = [
          ...(new Error().stack ?? '').matchAll(/file:\/\/\/scratch\/project\/([^():]+):(\d+):\d+/g)
        ].map((match) => match[1] + ':' + match[2]);
        const event = { sql: text, locations, inCallback };
        statements.push(event);
        const result = await connection.query(...args);
        event.command = result.command;
        if (event.inCallback || result.command === 'BEGIN') {
          const observed = await connection.query('SELECT pg_current_xact_id()::text AS identity');
          const xid = observed.rows[0].identity;
          if (!transactionIds.has(xid)) transactionIds.set(xid, transactionIds.size + 1);
          event.transaction = transactionIds.get(xid);
        }
        return result;
      },
      release: (discard) => connection.release(discard)
    };
  }
};
let entered = 0,
  completed = 0,
  injected = false,
  refusedLate = false,
  retained;
let duringCompletion, completionAttempt;
async function tryRetained() {
  const count = statements.length;
  let refused = false;
  try {
    await retained[recipe.late.method](...recipe.late.args);
  } catch {
    refused = true;
  }
  return { refused, dispatched: statements.length - count };
}
const profiler = new Session();
profiler.connect();
await profiler.post('Profiler.enable');
await profiler.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
const tx = (await bound(command.transactions))(instrumented);
const controlled = {
  run: (work) =>
    tx.run(async (sql) => {
      entered++;
      inCallback = true;
      try {
        const outcome = await work(sql);
        completed++;
        if (mode === 'late' && completionAttempt) duringCompletion = await completionAttempt;
        if (mode === 'rollback') {
          injected = true;
          throw Error('Profile fault after the application callback');
        }
        return outcome;
      } finally {
        inCallback = false;
      }
    })
};
let result;

try {
  if (mode === 'late') {
    const uow = (await bound(command.adapter))(controlled);
    const refusal = new Proxy(recipe.refusal, {
      get(value, key) {
        // Promise assimilation reads 'then' before the owner's completion rule runs.
        if (typeof key === 'string' && Object.hasOwn(value, key) && !completionAttempt)
          completionAttempt = tryRetained();
        return Reflect.get(value, key);
      }
    });
    await uow.run(async (repository) => {
      retained = repository;
      return refusal;
    });
    const after = await tryRetained();
    refusedLate = after.refused && after.dispatched === 0;
  } else {
    const deps = recipe.dependencies.map((d) => {
      if (d === 'read-session') return pool;
      if (d === 'transactions') return controlled;
      if (d && Object.hasOwn(d, 'constantResult')) return async () => d.constantResult;
      throw Error('Unsupported command probe dependency');
    });
    const owner = (await bound(command.entry))(...deps);
    try {
      result = await owner[command.operation](...recipe.arguments);
    } catch (error) {
      if (!injected) throw error;
    }
  }
  const coverage = await profiler.post('Profiler.takePreciseCoverage');
  const called = coverage.result
    .filter((s) => s.url.startsWith('file:///scratch/project/'))
    .flatMap((script) =>
      script.functions
        .filter((f) => f.functionName && f.ranges[0]?.count > 0)
        .map((f) => ({
          file: script.url.slice('file:///scratch/project/'.length),
          name: f.functionName,
          start: f.ranges[0].startOffset
        }))
    );
  process.stdout.write(
    JSON.stringify({
      entered,
      completed,
      injected,
      refusedLate,
      duringCompletion,
      statements,
      result,
      called
    })
  );
} finally {
  profiler.disconnect();
  await pool.end();
}
