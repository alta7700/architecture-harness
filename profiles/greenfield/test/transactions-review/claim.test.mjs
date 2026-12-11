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
const { inspectClaim } = await import(pathToFileURL(resolve(tools, 'attempt-claim.mjs')));
const { readSchema } = await import(pathToFileURL(resolve(tools, 'postgres-schema.mjs')));
const image = 'postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1';
const table = 'public.hold_attempts';
const lookup =
  'SELECT attempt_code AS recovered_key, phase FROM public.hold_attempts WHERE attempt_code = $1 FOR UPDATE';
const baseInsert = `INSERT INTO public.hold_attempts (attempt_code, source, device_digest, phase, opened_at)
  VALUES ($1, 'desk', $2, 'held', CURRENT_TIMESTAMP)`;
const claim = baseInsert + ' ON CONFLICT DO NOTHING';
const boundInsert = (
  value
) => `INSERT INTO public.hold_attempts (attempt_code, source, device_digest, phase, opened_at, ticket_no)
  VALUES ($1, 'desk', $2, 'held', CURRENT_TIMESTAMP, ${value}) ON CONFLICT DO NOTHING`;
const options = (sql, recoveryRead = lookup) => ({
  recovery: {
    table,
    argumentIndex: 0,
    parameterIndex: 0,
    rowField: 'recovered_key',
    terminalColumns: ['phase'],
    claim: { sql, keyColumn: 'attempt_code', parameterIndex: 0 }
  },
  recoveryRead
});
let container, catalog;

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const sql = (statement) =>
  docker('exec', container, 'psql', '-XAtqw', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-c', statement);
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
  sql(`
    CREATE TABLE public.clerks (clerk_no integer PRIMARY KEY);
    CREATE TABLE public.tickets (ticket_no bigint PRIMARY KEY, source text NOT NULL, UNIQUE (ticket_no, source));
    CREATE TABLE public.hold_attempts (
      attempt_code varchar(64) PRIMARY KEY,
      source text NOT NULL CHECK (source = 'desk' OR source = 'service'),
      device_digest bytea,
      clerk_no integer REFERENCES public.clerks(clerk_no),
      opened_at timestamptz NOT NULL,
      phase text NOT NULL CHECK (phase = 'held' OR phase = 'issued'),
      request_digest bytea,
      ticket_no bigint UNIQUE,
      FOREIGN KEY (ticket_no, source) REFERENCES public.tickets(ticket_no, source),
      CHECK ((source = 'desk' AND device_digest IS NOT NULL AND clerk_no IS NULL)
          OR (source = 'service' AND device_digest IS NULL AND clerk_no IS NOT NULL)),
      CHECK ((phase = 'held' AND ticket_no IS NULL AND request_digest IS NULL)
          OR (phase = 'issued' AND ticket_no IS NOT NULL AND request_digest IS NOT NULL))
    );`);
  catalog = readSchema(sql).catalog;
});
after(() => {
  if (container) docker('stop', '-t', '1', container);
});

test('a live attempt table with ordinary CHECKs and two foreign keys admits the omitted arbiter', async () => {
  const constraints = catalog.constraints.filter((k) => k.relation === table);
  assert.equal(constraints.filter((k) => k.type === 'c').length, 4);
  assert.equal(constraints.filter((k) => k.type === 'f').length, 2);
  assert.ok(catalog.triggers.some((t) => t.relation === table && t.tgisinternal));
  assert.deepEqual((await inspectClaim(options(claim), catalog)).nullTests, [['null']]);
  assert.deepEqual((await inspectClaim(options(boundInsert('NULL')), catalog)).nullTests, [['null']]);
  // Two distinct attempts can leave ticket_no unassigned. Replaying the first returns no insert.
  const receipts = sql(`BEGIN; PREPARE put(text, bytea) AS ${claim} RETURNING attempt_code;
    EXECUTE put('A','device'); EXECUTE put('B','device'); EXECUTE put('A','device');
    PREPARE read(text) AS ${lookup}; EXECUTE read('A'); ROLLBACK;`);
  assert.deepEqual(receipts.split('\n'), ['A', 'B', 'A|held']);
});

test('an explicit bound key can be selected by column or by its real primary-key constraint', async () => {
  for (const arbiter of ['(attempt_code)', 'ON CONSTRAINT hold_attempts_pkey']) {
    const statement = baseInsert + ' ON CONFLICT ' + arbiter + ' DO NOTHING';
    const receipt = sql(`BEGIN; PREPARE put(text, bytea) AS ${statement} RETURNING attempt_code;
      EXECUTE put('A','device'); EXECUTE put('A','device'); ROLLBACK;`);
    assert.equal(receipt, 'A', arbiter);
    assert.deepEqual((await inspectClaim(options(statement), catalog)).nullTests, [], arbiter);
  }
  for (const other of ['(ticket_no)', 'ON CONSTRAINT hold_attempts_ticket_no_key']) {
    await assert.rejects(
      inspectClaim(options(baseInsert + ' ON CONFLICT ' + other + ' DO NOTHING'), catalog),
      /arbiter/
    );
  }
});

test('a nullable unique parameter must be observed NULL to disambiguate an omitted target', async () => {
  assert.deepEqual((await inspectClaim(options(boundInsert('$3')), catalog)).nullTests, [[2]]);
  await assert.rejects(inspectClaim(options(boundInsert('41')), catalog), /arbiter/);
  const receipts = sql(`BEGIN;
    INSERT INTO public.tickets VALUES (41, 'desk');
    PREPARE issue(text, bigint) AS
      INSERT INTO public.hold_attempts (attempt_code, source, device_digest, phase, opened_at, ticket_no, request_digest)
      VALUES ($1, 'desk', 'device', 'issued', CURRENT_TIMESTAMP, $2, 'request') ON CONFLICT DO NOTHING RETURNING attempt_code;
    EXECUTE issue('existing', 41); EXECUTE issue('different', 41);
    SELECT count(*) FROM public.hold_attempts WHERE attempt_code='different'; ROLLBACK;`);
  assert.deepEqual(receipts.split('\n'), ['existing', '0']);
});

test('NULLS NOT DISTINCT makes a second nullable key a real conflict candidate', async () => {
  sql('CREATE UNIQUE INDEX hold_ticket_single_null ON public.hold_attempts (ticket_no) NULLS NOT DISTINCT');
  try {
    const changed = readSchema(sql).catalog;
    await assert.rejects(inspectClaim(options(claim), changed), /arbiter/);
    const receipts = sql(`BEGIN; PREPARE put(text, bytea) AS ${claim} RETURNING attempt_code;
      EXECUTE put('A','device'); EXECUTE put('B','device');
      SELECT count(*) FROM public.hold_attempts WHERE attempt_code='B'; ROLLBACK;`);
    assert.deepEqual(receipts.split('\n'), ['A', '0']);
  } finally {
    sql('DROP INDEX public.hold_ticket_single_null');
  }
});

test('unclassified SQL, key mapping and additional statements cannot qualify the claim', async () => {
  for (const statement of [
    claim + '; SELECT 1',
    claim.replace('VALUES ($1', 'VALUES ($3'),
    claim.replace('CURRENT_TIMESTAMP)', 'statement_timestamp())'),
    claim.replace('DO NOTHING', 'DO UPDATE SET phase = excluded.phase'),
    claim.replace('CURRENT_TIMESTAMP)', "CURRENT_TIMESTAMP), ($1, 'desk', $2, 'held', CURRENT_TIMESTAMP)")
  ])
    await assert.rejects(inspectClaim(options(statement), catalog), /Attempt claim:/, statement);
});

test('the locking lookup must return the uniquely bound key from the named row and parameter', async () => {
  for (const statement of [
    lookup.replace('= $1', '= $2'),
    lookup.replace('WHERE attempt_code', 'WHERE source'),
    lookup.replace('attempt_code AS recovered_key', 'source AS recovered_key'),
    lookup.replace(' AS recovered_key', ' AS other_key'),
    lookup.replace('FOR UPDATE', 'FOR SHARE'),
    lookup.replace(', phase', ', phase AS recovered_key')
  ])
    await assert.rejects(inspectClaim(options(claim, statement), catalog), /lookup/, statement);
});

test('a statement-level trigger can have an effect on an insert that returns zero rows', async () => {
  sql(`CREATE TABLE public.claim_audit (seen integer NOT NULL);
    CREATE FUNCTION public.count_claim() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN INSERT INTO public.claim_audit VALUES (1); RETURN NULL; END $$;
    CREATE TRIGGER count_claim_after AFTER INSERT ON public.hold_attempts FOR EACH STATEMENT EXECUTE FUNCTION public.count_claim();`);
  try {
    let observed;
    // The full schema receipt also rejects the custom function. Give the classifier
    // the same real snapshot so its own trigger exclusion is exercised independently.
    assert.throws(
      () =>
        readSchema((statement) => {
          const response = sql(statement);
          observed = JSON.parse(response);
          return response;
        }),
      /user routine/
    );
    await assert.rejects(inspectClaim(options(claim), observed), /trigger/);
    const receipts = sql(`BEGIN; PREPARE put(text, bytea) AS ${claim} RETURNING attempt_code;
      EXECUTE put('A','device'); EXECUTE put('A','device'); SELECT count(*) FROM public.claim_audit; ROLLBACK;`);
    assert.deepEqual(receipts.split('\n'), ['A', '2']);
  } finally {
    sql(
      'DROP TRIGGER count_claim_after ON public.hold_attempts; DROP FUNCTION public.count_claim(); DROP TABLE public.claim_audit'
    );
  }
});

test('an omitted sequence default advances even when the conflicting attempt inserts no row', async () => {
  sql('ALTER TABLE public.hold_attempts ADD COLUMN sequence_no bigserial');
  try {
    await assert.rejects(inspectClaim(options(claim), readSchema(sql).catalog), /default|sequence/);
    const receipts = sql(`BEGIN; PREPARE put(text, bytea) AS ${claim} RETURNING attempt_code;
      EXECUTE put('A','device'); EXECUTE put('A','device');
      SELECT last_value FROM public.hold_attempts_sequence_no_seq; ROLLBACK;`);
    assert.deepEqual(receipts.split('\n'), ['A', '2']);
  } finally {
    sql('ALTER TABLE public.hold_attempts DROP COLUMN sequence_no');
  }
});

test('a key-only locking lookup cannot establish the stored terminal outcome', async () => {
  await assert.rejects(inspectClaim(options(claim, lookup.replace(', phase', '')), catalog), /terminal/);
});

test('missing metadata is incomplete while separately observed recovery writes remain violations', async () => {
  const { attemptEvidence } = await import(pathToFileURL(resolve(tools, 'shared-proof.mjs')));
  const shared = options(claim),
    key = shared.recovery.claim;
  key.site = 'repo.ts:1';
  key.lookupSite = 'repo.ts:2';
  const base = { inCallback: true, session: 1, transaction: 1, isolation: 'read committed', rowCount: 1 };
  const begin = { ...base, command: 'BEGIN', inCallback: false };
  const insert = {
    ...base,
    command: 'INSERT',
    sql: claim,
    locations: [key.site],
    rowCount: 0,
    claim: { nullParameters: [], parameterMatches: true },
    completed: 2
  };
  const read = {
    ...base,
    command: 'SELECT',
    sql: lookup,
    locations: [key.lookupSite],
    dispatch: 3,
    recovery: { parameterMatches: true, rowMatches: true, rows: 1, terminal: { phase: true } }
  };
  async function evidence(events) {
    const gaps = [],
      findings = [];
    await attemptEvidence({
      events,
      branch: { id: 'saved' },
      expectedCount: 0,
      shared,
      claimPlan: { nullTests: [] },
      catalog,
      ownership: { sites: [] },
      gap: (x) => gaps.push(x),
      violation: (x) => findings.push(x)
    });
    return { gaps, findings };
  }
  const missing = await evidence([begin, { ...insert, isolation: undefined }, read]);
  assert.ok(missing.gaps.length);
  assert.deepEqual(missing.findings, []);
  const mixed = await evidence([
    begin,
    insert,
    { ...base, sql: 'UPDATE', command: 'UPDATE', locations: ['repo.ts:3'] }
  ]);
  assert.ok(mixed.gaps.length);
  assert.ok(mixed.findings.some((v) => v.includes('business write')));
});

test('all observed claims and write-capable reads retain their findings on incomplete recovery', async () => {
  const { attemptEvidence } = await import(pathToFileURL(resolve(tools, 'shared-proof.mjs')));
  const shared = options(claim),
    key = shared.recovery.claim;
  key.site = 'repo.ts:1';
  key.lookupSite = 'repo.ts:2';
  const base = { inCallback: true, session: 1, transaction: 1, isolation: 'read committed' };
  const insert = {
    ...base,
    sql: claim,
    command: 'INSERT',
    locations: [key.site],
    rowCount: 0,
    claim: { nullParameters: [], parameterMatches: true }
  };
  const site = {
    sql: 'WITH changed AS (UPDATE public.hold_attempts SET phase = phase RETURNING phase) SELECT phase FROM changed',
    location: 'repo.ts:5',
    effects: [{ action: 'update', table }]
  };
  const findings = [],
    gaps = [];
  await attemptEvidence({
    events: [
      { ...base, command: 'BEGIN' },
      insert,
      { ...insert, rowCount: 1, claim: { nullParameters: [], parameterMatches: false } },
      { ...base, sql: site.sql, command: 'SELECT', locations: [site.location] }
    ],
    branch: { id: 'replay' },
    expectedCount: 0,
    shared,
    claimPlan: { nullTests: [] },
    catalog,
    ownership: { sites: [site] },
    gap: (v) => gaps.push(v),
    violation: (v) => findings.push(v)
  });
  assert.ok(gaps.some((v) => v.includes('unique claim')));
  for (const part of ['claim row count', 'claim key', 'business write'])
    assert.ok(
      findings.some((v) => v.includes(part)),
      part
    );
});
