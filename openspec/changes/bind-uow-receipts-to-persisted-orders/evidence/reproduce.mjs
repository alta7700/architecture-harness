import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const installation = resolve(process.env.HARNESS_CHECKER);
const pin = JSON.parse(readFileSync(resolve(installation, 'runner.json')));
assert.equal(pin.producer.revision, 'b04b1aafe581c6cc7f21ea2173cdbc2a0f44b5bd');
const pkg = resolve(installation, 'node_modules/architecture-harness-greenfield-tools');
const { Client } = createRequire(resolve(pkg, 'package.json'))('pg');
const { pairOutcome } = await import(pathToFileURL(resolve(pkg, 'shared-proof.mjs')));
const db = new URL(process.env.HARNESS_POSTGRES_URL);
assert.match(db.pathname, /^\/[a-zA-Z0-9_]+_test$/);
const schema = 'receipts_' + randomBytes(8).toString('hex');
const clients = Array.from({ length: 3 }, () => new Client({ connectionString: db.href }));
const [a, b, observer] = clients;
let created = false;
try {
  await Promise.all(clients.map((c) => c.connect()));
  await a.query('CREATE SCHEMA ' + schema);
  created = true;
  for (const c of clients) await c.query('SET search_path TO ' + schema);
  await a.query(`CREATE TABLE orders (
    number bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    placed_at timestamptz NOT NULL DEFAULT current_timestamp,
    status text NOT NULL DEFAULT 'placed', amount integer NOT NULL
  ); CREATE TABLE attempts (key text PRIMARY KEY, number bigint UNIQUE REFERENCES orders)`);
  await observer.query('SET default_transaction_read_only = on');
  async function place(client, key) {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const order = await client.query('INSERT INTO orders(amount) VALUES (250) RETURNING number, placed_at::text, status, amount');
    await client.query('INSERT INTO attempts VALUES ($1, $2)', [key, order.rows[0].number]);
    return order.rows[0];
  }
  async function reset() {
    await a.query('TRUNCATE attempts, orders RESTART IDENTITY');
  }
  async function solo(client, key) {
    await reset();
    const row = await place(client, key);
    await client.query('COMMIT');
    return row;
  }
  const soloA = await solo(a, 'A'), soloB = await solo(b, 'B');
  function compare(actual, expected) {
    const blocking = [], gaps = [];
    // Isolate only the 0.3.2 return-value predicate. The missing application
    // traces intentionally yield gaps; this is not a full command verdict.
    pairOutcome({
      trace: { first: { value: actual.A }, second: { value: actual.B } },
      mode: 'compatible-readers', first: { result: expected.A }, second: { result: expected.B },
      shared: { conflicts: {} }, specs: [], isolation: 'read committed',
      gap: (g) => gaps.push(g), violation: (v) => blocking.push(v)
    });
    assert.ok(gaps.length);
    return blocking;
  }
  const runs = [];
  for (const order of ['AB', 'BA']) {
    await reset();
    const pair = {};
    for (const key of order) pair[key] = await place(key === 'A' ? a : b, key);
    await a.query('COMMIT');
    await b.query('COMMIT');
    const stored = await observer.query('SELECT key, number, placed_at::text, status, amount FROM attempts JOIN orders USING (number) ORDER BY key');
    const byKey = Object.fromEntries(stored.rows.map(({ key, ...row }) => [key, row]));
    assert.deepEqual(pair, byKey);
    assert.notEqual(pair.A.number, pair.B.number);
    const fixed = { A: { ...soloA, placed_at: pair.A.placed_at }, B: { ...soloB, placed_at: pair.B.placed_at } };
    const reported = compare(pair, fixed);
    assert.deepEqual(reported, ['Concurrent command returned the wrong result on ' + (order === 'AB' ? 'second' : 'first')]);
    assert.deepEqual(compare(pair, byKey), []);
    runs.push({ allocationOrder: order, numbersByKey: [pair.A.number, pair.B.number], savedRows: stored.rowCount, reported });
  }
  console.log(JSON.stringify({ soloNumbers: [soloA.number, soloB.number], runs }, null, 2));
} finally {
  if (created) {
    await Promise.all([a.query('ROLLBACK'), b.query('ROLLBACK')]);
    await a.query('DROP SCHEMA ' + schema + ' CASCADE');
  }
  await Promise.all(clients.map((c) => c.end()));
}
