import { attemptKey } from './terminal-evidence.mjs';
import { isDeepStrictEqual as same } from 'node:util';
import { canonicalDigest, qualifiedName } from './postgres-schema.mjs';

const identifier = /^[a-z_][a-z0-9_]*$/;
const fields = ['number', 'createdAt', 'status', 'amount'];
const unknown = Symbol('unobserved value');
const exactInstant = Symbol('exact timestamp');
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const marker = (v) => record(v) && Object.hasOwn(v, '$order');
export function decimalInt8(value) {
  if (typeof value !== 'string' || value.length > 20 || !/^(?:0|-?[1-9]\d*)$/.test(value)) return false;
  const n = BigInt(value);
  return n >= -(1n << 63n) && n < 1n << 63n;
}
function requireFact(ok, reason) {
  if (!ok) throw Error('Invalid persisted receipt binding: ' + reason);
}
function leaves(value, visit) {
  if (marker(value)) visit(value);
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => leaves(v, visit));
}
export function validateReceiptBinding(shared) {
  const p = shared.persistedReceipt;
  if (!p) return;
  qualifiedName(p.table);
  const claim = shared.recovery?.claim;
  requireFact(claim && shared.recovery.terminalColumns.includes(p.reference), 'saved reference');
  requireFact(['identity', 'sha256-utf8-hex'].includes(p.keyEncoding ?? 'identity'), 'key encoding');
  requireFact(
    [p.reference, ...fields.map((f) => p[f])].every((v) => typeof v === 'string' && identifier.test(v)),
    'physical columns'
  );
  requireFact(
    new Set(fields.map((f) => p[f])).size === fields.length && p.table !== shared.recovery.table,
    'distinct order columns and tables'
  );
  requireFact(
    typeof p.allocation?.sql === 'string' && /:[1-9][0-9]*$/.test(p.allocation.site),
    'allocation site'
  );
  const successes = shared.branches.filter((b) => b.kind === 'success');
  const names = new Set(successes.map((b) => b.id));
  const keys = successes.map((b) => attemptKey(shared, b));
  requireFact(new Set(keys).size === keys.length, 'distinct success attempt keys');
  function template(result, state, subjects) {
    const ids = subjects.map((b) => b.id);
    function inspect(v) {
      requireFact(
        Object.keys(v).sort().join() === '$order,as,field' && ids.includes(v.$order) && names.has(v.$order),
        'unknown attempt reference'
      );
      const codecs = {
        number: ['text', 'safe-integer', 'exact'],
        createdAt: ['utc-ms', 'exact'],
        status: ['exact', 'text'],
        amount: ['text', 'safe-integer', 'exact']
      };
      requireFact(fields.includes(v.field) && codecs[v.field].includes(v.as), 'field encoding');
    }
    leaves(state, inspect);
    if (result !== undefined) {
      const expected = new Set();
      leaves(result, (v) => {
        inspect(v);
        expected.add(v.field);
      });
      requireFact(
        subjects.length ? fields.every((f) => expected.has(f)) : expected.size === 0,
        'public receipt fields'
      );
    }
    const orders = state[p.table],
      attempts = state[shared.recovery.table];
    requireFact(
      Array.isArray(orders) && orders.length === ids.length && Array.isArray(attempts),
      'expected order population'
    );
    for (const b of subjects) {
      const order = orders.filter((r) => r[p.number]?.$order === b.id && r[p.number].field === 'number');
      const saved = attempts.filter((r) => r[claim.keyColumn] === attemptKey(shared, b));
      requireFact(
        order.length === 1 &&
          saved.length === 1 &&
          saved[0][p.reference]?.$order === b.id &&
          saved[0][p.reference].field === 'number',
        'expected attempt-to-order association'
      );
      const row = order[0];
      requireFact(
        row[p.createdAt]?.$order === b.id &&
          row[p.createdAt].field === 'createdAt' &&
          row[p.createdAt].as === 'exact' &&
          typeof row[p.status] === 'string' &&
          row[p.status].length &&
          (Number.isSafeInteger(row[p.amount]) || decimalInt8(row[p.amount])),
        'expected generated time and literal business status/amount'
      );
    }
  }
  for (const b of shared.branches) {
    template(b.result, b.state, b.kind === 'success' ? [b] : []);
    if (Object.hasOwn(b, 'replayResult'))
      template(b.replayResult, b.state, b.kind === 'success' ? [b] : []);
  }
  for (const c of Object.values(shared.conflicts)) {
    const b = successes.find((b) => b.id === c.branch) ?? successes[0];
    for (const outcome of [c.commandFirst, c.contenderFirst])
      template(outcome.result, outcome.state, outcome.state[p.table]?.length ? [b] : []);
  }
  const pair = shared.compatibleReaders;
  requireFact(
    pair && pair.first !== pair.second && [pair.first, pair.second].every((id) => names.has(id)),
    'compatible reader schedules'
  );
  template(
    undefined,
    pair.state,
    [pair.first, pair.second].map((id) => successes.find((b) => b.id === id))
  );
}

// PostgreSQL sends up to six fractional digits and an explicit time zone.
// Preserve the residual microseconds after normalizing the offset.
export function receiptInstant(value) {
  if (typeof value !== 'string') return;
  const m = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d(?::?\d\d)?)$/.exec(value);
  if (!m) return;
  const local = new Date(m[1] + 'T' + m[2] + 'Z');
  if (!Number.isFinite(local.getTime()) || local.toISOString().slice(0, 19) !== m[1] + 'T' + m[2]) return;
  const fraction = (m[3] ?? '').padEnd(6, '0');
  const zone = m[4].length === 3 ? m[4] + ':00' : m[4];
  const millis = Date.parse(m[1] + 'T' + m[2] + '.' + fraction.slice(0, 3) + zone);
  if (!Number.isFinite(millis)) return;
  return new Date(millis).toISOString().slice(0, -1) + fraction.slice(3) + 'Z';
}
export function receiptValue(value, field, as) {
  if (field === 'createdAt') {
    const instant = receiptInstant(value);
    if (!instant) return;
    if (as === 'utc-ms') return instant.slice(0, -4) + 'Z';
    if (as === 'exact') return { [exactInstant]: instant };
  } else if (field === 'number' || field === 'amount') {
    if (!(Number.isSafeInteger(value) || decimalInt8(value))) return;
    if (as === 'safe-integer') return Number.isSafeInteger(Number(value)) ? Number(value) : undefined;
    if (as === 'text') return String(value);
    if (as === 'exact') return value;
  } else if (field === 'status' && typeof value === 'string') return value;
}
export function orderResolver(shared, snapshot, gap, violation) {
  const p = shared.persistedReceipt,
    recovery = shared.recovery;
  const cache = new Map(),
    assigned = new Map();
  function find(id) {
    if (cache.has(id)) return cache.get(id);
    const branch = shared.branches.find((b) => b.id === id);
    const key = attemptKey(shared, branch);
    const attempts = snapshot[recovery.table],
      orders = snapshot[p.table];
    if (!attempts || !orders) return;
    const saved = attempts.filter((v) => v[recovery.claim.keyColumn] === key);
    const found =
      saved.length === 1
        ? orders.filter((v) => v[p.number] != null && v[p.number] === saved[0][p.reference])
        : [];
    if (saved.length !== 1 || found.length !== 1) violation('Expected one persisted order for ' + id);
    const row = found[0];
    if (row && assigned.has(row[p.number]) && assigned.get(row[p.number]) !== id)
      violation('Distinct attempts resolved to the same order');
    if (row) assigned.set(row[p.number], id);
    cache.set(id, row);
    return row;
  }
  function resolve(v) {
    if (marker(v)) {
      const row = find(v.$order);
      if (!row) return unknown;
      if (row[p[v.field]] === null) {
        violation('Persisted order has a null '+v.field+' for '+v.$order);
        return unknown;
      }
      const out = receiptValue(row[p[v.field]], v.field, v.as);
      if (out === undefined) gap('Missing lossless ' + v.field + ' for ' + v.$order);
      return out ?? unknown;
    }
    if (Array.isArray(v)) return v.map(resolve);
    if (record(v)) return Object.fromEntries(Object.entries(v).map(([k, w]) => [k, resolve(w)]));
    return v;
  }
  return { find, resolve };
}
export function receiptMatches(actual, expected) {
  if (expected === unknown) return true;
  if (expected?.[exactInstant]) return receiptInstant(actual) === expected[exactInstant];
  if (Array.isArray(expected))
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((v, i) => receiptMatches(actual[i], v))
    );
  if (record(expected))
    return (
      record(actual) &&
      same(Object.keys(actual).sort(), Object.keys(expected).sort()) &&
      Object.keys(expected).every((k) => receiptMatches(actual[k], expected[k]))
    );
  return same(actual, expected);
}
export function samePopulation(actual, expected) {
  if (
    !record(actual) ||
    !record(expected) ||
    !same(Object.keys(actual).sort(), Object.keys(expected).sort())
  )
    return false;
  return Object.keys(expected).every((table) => {
    if (!Array.isArray(expected[table]) || !Array.isArray(actual[table])) return false;
    const remaining = [...actual[table]];
    for (const row of expected[table]) {
      const i = remaining.findIndex((v) => receiptMatches(v, row));
      if (i < 0) return false;
      remaining.splice(i, 1);
    }
    return remaining.length === 0;
  });
}
export function observationRows(observer, queries) {
  // All subqueries use one PostgreSQL statement snapshot and the observer role.
  const values = queries.map(({ sql }) => "(SELECT coalesce(json_agg(w),'[]'::json) FROM (" + sql + ') w)');
  const rows = JSON.parse(observer('SELECT json_build_array(' + values.join(',') + ')'));
  if (!Array.isArray(rows) || rows.length !== queries.length || !rows.every(Array.isArray))
    throw Error('Incomplete PostgreSQL observation');
  return rows;
}
export function receiptSnapshot(observer, shared, runId, stage) {
  const queries = [];
  for (const [table, sql] of Object.entries(shared.observations))
    queries.push({ table, sql, group: 'tables' });
  for (const [table, item] of Object.entries(shared.persistedReceipt.census ?? {}))
    queries.push({ table, sql: item.sql, group: 'census' });
  const rows = observationRows(observer, queries);
  const snap = { runId, stage, tables: {}, census: {} };
  queries.forEach(({ group, table }, i) => {
    snap[group][table] = rows[i];
  });
  return { ...snap, digest: canonicalDigest(snap) };
}
