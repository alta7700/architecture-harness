import { parse } from 'libpg-query';
import { isDeepStrictEqual as same } from 'node:util';
import { canonicalDigest } from './postgres-schema.mjs';
import { decimalInt8, receiptInstant } from './persisted-receipt.mjs';

const ints = ['smallint', 'integer', 'bigint'];
const relation = (r) => r && r.schemaname + '.' + r.relname;
const name = (ref) => ref?.ColumnRef?.fields?.length === 1 && ref.ColumnRef.fields[0].String?.sval;
function check(ok, reason) {
  if (!ok) throw Error('Unresolved persisted receipt: ' + reason);
}
async function statement(sql) {
  const { stmts } = await parse(sql);
  check(stmts.length === 1, 'single SQL statement required');
  return stmts[0].stmt;
}
function hasKey(catalog, table, keys) {
  return catalog.constraints.some(
    (v) =>
      v.relation === table &&
      !v.condeferrable &&
      v.convalidated &&
      v.conenforced &&
      ['p', 'u'].includes(v.type) &&
      ['PRIMARY KEY', 'UNIQUE'].some((kind) => v.definition === kind + ' (' + keys.join(', ') + ')')
  );
}
function col(catalog, table, column) {
  return catalog.columns.find((c) => c.relation === table && c.name === column);
}
// Use the attested catalog for both the live run and replay. PostgreSQL deparses
// these definitions with pg_catalog as the only schema on the search path.
async function constraintNode(row) {
  try {
    const alter = (await statement('ALTER TABLE receipt_source ADD ' + row.definition)).AlterTableStmt;
    return alter?.cmds?.[0]?.AlterTableCmd?.def?.Constraint;
  } catch {
    // An unsupported definition cannot supply evidence for this relationship.
    return undefined;
  }
}

function activeReferentialTriggers(catalog, fk, parent) {
  const active = catalog.triggers.filter(
    (t) =>
      t.tgisinternal &&
      t.constraint_relation === fk.relation &&
      t.associated_constraint === fk.name &&
      ['O', 'A'].includes(t.tgenabled)
  );
  // PostgreSQL creates one child check for INSERT and UPDATE and one parent
  // action for DELETE and UPDATE. tgtype includes the AFTER ROW flag.
  return [
    [fk.relation, 5, /^"RI_FKey_check_ins"\(\)$/],
    [fk.relation, 17, /^"RI_FKey_check_upd"\(\)$/],
    [parent, 9, /^"RI_FKey_(noaction|restrict|cascade|setnull|setdefault)_del"\(\)$/],
    [parent, 17, /^"RI_FKey_(noaction|restrict|cascade|setnull|setdefault)_upd"\(\)$/]
  ].every(([table, event, fn]) =>
    active.some((t) => t.relation === table && t.tgtype === event && fn.test(t.definition))
  );
}

async function hasReceiptReference(catalog, attempt, receipt) {
  const constraints = catalog.constraints.filter(
    (c) => c.relation === attempt && c.convalidated && c.conenforced
  );
  const nonNull = new Set();
  for (const row of constraints.filter((c) => c.type === 'n')) {
    const node = await constraintNode(row);
    const key = node?.keys?.[0]?.String?.sval;
    if (node?.contype === 'CONSTR_NOTNULL' && col(catalog, attempt, key)?.required) nonNull.add(key);
  }
  for (const row of constraints.filter((c) => c.type === 'f')) {
    const fk = await constraintNode(row);
    if (
      fk?.contype !== 'CONSTR_FOREIGN' ||
      relation(fk.pktable) !== receipt.table ||
      fk.fk_with_period ||
      fk.pk_with_period
    ) continue;
    const source = fk.fk_attrs.map((field) => field.String.sval);
    const matches = source.some(
      (key, i) => key === receipt.reference && fk.pk_attrs?.[i]?.String?.sval === receipt.number
    );
    if (!matches) continue;
    const mandatory =
      fk.fk_matchtype === 'f' ||
      (fk.fk_matchtype === 's' && source.every((key) => key === receipt.reference || nonNull.has(key)));
    if (mandatory && activeReferentialTriggers(catalog, row, receipt.table)) return true;
  }
  return false;
}
async function projection(sql, table, catalog, filtered) {
  const select = (await statement(sql)).SelectStmt;
  const source = select?.fromClause?.[0]?.RangeVar;
  check(
    select?.fromClause?.length === 1 &&
      relation(source) === table &&
      !source.alias &&
      Object.keys(select).every((k) =>
        [
          'targetList',
          'fromClause',
          'sortClause',
          'limitOption',
          'op',
          ...(filtered ? ['whereClause'] : [])
        ].includes(k)
      ) &&
      select.op === 'SETOP_NONE',
    'full base table inventory for ' + table
  );
  const names = [],
    types = {};
  for (const { ResTarget: t } of select.targetList) {
    const cast = t.val.TypeCast;
    const field = name(cast?.arg ?? t.val);
    const c = col(catalog, table, field);
    const ct = cast?.typeName;
    check(
      c && (!t.name || t.name === field) && !names.includes(field),
      'physical projected column in ' + table
    );
    check(
      /^(bigint|smallint|integer|text|character varying(\(\d+\))?|uuid|timestamp with time zone|timestamp without time zone|boolean|bytea)$/.test(
        c.type
      ),
      'observer type ' + c.type
    );
    if (cast)
      check(
        ints.includes(c.type) &&
          ['text', 'pg_catalog.text'].includes(ct?.names.map((p) => p.String?.sval).join('.')) &&
          !ct.typmods &&
          !ct.arrayBounds &&
          t.name === field,
        'lossless text projection of ' + field
      );
    check(c.type !== 'bigint' || cast, 'bigint requires a decimal text projection: ' + table + '.' + field);
    names.push(field);
    types[field] = c.type;
  }
  for (const { SortBy: s } of select.sortClause ?? [])
    check(names.includes(name(s.node)) && !s.useOp, 'observer ordering');
  // Filters may only compare projected columns with constants. The full census
  // below independently establishes membership even for this bounded subset.
  function predicate(v) {
    if (name(v)) return names.includes(name(v));
    if (v?.A_Const) return true;
    const e = v?.A_Expr;
    if (e)
      return (
        e.kind === 'AEXPR_OP' &&
        e.name.length === 1 &&
        ['=', '<>', '<', '>', '<=', '>='].includes(e.name[0].String?.sval) &&
        predicate(e.lexpr) &&
        predicate(e.rexpr)
      );
    return v?.BoolExpr?.args?.every(predicate) || (v?.NullTest && predicate(v.NullTest.arg));
  }
  check(!select.whereClause || predicate(select.whereClause), 'observer predicate');
  return { names, types };
}
function generation(insert, p, catalog) {
  check(
    insert && relation(insert.relation) === p.table && !insert.withClause && !insert.onConflictClause,
    'simple allocation INSERT'
  );
  const list = insert.selectStmt?.SelectStmt?.valuesLists;
  check(
    list?.length === 1 && insert.cols?.length === list[0].List.items.length,
    'single allocation VALUES row'
  );
  const args = new Map(insert.cols.map(({ ResTarget: t }, i) => [t.name, list[0].List.items[i]]));
  const n = col(catalog, p.table, p.number),
    t = col(catalog, p.table, p.createdAt);
  const nArg = args.get(p.number),
    tArg = args.get(p.createdAt);
  const temporalExpr = (e) =>
    e?.SQLValueFunction?.op === 'SVFOP_CURRENT_TIMESTAMP' ||
    (e?.FuncCall &&
      ['now', 'pg_catalog.now'].includes(e.FuncCall.funcname.map((s) => s.String.sval).join('.')) &&
      !e.FuncCall.args);
  const assignedNumber =
    !nArg ||
    !!nArg.SetToDefault ||
    (['a', 'd'].includes(n?.identity) && insert.override === 'OVERRIDING_USER_VALUE');
  const assignedTime = !tArg || !!tArg.SetToDefault;
  const nDefault =
    ['a', 'd'].includes(n?.identity) ||
    catalog.sequences.some(
      (s) =>
        s.owner_table === p.table &&
        s.owner_column === p.number &&
        n?.default_expression === "nextval('" + s.name + "'::regclass)"
    );
  const tDefault = ['CURRENT_TIMESTAMP', 'now()', 'pg_catalog.now()'].includes(t?.default_expression);
  const returned = (insert.returningClause?.exprs ?? []).map(({ ResTarget: r }) =>
    !r.name || r.name === name(r.val) ? name(r.val) : null
  );
  const supplied = (v) => !!v && (v.A_Const || v.ParamRef);
  return {
    returnsNumber: returned.includes(p.number),
    returnsTime: returned.includes(p.createdAt),
    number: assignedNumber && nDefault ? 'generated' : supplied(nArg) ? 'substituted' : 'unknown',
    time: supplied(tArg)
      ? 'substituted'
      : (assignedTime && tDefault) || temporalExpr(tArg)
        ? 'generated'
        : 'unknown'
  };
}
export async function inspectReceiptSources(shared, catalog, ownership) {
  const p = shared.persistedReceipt;
  const projections = {},
    census = {};
  for (const [table, sql] of Object.entries(shared.observations)) {
    const r = catalog.relations.find((v) => v.name === table);
    check(
      r?.relkind === 'r' &&
        !r.relrowsecurity &&
        !r.relispartition &&
        !catalog.inheritance.some((v) => v.parent === table || v.child === table) &&
        !catalog.rules.some((v) => v.relation === table),
      'unrestricted base relation ' + table
    );
    const extra = p.census?.[table];
    projections[table] = await projection(sql, table, catalog, !!extra);
    if (extra) {
      const censusProjection = await projection(extra.sql, table, catalog, false);
      check(
        Array.isArray(extra.keys) &&
          extra.keys.length &&
          same(extra.keys, censusProjection.names) &&
          extra.keys.every(
            (k) => projections[table].names.includes(k) && col(catalog, table, k)?.required
          ) &&
          hasKey(catalog, table, extra.keys),
        'unique complete census key on ' + table
      );
      census[table] = extra.keys;
    }
  }
  check(
    Object.keys(p.census ?? {}).every((k) => Object.hasOwn(projections, k)),
    'unknown census relation'
  );
  const a = shared.recovery.table;
  check(
    projections[a]?.names.includes(shared.recovery.claim.keyColumn) &&
      projections[a].names.includes(p.reference) &&
      [p.number, p.createdAt, p.status, p.amount].every((v) => projections[p.table]?.names.includes(v)),
    'projected attempt and order columns'
  );
  check(
    hasKey(catalog, p.table, [p.number]) &&
      hasKey(catalog, a, [shared.recovery.claim.keyColumn]) &&
      ints.includes(col(catalog, p.table, p.number)?.type) &&
      col(catalog, p.table, p.createdAt)?.type === 'timestamp with time zone' &&
      ints.includes(col(catalog, p.table, p.amount)?.type) &&
      /^(text|character varying)/.test(col(catalog, p.table, p.status)?.type) &&
      col(catalog, a, p.reference)?.type === col(catalog, p.table, p.number)?.type,
    'typed unique order and attempt'
  );
  check(await hasReceiptReference(catalog, a, p), 'attempt foreign key to order');
  check(
    !catalog.triggers.some(
      (t) =>
        t.tgenabled !== 'D' &&
        Object.hasOwn(projections, t.relation) &&
        !(t.tgisinternal && t.associated_constraint && /^("?)(RI_FKey_)/.test(t.definition))
    ),
    'uncharacterized trigger'
  );
  for (const fk of catalog.constraints.filter((c) => c.type === 'f' && c.relation === p.table)) {
    const keys = /^FOREIGN KEY \(([^)]+)\)/.exec(fk.definition)?.[1]?.split(', ');
    check(
      keys &&
        (!keys.some((k) => [p.number, p.createdAt].includes(k)) ||
          !/ON (UPDATE (CASCADE|SET NULL|SET DEFAULT)|DELETE SET (NULL|DEFAULT))/.test(fk.definition)),
      'uncharacterized cascading assignment to a generated column'
    );
  }
  const sites = [];
  for (const s of ownership.sites.filter((v) => v.effects.some((e) => e.table === p.table))) {
    const stmt = await statement(s.sql);
    let kind = 'unknown',
      generator;
    if (stmt.InsertStmt && relation(stmt.InsertStmt.relation) === p.table) {
      kind = 'insert';
      generator = generation(stmt.InsertStmt, p, catalog);
    } else if (
      stmt.UpdateStmt &&
      relation(stmt.UpdateStmt.relation) === p.table &&
      !stmt.UpdateStmt.withClause
    ) {
      kind = stmt.UpdateStmt.targetList.some(({ ResTarget: t }) => [p.number, p.createdAt].includes(t.name))
        ? 'overwrite'
        : 'other';
    }
    sites.push({ location: s.location, sql: s.sql, kind, generator });
  }
  check(
    sites.some(
      (s) => s.location === p.allocation.site && s.sql === p.allocation.sql && s.kind === 'insert'
    ),
    'allocation source site'
  );
  return { projections, census, sites, inventory: ownership.sites };
}
function lossless(value, type) {
  if (type === 'bigint') return decimalInt8(value);
  if (type === 'timestamp with time zone') return Boolean(receiptInstant(value));
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'smallint' || type === 'integer') {
    const limit = type === 'smallint' ? 32768 : 2147483648;
    return (
      (Number.isSafeInteger(value) || decimalInt8(value)) &&
      Number(value) >= -limit &&
      Number(value) < limit
    );
  }
  return typeof value === 'string';
}
export function checkSnapshot(snap, runId, stage, plan, gap, { expectedState, violation } = {}) {
  const { digest, ...facts } = snap ?? {};
  if (
    facts.runId !== runId ||
    facts.stage !== stage ||
    !facts.tables ||
    !facts.census ||
    digest !== canonicalDigest(facts)
  ) {
    gap('Missing attributed receipt snapshot for ' + stage);
    return {};
  }
  if (
    Object.keys(facts.tables).some((t) => !Object.hasOwn(plan.projections, t)) ||
    Object.keys(facts.census).some((t) => !Object.hasOwn(plan.census, t))
  )
    gap('Unbound snapshot projection');
  const reliable = {};
  for (const [table, { names, types }] of Object.entries(plan.projections)) {
    const rows = facts.tables[table];
    const completeRows = (list, columns, nullable) =>
      Array.isArray(list) &&
      list.every(
        (r) =>
          r &&
          same(Object.keys(r).sort(), [...columns].sort()) &&
          columns.every((n) => (nullable && r[n] === null) || lossless(r[n], types[n]))
      );
    const keys = plan.census[table];
    const whole = facts.census[table];
    const ids = (list) => list.map((r) => JSON.stringify(keys.map((k) => r[k]))).sort();
    const completeCensus =
      keys && completeRows(whole, keys, false) && new Set(ids(whole)).size === whole.length;
    if (completeCensus && expectedState?.[table] && whole.length !== expectedState[table].length)
      violation('Observed census has the wrong row count for ' + table);
    if (!completeRows(rows, names, true)) {
      gap('Missing lossless projected columns in ' + table);
      continue;
    }
    if (keys && (!completeCensus || !same(ids(whole), ids(rows)))) {
      gap('Incomplete row census for ' + table);
      continue;
    }
    reliable[table] = rows.map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [
          k,
          v !== null && types[k] === 'timestamp with time zone' ? receiptInstant(v) : v
        ])
      )
    );
  }
  return reliable;
}
export function checkGeneration(events, plan, p, row, expected, gap, violation) {
  let inserts = 0;
  for (const e of events) {
    const site = plan.sites.find((s) => s.sql === e.sql && e.locations.includes(s.location));
    if (!site) {
      if (
        ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(e.command) &&
        !plan.inventory.some((s) => s.sql === e.sql && e.locations.includes(s.location))
      )
        gap('Unattributed write before the committed observation');
      continue;
    }
    if (site.kind === 'overwrite' && e.rowCount > 0)
      violation('Database-generated order field overwritten');
    else if (site.kind === 'unknown' || (site.kind === 'overwrite' && !Number.isSafeInteger(e.rowCount)))
      gap('Unresolved write to generated order fields');
    if (site.kind !== 'insert') continue;
    if (e.command !== 'INSERT' || !Number.isSafeInteger(e.rowCount)) {
      gap('Incomplete allocating statement');
      continue;
    }
    if (e.rowCount === 0) continue;
    inserts += e.rowCount;
    if (site.generator.number === 'substituted' || site.generator.time === 'substituted')
      violation('Order INSERT substituted a generated field');
    if (
      [site.generator.number, site.generator.time].includes('unknown') ||
      site.location !== p.allocation.site ||
      site.sql !== p.allocation.sql
    )
      gap('Unresolved allocation provenance');
    if (!site.generator.returnsNumber || !decimalInt8(e.allocation?.number) || e.rowCount !== 1)
      gap('Missing allocated order identity');
    else if (row && String(row[p.number]) !== e.allocation.number)
      violation('Allocated order differs from saved attempt');
    if (site.generator.returnsTime && !receiptInstant(e.allocation?.createdAt))
      gap('Missing allocated timestamp');
    else if (
      row &&
      site.generator.returnsTime &&
      receiptInstant(row[p.createdAt]) !== receiptInstant(e.allocation.createdAt)
    )
      violation('Allocated timestamp differs from saved order');
  }
  if (expected && inserts !== 1) gap('Missing unique allocation in committed branch');
}

export function checkAllocationSchedule(trace, p, runId, schedule, gap) {
  const fact = trace.pair?.allocation;
  if (!fact || fact.order !== schedule || fact.events?.length !== 4) {
    gap('Missing allocation schedule ' + schedule);
    return;
  }
  const sides = schedule === 'AB' ? ['first', 'second'] : ['second', 'first'];
  for (const [i, side] of sides.entries()) {
    const events = trace[side]?.events ?? [];
    const alloc = events.filter(
      (e) =>
        e.runId === runId + '/' + side &&
        e.inCallback &&
        e.locations?.includes(p.allocation.site) &&
        e.sql === p.allocation.sql &&
        e.command === 'INSERT'
    );
    const begin = events.find((e) => e.command === 'BEGIN' && e.runId === runId + '/' + side);
    const barrier = trace.pair[side + 'Barrier'];
    for (const [j, stage] of ['before', 'after'].entries()) {
      const row = fact.events[2 * i + j],
        e = alloc[0];
      if (
        !row ||
        alloc.length !== 1 ||
        row.stage !== stage ||
        row.side !== side ||
        row.runId !== runId + '/' + side ||
        row.site !== p.allocation.site ||
        row.session !== begin?.session ||
        row.session !== e?.session ||
        row.session !== barrier?.session ||
        !e ||
        row.dispatch !== e.dispatch ||
        e.dispatch <= barrier?.dispatch ||
        !e.allocation?.number ||
        e.rowCount !== 1
      )
        gap('Missing bound ' + stage + ' allocation on ' + side + ' in ' + schedule);
    }
  }
}

export function terminalComparisons(fields, wire, saved) {
  const matches = {};
  if (!wire || !saved) return matches;
  for (const { column, type } of fields) {
    if (!Object.hasOwn(wire, column) || !Object.hasOwn(saved, column)) continue;
    const value = wire[column],
      expected = saved[column];
    if (value === null || expected === null) matches[column] = value === expected;
    else if (type === 'timestamp with time zone') {
      if (receiptInstant(value) && receiptInstant(expected))
        matches[column] = receiptInstant(value) === receiptInstant(expected);
    } else if (type === 'boolean') {
      if (typeof expected === 'boolean' && ['t', 'f'].includes(value))
        matches[column] = expected === (value === 't');
    } else if (
      typeof value === 'string' &&
      (typeof expected === 'string' || Number.isSafeInteger(expected))
    )
      matches[column] = value === String(expected);
  }
  return matches;
}
