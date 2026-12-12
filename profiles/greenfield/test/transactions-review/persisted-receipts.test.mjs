import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const tools = resolve(
  process.env.HARNESS_GREENFIELD_TOOLS ?? fileURLToPath(new URL('../../toolchain', import.meta.url))
);
const load = (name) => import(pathToFileURL(resolve(tools, name)));
const { canonicalDigest, readSchema } = await load('postgres-schema.mjs');
const { sqlEffects } = await load('sql-effects.mjs');
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
const attempts = 'public.ticket_attempts';
const tickets = 'public.tickets';
const entries = 'public.ticket_entries';
const allocationSite = 'tickets/repository.ts:8';
const createTicket =
  'INSERT INTO public.tickets (status, amount) VALUES ($1, $2) RETURNING number, created_at';
const allTickets =
  'SELECT number::text AS number, created_at, status, amount::text AS amount FROM public.tickets';
const allAttempts = 'SELECT attempt_key, number::text AS number FROM public.ticket_attempts';
const allEntries = 'SELECT ticket_no::text AS ticket_no, entry FROM public.ticket_entries';
const shared = {
  recovery: {
    table: attempts,
    argumentIndex: 0,
    parameterIndex: 0,
    rowField: 'attempt_key',
    terminalColumns: ['number'],
    claim: { owner: 'Tickets', keyColumn: 'attempt_key', parameterIndex: 0 }
  },
  observations: { [attempts]: allAttempts, [tickets]: allTickets, [entries]: allEntries },
  persistedReceipt: {
    keyEncoding: 'identity',
    table: tickets,
    reference: 'number',
    number: 'number',
    createdAt: 'created_at',
    status: 'status',
    amount: 'amount',
    allocation: { site: allocationSite, sql: createTicket }
  }
};
let container, catalog;
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const sql = (statement, user = 'postgres') =>
  docker(
    'exec',
    container,
    'psql',
    '-XAtqw',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    user,
    '-d',
    'postgres',
    '-c',
    statement
  );
before(async () => {
  container = docker(
    'run',
    '--rm',
    '-d',
    '--network=none',
    '-e',
    'POSTGRES_PASSWORD=' + randomBytes(20).toString('hex'),
    image
  );
  for (let i = 0; ; i++) {
    try {
      if (docker('exec', container, 'cat', '/proc/1/comm') === 'postgres' && sql('SELECT 1') === '1') break;
    } catch (error) {
      if (i === 100) throw error;
    }
    if (i === 100) throw Error('PostgreSQL startup timed out');
    await delay(100);
  }
  assert.equal(sql("SELECT current_setting('server_version_num')::int / 10000"), '18');
  sql(`CREATE TABLE public.tickets (
       number bigint GENERATED ALWAYS AS IDENTITY (START WITH 9007199254740993) PRIMARY KEY,
       created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
       status text NOT NULL, amount bigint NOT NULL);
     CREATE TABLE public.ticket_attempts (attempt_key text PRIMARY KEY, number bigint UNIQUE REFERENCES public.tickets(number));
     CREATE TABLE public.ticket_entries (ticket_no bigint NOT NULL REFERENCES public.tickets(number), entry text NOT NULL);
     CREATE ROLE census_reader LOGIN;
     ALTER ROLE census_reader SET default_transaction_read_only = on;
     GRANT SELECT (number, created_at, status, amount) ON public.tickets TO census_reader;
     GRANT SELECT (attempt_key, number) ON public.ticket_attempts TO census_reader;
     GRANT SELECT (ticket_no, entry) ON public.ticket_entries TO census_reader;`);
  catalog = readSchema(sql).catalog;
});
after(() => {
  if (container) docker('stop', '-t', '1', container);
});

async function inspect(input = shared, live = catalog, extraSites = [], witnesses = []) {
  const { inspectReceiptSources } = await load('receipt-provenance.mjs');
  const sites = [];
  for (const { sql, site: location } of [input.persistedReceipt.allocation, ...extraSites]) {
    sites.push({ sql, location, actor: 'Tickets', ...(await sqlEffects(sql)) });
  }
  return inspectReceiptSources(input, live, { sites, witnesses });
}

test('a live identity, approved clock default and unconditional projections qualify', async () => {
  const plan = await inspect();
  assert.equal(plan.sites[0].generator.number, 'generated');
  assert.equal(plan.sites[0].generator.time, 'generated');
});

test('a filtered snapshot can agree with the receipt while hiding an unreferenced order', async () => {
  const { receiptSnapshot, samePopulation } = await load('persisted-receipt.mjs');
  const { checkSnapshot } = await load('receipt-provenance.mjs');
  sql(`BEGIN;
    INSERT INTO public.tickets(status,amount) VALUES ('issued',250),('unused',250);
    INSERT INTO public.ticket_attempts SELECT 'A', number FROM public.tickets WHERE status='issued';
    INSERT INTO public.ticket_entries SELECT number, 'line' FROM public.tickets WHERE status='issued';
    INSERT INTO public.ticket_entries SELECT number, 'line' FROM public.tickets WHERE status='issued';
    COMMIT`);
  try {
    const observed = sql(
      `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
      SELECT count(*) FROM public.ticket_attempts JOIN public.tickets USING (number);
      SELECT count(*) FROM public.tickets WHERE status='issued';
      SELECT count(*) FROM public.tickets;
      SELECT count(*) FROM public.ticket_entries;
      COMMIT`,
      'census_reader'
    );
    assert.deepEqual(observed.split('\n'), ['1', '1', '2', '2']);
    const snapshot = (input) =>
      receiptSnapshot((statement) => sql(statement, 'census_reader'), input, 'membership', 'after');
    const gaps = [];
    const complete = checkSnapshot(snapshot(shared), 'membership', 'after', await inspect(), (s) =>
      gaps.push(s)
    );
    assert.deepEqual(gaps, []);
    assert.equal(
      samePopulation(complete, {
        ...complete,
        [tickets]: complete[tickets].filter((r) => r.status === 'issued')
      }),
      false
    );
    assert.equal(samePopulation(complete, { ...complete, [entries]: complete[entries].slice(0, 1) }), false);
    assert.equal(
      samePopulation(complete, { ...complete, [tickets]: [...complete[tickets]].reverse() }),
      true
    );
    const partial = structuredClone(shared);
    partial.observations[tickets] += " WHERE status='issued'";
    partial.persistedReceipt.census = {
      [tickets]: { sql: 'SELECT number::text AS number FROM public.tickets', keys: ['number'] }
    };
    const partialRows = snapshot(partial);
    const partialPlan = await inspect(partial);
    const violations = [];
    const incomplete = checkSnapshot(partialRows, 'membership', 'after', partialPlan, (s) => gaps.push(s), {
      expectedState: { ...complete, [tickets]: complete[tickets].filter((r) => r.status === 'issued') },
      violation: (s) => violations.push(s)
    });
    assert.ok(gaps.some((s) => /census/i.test(s)));
    assert.ok(
      violations.some((s) => /census|surplus|population|cardinality/i.test(s)),
      'the full primary-key inventory independently proves the surplus ticket'
    );
    assert.equal(Object.hasOwn(incomplete, tickets), false);
    assert.equal(incomplete[entries].length, 2, 'independently proven child rows survive the census gap');
    const matchingCount = [];
    checkSnapshot(partialRows, 'membership', 'after', partialPlan, (s) => matchingCount.push(s), {
      expectedState: complete,
      violation: (s) => assert.fail('Unexpected violation for two known keys: ' + s)
    });
    assert.ok(matchingCount.some((s) => /census/i.test(s)));
  } finally {
    sql('TRUNCATE public.ticket_entries, public.ticket_attempts, public.tickets RESTART IDENTITY');
  }
});

test('the bound source must establish complete order and child membership', async () => {
  for (const [table, statement] of [
    [tickets, allTickets + " WHERE status='issued'"],
    [entries, 'SELECT DISTINCT ticket_no, entry FROM public.ticket_entries'],
    [tickets, allTickets + ' LIMIT 1']
  ]) {
    const input = structuredClone(shared);
    input.observations[table] = statement;
    await assert.rejects(
      inspect(input),
      /census|inventor|unconditional|membership|projection|observer|incomplete/i,
      statement
    );
  }
});

test('a filtered detail projection needs a complete inventory using a proven key', async () => {
  const input = structuredClone(shared);
  input.observations[tickets] += " WHERE status='issued'";
  input.persistedReceipt.census = {
    [tickets]: { sql: 'SELECT number::text AS number FROM public.tickets', keys: ['number'] }
  };
  const plan = await inspect(input);
  assert.deepEqual(plan.census[tickets], ['number']);
  for (const census of [
    { sql: "SELECT number::text AS number FROM public.tickets WHERE status='issued'", keys: ['number'] },
    { sql: 'SELECT status FROM public.tickets', keys: ['status'] }
  ]) {
    input.persistedReceipt.census[tickets] = census;
    await assert.rejects(inspect(input), /census|inventor|unconditional|unique|key|projection/i);
  }
});

test('row-level security can make an unconditional census incomplete under the observer role', async () => {
  sql(
    "INSERT INTO public.tickets(status,amount) VALUES ('issued',250); ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY"
  );
  try {
    assert.equal(sql('SELECT count(*) FROM public.tickets'), '1');
    assert.equal(sql('SELECT count(*) FROM public.tickets', 'census_reader'), '0');
    await assert.rejects(
      inspect(shared, readSchema(sql).catalog),
      /rls|row.level|census|inventory|unrestricted|unsupported|coverage/i
    );
  } finally {
    sql(
      'ALTER TABLE public.tickets DISABLE ROW LEVEL SECURITY; TRUNCATE public.ticket_entries, public.ticket_attempts, public.tickets RESTART IDENTITY'
    );
  }
});

test('only canonical PostgreSQL int8 text is admissible in a portable snapshot', async () => {
  const { checkSnapshot } = await load('receipt-provenance.mjs');
  const { receiptSnapshot } = await load('persisted-receipt.mjs');
  const plan = await inspect();
  const sample = receiptSnapshot((statement) => sql(statement, 'census_reader'), shared, 'bounds', 'after');
  const bounds = sql(`SELECT '-9223372036854775808'::bigint::text, '9223372036854775807'::bigint::text,
    '-0'::bigint::text, pg_input_is_valid('-9223372036854775809','bigint'), pg_input_is_valid('9223372036854775808','bigint')`);
  assert.equal(bounds, '-9223372036854775808|9223372036854775807|0|f|f');
  for (const [value, valid] of [
    ['-9223372036854775808', true],
    ['9223372036854775807', true],
    ['0', true],
    ['-9223372036854775809', false],
    ['9223372036854775808', false],
    ['-0', false],
    ['07', false]
  ]) {
    const { digest, ...facts } = structuredClone(sample);
    facts.tables[attempts] = [{ attempt_key: 'A', number: value }];
    const gaps = [];
    const checked = checkSnapshot(
      { ...facts, digest: canonicalDigest(facts) },
      'bounds',
      'after',
      plan,
      (g) => gaps.push(g)
    );
    assert.equal(Object.hasOwn(checked, attempts), valid, value);
    assert.equal(gaps.length === 0, valid, value);
  }
});

test('an uncharacterized enabled trigger leaves order provenance incomplete', async () => {
  sql(
    'CREATE TRIGGER suppress_unchanged BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION pg_catalog.suppress_redundant_updates_trigger()'
  );
  try {
    const observed = readSchema(sql).catalog;
    assert.ok(observed.triggers.some((t) => t.relation === tickets && t.name === 'suppress_unchanged'));
    await assert.rejects(inspect(shared, observed), /trigger/i);
  } finally {
    sql('DROP TRIGGER suppress_unchanged ON public.tickets');
  }
});

test('a foreign-key cascade can change a generated timestamp after the allocating statement returns', async () => {
  const { checkGeneration } = await load('receipt-provenance.mjs');
  const parent = 'public.issue_slots';
  const constraint = 'ticket_issue_slot';
  sql(`CREATE TABLE public.issue_slots (slot timestamptz PRIMARY KEY);
       ALTER TABLE public.tickets ADD CONSTRAINT ticket_issue_slot FOREIGN KEY (created_at)
         REFERENCES public.issue_slots(slot) ON UPDATE CASCADE`);
  try {
    const live = readSchema(sql).catalog;
    assert.ok(
      live.constraints.some((c) => c.name === constraint && c.definition.endsWith('ON UPDATE CASCADE'))
    );
    const allocation = { site: allocationSite, sql: createTicket.replace('number, created_at', 'number') };
    const correction = {
      site: 'tickets/repository.ts:16',
      sql: "UPDATE public.issue_slots SET slot='1998-01-01Z' RETURNING slot"
    };
    const observed = sql(`BEGIN; INSERT INTO public.issue_slots VALUES (CURRENT_TIMESTAMP);
      PREPARE issue(text, bigint) AS ${allocation.sql}; EXECUTE issue('issued', 250);
      ${correction.sql}; COMMIT;`).split('\n');
    const saved = JSON.parse(
      sql(
        'SELECT row_to_json(t) FROM (SELECT number::text, created_at FROM public.tickets) t',
        'census_reader'
      )
    );
    assert.equal(observed.length, 2);
    assert.equal(saved.number, observed[0]);
    assert.ok(saved.created_at.startsWith('1998-01-01'));
    const input = structuredClone(shared);
    input.persistedReceipt.allocation = allocation;
    const witness = {
      location: correction.site,
      actor: 'Tickets',
      owner: 'Tickets',
      table: tickets,
      action: 'update',
      path: [{ constraint, from: parent, to: tickets, action: 'c' }]
    };
    let plan;
    try {
      plan = await inspect(input, live, [correction], [witness]);
    } catch (error) {
      assert.match(error.message, /cascade|foreign.key|provenance|generated|indirect/i);
      return;
    }
    const events = [
      {
        locations: [allocation.site],
        sql: allocation.sql,
        command: 'INSERT',
        rowCount: 1,
        allocation: { number: observed[0] }
      },
      { locations: [correction.site], sql: correction.sql, command: 'UPDATE', rowCount: 1 }
    ];
    const gaps = [],
      violations = [];
    checkGeneration(
      events,
      plan,
      input.persistedReceipt,
      saved,
      true,
      (g) => gaps.push(g),
      (v) => violations.push(v)
    );
    assert.ok(gaps.length + violations.length > 0, 'the current timestamp was replaced before COMMIT');
  } finally {
    sql(
      'ALTER TABLE public.tickets DROP CONSTRAINT ticket_issue_slot; DROP TABLE public.issue_slots; TRUNCATE public.ticket_entries, public.ticket_attempts, public.tickets RESTART IDENTITY'
    );
  }
});

async function generationTrial(statement, update) {
  const { checkGeneration } = await load('receipt-provenance.mjs');
  const input = structuredClone(shared);
  input.persistedReceipt.allocation.sql = statement;
  const later = { site: 'tickets/repository.ts:16', sql: update };
  const plan = await inspect(input, catalog, update ? [later] : []);
  try {
    const output = sql(`BEGIN; PREPARE issue(text,bigint) AS ${statement};
      EXECUTE issue('issued',250); ${update ? update + ';' : ''} COMMIT;`).split('\n');
    const [number, createdAt] = output[0].split('|');
    const events = [
      {
        sql: statement,
        locations: [allocationSite],
        command: 'INSERT',
        rowCount: 1,
        allocation: { number, createdAt }
      }
    ];
    if (update)
      events.push({ sql: update, locations: [later.site], command: 'UPDATE', rowCount: output.length - 1 });
    const saved = JSON.parse(
      sql(
        'SELECT row_to_json(t) FROM (SELECT number::text, created_at FROM public.tickets) t',
        'census_reader'
      )
    );
    const gaps = [],
      violations = [];
    checkGeneration(
      events,
      plan,
      input.persistedReceipt,
      saved,
      true,
      (g) => gaps.push(g),
      (v) => violations.push(v)
    );
    return { saved, number, gaps, violations };
  } finally {
    sql('TRUNCATE public.ticket_entries, public.ticket_attempts, public.tickets RESTART IDENTITY');
  }
}

test('omitted and explicit DEFAULTs and approved clock expressions establish the real generated fields', async () => {
  const inputs = [
    createTicket,
    'INSERT INTO public.tickets (number, created_at, status, amount) VALUES (DEFAULT, DEFAULT, $1, $2) RETURNING number, created_at',
    'INSERT INTO public.tickets (status, amount, created_at) VALUES ($1, $2, CURRENT_TIMESTAMP) RETURNING number, created_at'
  ];
  for (const statement of inputs) {
    const actual = await generationTrial(statement);
    assert.equal(actual.saved.number, '9007199254740993');
    assert.deepEqual(actual.gaps, [], statement);
    assert.deepEqual(actual.violations, [], statement);
  }
});

test('a real substitution or later overwrite fails even though the public and persisted order agree', async () => {
  const manual = [
    "INSERT INTO public.tickets (status, amount, created_at) VALUES ($1, $2, '1998-01-01Z') RETURNING number, created_at",
    'INSERT INTO public.tickets (status, amount, number) OVERRIDING SYSTEM VALUE VALUES ($1, $2, 17) RETURNING number, created_at'
  ];
  for (const statement of manual) {
    const result = await generationTrial(statement);
    assert.equal(result.number, result.saved.number);
    assert.deepEqual(result.gaps, []);
    assert.ok(
      result.violations.some((v) => /substitut/i.test(v)),
      statement
    );
  }
  const overwrite = await generationTrial(
    createTicket,
    "UPDATE public.tickets SET created_at='1998-01-01Z' RETURNING number"
  );
  assert.ok(overwrite.saved.created_at.startsWith('1998-01-01'));
  assert.ok(overwrite.violations.some((v) => /overwrit/i.test(v)));
  const noRows = await generationTrial(
    createTicket,
    "UPDATE public.tickets SET created_at='1998-01-01Z' WHERE number=17 RETURNING number"
  );
  assert.deepEqual(noRows.violations, []);
});

test('PostgreSQL may ignore an identity override value and generate the original sequence value', async () => {
  const statements = [
    'INSERT INTO public.tickets (status, amount, number) OVERRIDING USER VALUE VALUES ($1, $2, 17) RETURNING number, created_at',
    'INSERT INTO public.tickets (status, amount, number) OVERRIDING SYSTEM VALUE VALUES ($1, $2, DEFAULT) RETURNING number, created_at'
  ];
  for (const statement of statements) {
    const result = await generationTrial(statement);
    assert.equal(result.number, '9007199254740993');
    assert.equal(result.number, result.saved.number);
    assert.deepEqual(result.violations, [], 'PostgreSQL used the sequence; substitution was not observed');
  }
});

test('an uncharacterized clock expression leaves provenance incomplete even if its value is persisted', async () => {
  const statement =
    'INSERT INTO public.tickets (status, amount, created_at) VALUES ($1, $2, statement_timestamp()) RETURNING number, created_at';
  const result = await generationTrial(statement);
  assert.equal(result.saved.number, result.number);
  assert.ok(result.gaps.some((v) => /provenance/i.test(v)));
  assert.deepEqual(result.violations, []);
});

test('keyed receipts keep bigint and microseconds from the saved row even when the observer uses a different time zone', async () => {
  const { orderResolver, receiptMatches, receiptSnapshot } = await load('persisted-receipt.mjs');
  const { checkSnapshot } = await load('receipt-provenance.mjs');
  const input = {
    ...shared,
    branches: [
      { id: 'one', arguments: ['полка-A'] },
      { id: 'two', arguments: ['полка-B'] }
    ],
    persistedReceipt: { ...shared.persistedReceipt, keyEncoding: 'sha256-utf8-hex' }
  };
  sql(`BEGIN;
    WITH first AS (
      INSERT INTO public.tickets(created_at,status,amount)
      VALUES ('2026-03-01 03:00:00.123456+03','issued',9007199254740995) RETURNING number
    ) INSERT INTO public.ticket_attempts SELECT encode(sha256(convert_to('полка-A','UTF8')),'hex'), number FROM first;
    WITH second AS (
      INSERT INTO public.tickets(created_at,status,amount)
      VALUES ('2026-03-01 03:00:00.123457+03','issued',9007199254740995) RETURNING number
    ) INSERT INTO public.ticket_attempts SELECT encode(sha256(convert_to('полка-B','UTF8')),'hex'), number FROM second;
    COMMIT`);
  try {
    const calls = [];
    const observed = receiptSnapshot(
      (statement) => {
        calls.push(statement);
        return sql("SET TIME ZONE 'Europe/Moscow'; " + statement, 'census_reader');
      },
      input,
      'independent-test',
      'after'
    );
    assert.equal(calls.length, 1, 'all tables must be read in one PostgreSQL statement snapshot');
    const gaps = [],
      violations = [];
    const plan = await inspect(input);
    const reliable = checkSnapshot(observed, 'independent-test', 'after', plan, (g) => gaps.push(g));
    const { resolve: bind } = orderResolver(
      input,
      reliable,
      (g) => gaps.push(g),
      (v) => violations.push(v)
    );
    const field = (name, encoding) => ({ $order: 'one', field: name, as: encoding });
    const expected = bind({
      no: field('number', 'text'),
      at: field('createdAt', 'exact'),
      amount: field('amount', 'text')
    });
    const first = { no: '9007199254740993', at: '2026-03-01T00:00:00.123456Z', amount: '9007199254740995' };
    assert.ok(receiptMatches(first, expected), 'same instant expressed in UTC must match all six digits');
    assert.ok(receiptMatches({ ...first, at: '2026-03-01T05:30:00.123456+05:30' }, expected));
    assert.equal(
      receiptMatches({ ...first, at: '2026-02-29T00:00:00.123456Z' }, expected),
      false,
      '2026 is not a leap year; a malformed public timestamp cannot match the saved instant'
    );
    assert.equal(receiptMatches({ ...first, at: '2026-03-01T00:00:00.123457Z' }, expected), false);
    assert.equal(receiptMatches({ ...first, no: '9007199254740994' }, expected), false);
    assert.equal(receiptMatches({ ...first, amount: '9007199254740996' }, expected), false);
    assert.ok(receiptMatches('2026-03-01T00:00:00.123Z', bind(field('createdAt', 'utc-ms'))));
    assert.equal(
      receiptMatches('2026-03-01T05:30:00+05:30', '2026-03-01T00:00:00Z'),
      false,
      'ordinary literal strings keep exact equality'
    );
    assert.deepEqual(gaps, []);
    assert.deepEqual(violations, []);
    for (const badProjection of [
      allTickets.replace('number::text AS number', 'number'),
      allTickets.replace(', created_at', '')
    ]) {
      const source = structuredClone(input);
      source.observations[tickets] = badProjection;
      const partial = receiptSnapshot(
        (statement) => sql(statement, 'census_reader'),
        source,
        'independent-test',
        'after'
      );
      const missing = [];
      const checked = checkSnapshot(partial, 'independent-test', 'after', plan, (reason) =>
        missing.push(reason)
      );
      assert.equal(Object.hasOwn(checked, tickets), false);
      assert.ok(missing.some((s) => /lossless|column|incomplete/i.test(s)));
      assert.equal(checked[attempts].length, 2);
    }
  } finally {
    sql('TRUNCATE public.ticket_entries, public.ticket_attempts, public.tickets RESTART IDENTITY');
  }
});
