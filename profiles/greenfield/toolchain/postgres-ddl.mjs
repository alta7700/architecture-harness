import { parse } from 'libpg-query';
import { qualifiedName } from './postgres-schema.mjs';

const types = new Set(
  (
    'int2 int4 int8 numeric float4 float8 bool text varchar bpchar bytea date time timetz ' +
    'timestamp timestamptz uuid json jsonb'
  ).split(' ')
);
const checkOperators = new Set(['=', '<>', '<', '<=', '>', '>=']);

function fields(node, allowed) {
  const keys = new Set(allowed.split(' ').concat('location'));
  const unknown = Object.keys(node).find((key) => !keys.has(key));
  if (unknown) throw Error('Unsupported PostgreSQL DDL field ' + unknown);
}
function name(value) {
  if (typeof value !== 'string' || !/^[a-z_][a-z0-9_]{0,62}$/.test(value))
    throw Error('Unsupported SQL identifier');
  return value;
}
function strings(nodes) {
  if (!Array.isArray(nodes)) throw Error('Expected identifiers');
  return nodes.map((entry) => name(entry.String?.sval));
}
function relation(ref) {
  fields(ref, 'schemaname relname inh relpersistence');
  const schema = name(ref.schemaname ?? 'public');
  if (ref.relpersistence !== 'p' || schema.startsWith('pg_') || schema === 'information_schema')
    throw Error('Expected a permanent application table');
  return qualifiedName(schema + '.' + name(ref.relname));
}
function literal(expr) {
  if (!expr?.A_Const) throw Error('Expected a literal PostgreSQL value');
  fields(expr.A_Const, 'ival fval boolval sval isnull');
  return expr.A_Const;
}
function expression(expr) {
  if (expr?.A_Const) return literal(expr);
  if (expr?.ColumnRef) {
    fields(expr.ColumnRef, 'fields');
    if (strings(expr.ColumnRef.fields).length === 1) return;
  }
  if (expr?.A_Expr) {
    const op = expr.A_Expr;
    fields(op, 'kind name lexpr rexpr');
    if (op.kind !== 'AEXPR_OP' || op.name?.length !== 1 || !checkOperators.has(op.name[0].String?.sval))
      throw Error('Unsupported CHECK operator');
    expression(op.lexpr);
    expression(op.rexpr);
    return;
  }
  if (expr?.BoolExpr) {
    fields(expr.BoolExpr, 'boolop args');
    if (!['AND_EXPR', 'OR_EXPR', 'NOT_EXPR'].includes(expr.BoolExpr.boolop))
      throw Error('Unsupported boolean expression');
    expr.BoolExpr.args.forEach(expression);
    return;
  }
  if (expr?.NullTest) {
    fields(expr.NullTest, 'arg nulltesttype');
    if (!['IS_NULL', 'IS_NOT_NULL'].includes(expr.NullTest.nulltesttype))
      throw Error('Unsupported null test');
    return expression(expr.NullTest.arg);
  }
  throw Error('Unsupported PostgreSQL CHECK expression');
}
function constraint(c) {
  const allowed = {
    CONSTR_NULL: '',
    CONSTR_NOTNULL: '',
    CONSTR_DEFAULT: 'raw_expr',
    CONSTR_CHECK: 'raw_expr',
    CONSTR_IDENTITY: 'generated_when',
    CONSTR_PRIMARY: 'keys',
    CONSTR_UNIQUE: 'keys',
    CONSTR_FOREIGN: 'pktable pk_attrs fk_attrs fk_matchtype fk_upd_action fk_del_action'
  };
  if (!c || !Object.hasOwn(allowed, c.contype)) throw Error('Unsupported PostgreSQL constraint');
  fields(c, 'contype conname initially_valid is_enforced ' + allowed[c.contype]);
  if (c.conname) name(c.conname);
  if (c.keys) strings(c.keys);
  if (c.contype === 'CONSTR_CHECK') expression(c.raw_expr);
  if (c.contype === 'CONSTR_DEFAULT') literal(c.raw_expr);
  if (c.contype === 'CONSTR_IDENTITY' && !['a', 'd'].includes(c.generated_when))
    throw Error('Unsupported identity');
  if (c.contype === 'CONSTR_FOREIGN') {
    relation(c.pktable);
    if (c.pk_attrs) strings(c.pk_attrs);
    if (c.fk_attrs) strings(c.fk_attrs);
    if (!['a', 'r'].includes(c.fk_upd_action) || !['a', 'r'].includes(c.fk_del_action))
      throw Error('Expected a non-cascading foreign key');
  }
}
function column(c) {
  fields(c, 'colname typeName is_local constraints');
  name(c.colname);
  fields(c.typeName, 'names typemod typmods');
  const names = strings(c.typeName.names);
  if (names.length === 2 && names[0] === 'pg_catalog') names.shift();
  if (names.length !== 1 || !types.has(names[0])) throw Error('Unsupported column type');
  for (const n of c.typeName.typmods ?? []) {
    if (!literal(n).ival) throw Error('Expected an integer type modifier');
  }
  for (const item of c.constraints ?? []) constraint(item.Constraint);
}

export async function additiveSql(sql, newTables = new Set(), existingTables = new Set()) {
  // The pinned runner slices SQL at line-oriented migration markers. Restrict its input to one up section.
  const markers = [...sql.matchAll(/^\s*--[\s-]*(up|down)\s+migration/gim)];
  if (
    markers.length &&
    (markers.length !== 1 || markers[0].index !== 0 || markers[0][1].toLowerCase() !== 'up')
  )
    throw Error('Expected one additive SQL migration section');
  const { stmts } = await parse(sql);
  if (!stmts.length) throw Error('Empty migration');
  for (const { stmt } of stmts) {
    if (stmt.CreateStmt) {
      const table = stmt.CreateStmt;
      fields(table, 'relation tableElts oncommit');
      const target = relation(table.relation);
      if (newTables.has(target) || existingTables.has(target) || table.oncommit !== 'ONCOMMIT_NOOP')
        throw Error('Expected a new ordinary table: ' + target);
      for (const item of table.tableElts ?? []) {
        if (item.ColumnDef) column(item.ColumnDef);
        else constraint(item.Constraint);
      }
      newTables.add(target);
    } else if (stmt.IndexStmt) {
      const index = stmt.IndexStmt;
      fields(index, 'idxname relation accessMethod indexParams unique');
      name(index.idxname);
      if (index.accessMethod !== 'btree' || !newTables.has(relation(index.relation)))
        throw Error('Expected a btree index on a newly added table');
      for (const item of index.indexParams) {
        fields(item.IndexElem, 'name ordering nulls_ordering');
        name(item.IndexElem.name);
      }
    } else throw Error('Unsupported additive migration statement: ' + Object.keys(stmt)[0]);
  }
  return newTables;
}
