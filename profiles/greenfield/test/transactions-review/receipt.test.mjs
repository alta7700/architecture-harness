import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { receiptTrial } from '../../transitions/fixture/receipt/trial.mjs';
import { acceptedLibrary } from '../library-profile/accepted-library.mjs';

const tools = resolve(
  process.env.HARNESS_GREENFIELD_TOOLS ?? fileURLToPath(new URL('../../toolchain', import.meta.url))
);
const { Client } = createRequire(join(tools, 'package.json'))('pg');
const project = acceptedLibrary();
for (const [file, contents] of Object.entries(receiptTrial.sources)) {
  const destination = fileURLToPath(new URL(file, project));
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, contents);
}
const { bindOrders } = await import(new URL('apps/api/src/app/bootstrap/order.ts', project));
const { createTransactions } = await import(
  new URL('apps/api/src/infrastructure/postgres/transactions.ts', project)
);
const { shared } = receiptTrial.recipe;
const allocation = shared.persistedReceipt.allocation.sql;
const branches = shared.branches.filter((b) => b.kind === 'success');
const db = 'receipt_' + randomBytes(8).toString('hex') + '_test';
let admin, first, second, observer, created;
before(async () => {
  const url = new URL(process.env.HARNESS_POSTGRES_URL);
  assert.match(url.pathname, /^\/[a-zA-Z0-9_]+_test$/);
  admin = new Client({ connectionString: url.href });
  await admin.connect();
  await admin.query('CREATE DATABASE ' + db + ' TEMPLATE template0');
  created = true;
  url.pathname = '/' + db;
  [first, second, observer] = Array.from({ length: 3 }, () => new Client({ connectionString: url.href }));
  await Promise.all([first, second, observer].map((c) => c.connect()));
  await first.query(receiptTrial.sql);
  await first.query('ALTER SEQUENCE public.orders_order_number_seq START WITH 9007199254740993');
  await observer.query('SET default_transaction_read_only = on');
});
after(async () => {
  try {
    await Promise.all([first, second, observer].map((c) => c?.end()));
    if (created) await admin.query('DROP DATABASE ' + db);
  } finally {
    await admin?.end();
  }
});
function place(client, branch, onQuery) {
  const query = onQuery ?? ((sql, values) => client.query(sql, values));
  return bindOrders(createTransactions({ connect: async () => ({ query, release() {} }) })).place(
    ...branch.arguments
  );
}
async function snapshot() {
  await observer.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const state = {};
    for (const [table, sql] of Object.entries(shared.observations)) {
      // Preserve the timestamp at PostgreSQL precision through JSON conversion.
      const { rows } = await observer.query('SELECT row_to_json(s) AS v FROM (' + sql + ') AS s');
      state[table] = rows.map((r) => r.v);
    }
    return state;
  } finally {
    await observer.query('COMMIT');
  }
}
for (const leader of [0, 1]) {
  test('each public caller recovers its own order when ' + branches[leader].id + ' allocates first', {
    timeout: 30000
  }, async () => {
    await first.query(receiptTrial.recipe.reset);
    const clients = [first, second];
    const ready = clients.map(() => Promise.withResolvers());
    const release = clients.map(() => Promise.withResolvers());
    const allocated = clients.map(() => Promise.withResolvers());
    const sequence = [];
    const calls = clients.map((client, i) =>
      place(client, branches[i], async (sql, values) => {
        if (sql !== allocation) return client.query(sql, values);
        ready[i].resolve();
        await release[i].promise;
        sequence.push(['dispatch', i, client.processID]);
        const result = await client.query(sql, values);
        sequence.push(['completed', i, client.processID]);
        allocated[i].resolve();
        return result;
      })
    );
    const workEnded = Promise.race(calls).then(() => {
      throw Error('A caller ended before allocation');
    });
    const timeout = delay(5000, null, { ref: false }).then(() => {
      throw Error('Allocation timed out');
    });
    try {
      await Promise.race([Promise.all(ready.map((r) => r.promise)), workEnded, timeout]);
      release[leader].resolve();
      await Promise.race([allocated[leader].promise, workEnded, timeout]);
    } finally {
      for (const gate of release) gate.resolve();
    }
    const actual = await Promise.all(calls);
    assert.notEqual(first.processID, second.processID);
    assert.deepEqual(
      sequence,
      [leader, 1 - leader].flatMap((i) => [
        ['dispatch', i, clients[i].processID],
        ['completed', i, clients[i].processID]
      ])
    );
    const stable = await snapshot();
    assert.ok(Object.values(stable).every((rows) => rows.length === 2));
    const numbers = [];
    for (const [i, branch] of branches.entries()) {
      const attemptKey = branch.arguments[0];
      const key = createHash('sha256').update(attemptKey, 'utf8').digest('hex');
      const attempts = stable['public.order_attempts'].filter((r) => r.attempt_key === key);
      assert.equal(attempts.length, 1);
      const number = attempts[0].order_number;
      const orders = stable['public.orders'].filter((r) => r.order_number === number);
      assert.equal(orders.length, 1);
      assert.ok(BigInt(number) > BigInt(Number.MAX_SAFE_INTEGER));
      const { created_at, status, amount } = orders[0];
      assert.equal(status, 'PLACED');
      assert.equal(amount, 250);
      assert.deepEqual(actual[i], {
        status: 'PLACED',
        receipt: {
          attempt: attemptKey,
          number,
          createdAt: new Date(created_at).toISOString(),
          status,
          amount
        }
      });
      for (const table of ['public.customer_orders', 'public.deliveries'])
        assert.equal(stable[table].filter((r) => r.order_number === number).length, 1);
      numbers.push(number);
    }
    assert.notEqual(numbers[0], numbers[1]);
    for (const [i, branch] of branches.entries()) {
      assert.deepEqual(await place(clients[i], branch), actual[i]);
      assert.deepEqual(await snapshot(), stable);
    }
  });
}
