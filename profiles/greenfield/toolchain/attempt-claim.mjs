import { parse } from 'libpg-query';

function requireFact(condition, message) {
  if (!condition) throw Error('Attempt claim: ' + message);
}
const only = (node, fields) =>
  node && Object.keys(node).every((key) => key === 'location' || fields.includes(key));
const relation = (r) => r && !r.catalogname && !r.alias && r.schemaname + '.' + r.relname;
const column = (v) => v?.ColumnRef?.fields?.length === 1 && v.ColumnRef.fields[0].String?.sval;
async function statement(sql) {
  const { stmts } = await parse(sql);
  requireFact(stmts.length === 1, 'expected one statement');
  return stmts[0].stmt;
}

export async function inspectClaim(shared, catalog) {
  const { recovery } = shared,
    { table, claim } = recovery;
  const target = catalog.relations.find((r) => r.name === table);
  requireFact(
    target?.relkind === 'r' &&
      target.access_method === 'heap' &&
      !target.relrowsecurity &&
      !target.relispartition &&
      !catalog.inheritance.some((r) => [r.parent, r.child].includes(table)),
    'unsupported target ' + table
  );
  requireFact(
    !catalog.triggers.some(
      (t) =>
        t.relation === table &&
        t.tgenabled !== 'D' &&
        !(t.tgisinternal && /^(")?RI_FKey_/.test(t.definition) && t.associated_constraint)
    ),
    'unclassified trigger on ' + table
  );
  requireFact(
    ![...catalog.rules, ...catalog.policies].some((r) => r.relation === table),
    'rule or policy on ' + table
  );
  const c = (await statement(claim.sql)).InsertStmt;
  requireFact(
    only(c, ['relation', 'cols', 'selectStmt', 'onConflictClause', 'override', 'returningClause']) &&
      relation(c.relation) === table &&
      c.override === 'OVERRIDING_NOT_SET' &&
      only(c.onConflictClause, ['action', 'infer']) &&
      c.onConflictClause.action === 'ONCONFLICT_NOTHING',
    'expected a bounded INSERT ON CONFLICT DO NOTHING'
  );
  const select = c.selectStmt?.SelectStmt;
  requireFact(
    only(select, ['valuesLists', 'limitOption', 'op']) && select.valuesLists?.length === 1,
    'expected one VALUES row'
  );
  const values = select.valuesLists[0].List.items;
  requireFact(
    c.cols?.length === values.length && c.cols.every((v) => only(v.ResTarget, ['name'])),
    'expected named target columns'
  );
  const supplied = new Map(c.cols.map((v, i) => [v.ResTarget.name, values[i]]));
  requireFact(
    supplied.size === values.length &&
      values.every((v) => v.ParamRef || v.A_Const || v.SQLValueFunction?.op === 'SVFOP_CURRENT_TIMESTAMP'),
    'unclassified claim value expression'
  );
  requireFact(
    supplied.get(claim.keyColumn)?.ParamRef?.number === claim.parameterIndex + 1,
    'key parameter differs from binding'
  );
  requireFact(
    !c.returningClause ||
      (only(c.returningClause, ['exprs']) &&
        c.returningClause.exprs.every((v) => column(v.ResTarget?.val))),
    'unclassified RETURNING expression'
  );
  const columns = catalog.columns.filter((r) => r.relation === table);
  const known = new Map(columns.map((r) => [r.name, r]));
  requireFact(
    known.get(claim.keyColumn)?.required && [...supplied.keys()].every((k) => known.has(k)),
    'unresolved or nullable attempt key'
  );
  for (const col of columns) {
    requireFact(
      /^(text|character varying(\(\d+\))?|smallint|integer|bigint|boolean|bytea|uuid|timestamp( with(out)? time zone)?)$/.test(
        col.type
      ) &&
        !col.generated &&
        !col.identity &&
        (!col.collation ||
          ['pg_catalog.default', 'pg_catalog.C', 'pg_catalog.POSIX'].includes(col.collation)),
      'unclassified column ' + col.name
    );
    if (!supplied.has(col.name) && col.default_expression !== null)
      requireFact(
        /^(NULL|true|false|-?\d+|CURRENT_TIMESTAMP|now\(\))$/.test(col.default_expression),
        'unclassified default on ' + col.name
      );
  }
  // readSchema rejects application routines, extensions, user-defined types and
  // operators. PostgreSQL deparses custom functions/operators with qualification.
  for (const k of catalog.constraints.filter((k) => k.relation === table)) {
    requireFact(
      ['p', 'u', 'f', 'n', 'c'].includes(k.type) && !k.condeferrable && k.convalidated && k.conenforced,
      'unclassified constraint ' + k.name
    );
    if (k.type === 'c') {
      const ast = (await statement('SELECT 1 WHERE ' + k.definition.replace(/^CHECK\s*/, ''))).SelectStmt;
      requireFact(simplePredicate(ast.whereClause, known), 'unclassified check ' + k.name);
    }
  }
  const inferred = c.onConflictClause.infer;
  if (inferred?.conname) {
    const k = catalog.constraints.find((k) => k.relation === table && k.name === inferred.conname);
    requireFact(
      only(inferred, ['conname']) &&
        ['p', 'u'].includes(k?.type) &&
        [`PRIMARY KEY (${claim.keyColumn})`, `UNIQUE (${claim.keyColumn})`].includes(k.definition),
      'different named constraint arbiter'
    );
  } else if (inferred) {
    const [part] = inferred.indexElems ?? [];
    requireFact(
      only(inferred, ['indexElems']) &&
        inferred.indexElems?.length === 1 &&
        only(part.IndexElem, ['name', 'ordering', 'nulls_ordering']) &&
        part.IndexElem.name === claim.keyColumn,
      'different explicit arbiter'
    );
  }
  const nullTests = [];
  let keyIndex = false;
  for (const idx of catalog.indexes.filter((r) => r.relation === table)) {
    // Deparsed expressions, predicates, non-default opclasses/collations, INCLUDE
    // and non-btree access methods fall outside the qualified subset.
    const m =
      /^CREATE (UNIQUE )?INDEX \w+ ON ([\w.]+) USING btree \(([a-z_][\w]*(?:, [a-z_][\w]*)*)\)( NULLS NOT DISTINCT)?$/.exec(
        idx.definition
      );
    requireFact(
      m && m[2] === table && idx.indisvalid && idx.indisready && idx.indislive,
      'unclassified index ' + idx.name
    );
    const keys = m[3].split(', ');
    requireFact(
      keys.every((k) => known.has(k)),
      'unresolved index column'
    );
    if (!m[1]) continue;
    if (keys.length === 1 && keys[0] === claim.keyColumn) {
      keyIndex = true;
      continue;
    }
    if (inferred) continue;
    requireFact(!m[4], 'additional NULLS NOT DISTINCT arbiter');
    const choices = keys
      .filter((k) => !known.get(k).required)
      .map((k) => {
        const v = supplied.get(k);
        if (v?.A_Const?.isnull || (!v && known.get(k).default_expression === null)) return 'null';
        return v?.ParamRef?.number ? v.ParamRef.number - 1 : undefined;
      });
    requireFact(
      choices.some((v) => v !== undefined),
      'additional possible arbiter ' + idx.name
    );
    nullTests.push(choices.filter((v) => v !== undefined));
  }
  requireFact(keyIndex, 'missing unique key ' + claim.keyColumn);
  const lookup = (await statement(shared.recoveryRead)).SelectStmt;
  const lock = lookup?.lockingClause?.[0]?.LockingClause,
    where = lookup?.whereClause?.A_Expr;
  const output = lookup?.targetList?.map((v) => v.ResTarget.name ?? column(v.ResTarget.val));
  requireFact(output && new Set(output).size === output.length, 'ambiguous lookup result fields');
  requireFact(
    only(lookup, ['targetList', 'fromClause', 'whereClause', 'lockingClause', 'limitOption', 'op']) &&
      lookup.fromClause?.length === 1 &&
      relation(lookup.fromClause[0].RangeVar) === table &&
      lookup.targetList.every((v) => column(v.ResTarget.val) && known.has(column(v.ResTarget.val))) &&
      lookup.targetList.some(
        (v) =>
          column(v.ResTarget.val) === claim.keyColumn &&
          (v.ResTarget.name ?? claim.keyColumn) === recovery.rowField
      ) &&
      lookup.lockingClause?.length === 1 &&
      lock.strength === 'LCS_FORUPDATE' &&
      lock.waitPolicy === 'LockWaitBlock' &&
      where?.kind === 'AEXPR_OP' &&
      where.name?.length === 1 &&
      where.name[0].String.sval === '=' &&
      column(where.lexpr) === claim.keyColumn &&
      where.rexpr?.ParamRef?.number === recovery.parameterIndex + 1,
    'unbound locking key lookup'
  );
  const required = recovery.terminalColumns;
  requireFact(
    Array.isArray(required) &&
      required.length &&
      new Set(required).size === required.length &&
      required.every((k) => known.has(k) && k !== claim.keyColumn),
    'missing protected terminal columns'
  );
  const terminal = required.map((name) => {
    const matches = lookup.targetList.filter((v) => column(v.ResTarget.val) === name);
    requireFact(matches.length === 1, 'locking lookup omits terminal column ' + name);
    return { column: name, field: matches[0].ResTarget.name ?? name, type: known.get(name).type };
  });
  return { nullTests, terminal };
}

function simplePredicate(node, columns) {
  if (!node) return false;
  if (column(node)) return columns.has(column(node));
  if (node.A_Const || node.ParamRef) return true;
  if (node.NullTest) return simplePredicate(node.NullTest.arg, columns);
  if (node.BoolExpr) return node.BoolExpr.args.every((v) => simplePredicate(v, columns));
  const expr = node.A_Expr;
  if (
    expr?.kind === 'AEXPR_OP' &&
    expr.name.length === 1 &&
    ['=', '<>', '>', '>=', '<', '<='].includes(expr.name[0].String?.sval)
  )
    return [expr.lexpr, expr.rexpr].every((v) => simplePredicate(v, columns));
  const cast = node.TypeCast;
  return (
    !!cast &&
    ['text', 'varchar', 'int4', 'int8', 'bool'].includes(
      cast.typeName.names
        .map((n) => n.String.sval)
        .join('.')
        .replace(/^pg_catalog\./, '')
    ) &&
    simplePredicate(cast.arg, columns)
  );
}

export async function pureRead(sql, catalog) {
  const s = (await statement(sql)).SelectStmt;
  if (!only(s, ['targetList', 'fromClause', 'whereClause', 'op', 'limitOption', 'lockingClause']))
    return false;
  const table = s.fromClause?.length === 1 && relation(s.fromClause[0].RangeVar);
  if (
    !table ||
    !catalog.relations.some((r) => r.name === table && r.relkind === 'r' && !r.relrowsecurity) ||
    catalog.rules.some((r) => r.relation === table) ||
    catalog.inheritance.some((r) => [r.parent, r.child].includes(table))
  )
    return false;
  const cols = new Set(catalog.columns.filter((r) => r.relation === table).map((r) => r.name));
  return (
    s.targetList.every((v) => cols.has(column(v.ResTarget.val))) &&
    (!s.whereClause || simplePredicate(s.whereClause, cols))
  );
}

export async function sharedLock(sql, table) {
  const s = (await statement(sql)).SelectStmt;
  return (
    s?.fromClause?.length === 1 &&
    relation(s.fromClause[0].RangeVar) === table &&
    s.lockingClause?.length === 1 &&
    s.lockingClause[0].LockingClause.strength === 'LCS_FORSHARE' &&
    s.lockingClause[0].LockingClause.waitPolicy === 'LockWaitBlock'
  );
}
