import { parse } from 'libpg-query';

const identifier = /^[a-z_][a-z0-9_]*$/;
const integerTypes = new Set(['smallint', 'integer', 'bigint']);

// readSchema deparses types with search_path=pg_catalog. Domain and extension
// types stay qualified. Keep the same path when executing the unchanged query.
function columnType(type) {
  if (type === 'boolean') return 'boolean';
  if (integerTypes.has(type)) return 'integer';
  if (/^(text|character varying(\(\d+\))?)$/.test(type)) return 'text';
  return undefined;
}

function check(condition, reason) {
  if (!condition) throw Error(reason);
}

function fields(node, allowed) {
  for (const key of Object.keys(node))
    check(key === 'location' || allowed.includes(key), 'Unsupported observer clause: ' + key);
}

// The result is a scope for immutable observation SQL only. Never feed this
// grammar into production ownership analysis or use it to classify writes.
export async function observerScope(sql, schema) {
  const reads = new Set();
  function select(statement, outerCtes) {
    const node = statement?.SelectStmt;
    check(node, 'Expected one read-only SELECT');
    fields(node, ['targetList', 'fromClause', 'whereClause', 'op', 'limitOption', 'withClause']);
    check(node.op === 'SETOP_NONE', 'Unsupported observer set operation');
    const ctes = new Map(outerCtes);
    if (node.withClause) {
      fields(node.withClause, ['ctes']);
      const local = new Set();
      for (const { CommonTableExpr: c } of node.withClause.ctes) {
        fields(c, ['ctename', 'ctequery', 'ctematerialized']);
        check(
          identifier.test(c.ctename) && !ctes.has(c.ctename) && !local.has(c.ctename),
          'Shadowed observer CTE',
        );
        local.add(c.ctename);
        const cols = select(c.ctequery, ctes);
        check(
          cols.every(({ name }) => name) && new Set(cols.map((c) => c.name)).size === cols.length,
          'Ambiguous observer CTE output',
        );
        ctes.set(c.ctename, cols);
      }
    }
    const sources = new Map();
    for (const entry of node.fromClause ?? []) {
      const r = entry.RangeVar;
      check(r && !r.catalogname && identifier.test(r.relname), 'Unsupported observer relation');
      const alias = r.alias?.aliasname ?? r.relname;
      check(!r.alias?.colnames && !sources.has(alias), 'Ambiguous observer relation alias');
      if (!r.schemaname) {
        check(ctes.has(r.relname), 'Unresolved observer CTE: ' + r.relname);
        sources.set(alias, ctes.get(r.relname));
        continue;
      }
      check(identifier.test(r.schemaname), 'Unsupported observer schema');
      const name = r.schemaname + '.' + r.relname;
      const relation = schema?.relations?.find((r) => r.name === name);
      check(
        relation?.relkind === 'r' &&
          !relation.relrowsecurity &&
          !relation.relispartition &&
          !(schema.inheritance ?? []).some((i) => i.parent === name || i.child === name) &&
          !(schema.rules ?? []).some((r) => r.table === name),
        'Missing or unsupported observer base table: ' + name,
      );
      reads.add(name);
      sources.set(
        alias,
        schema.columns
          .filter((c) => c.relation === name)
          .map((c) => ({ name: c.name, type: columnType(c.type) })),
      );
    }
    function expression(value) {
      const [tag, v] = Object.entries(value ?? {})[0] ?? [];
      if (tag === 'ColumnRef') {
        const path = v.fields.map((f) => f.String?.sval);
        check(path.length === 1 || path.length === 2, 'Unsupported observer column');
        const groups = path.length === 1 ? [...sources.values()] : [sources.get(path[0]) ?? []];
        const matches = groups.flat().filter((c) => c.name === path.at(-1));
        check(
          matches.length === 1 && matches[0].type,
          'Ambiguous or unsupported observer column: ' + path.join('.'),
        );
        return matches[0].type;
      }
      if (tag === 'A_Const') {
        if (v.ival) return 'integer';
        if (v.sval) return 'literal';
        if (v.boolval) return 'boolean';
      }
      if (tag === 'A_Expr') {
        const op = v.name?.[0]?.String?.sval;
        check(
          v.kind === 'AEXPR_OP' && v.name.length === 1 && ['=', '~'].includes(op),
          'Unsupported observer operator',
        );
        const left = expression(v.lexpr),
          right = expression(v.rexpr);
        const text = [left, right].every((t) => ['text', 'literal'].includes(t));
        check(text || (op === '=' && left === right), 'Unresolved observer comparison types');
        return 'boolean';
      }
      if (tag === 'BoolExpr') {
        check(
          v.args.every((arg) => expression(arg) === 'boolean'),
          'Expected boolean observer predicate',
        );
        return 'boolean';
      }
      if (tag === 'FuncCall') {
        fields(v, ['funcname', 'args', 'agg_star', 'agg_filter', 'funcformat']);
        const name = v.funcname
          .map((n) => n.String?.sval)
          .join('.')
          .replace(/^pg_catalog\./, '');
        if (v.agg_filter) check(expression(v.agg_filter) === 'boolean', 'Expected boolean aggregate filter');
        const args = (v.args ?? []).map(expression);
        if (name === 'count' && (v.agg_star || args.length === 1)) return 'integer';
        check(['bool_or', 'bool_and'].includes(name), 'Unclassified observer function: ' + name);
        check(args.length === 1 && args[0] === 'boolean', 'Expected built-in boolean input to ' + name);
        return 'boolean';
      }
      if (tag === 'SubLink') {
        const cols = select(v.subselect, ctes);
        if (v.subLinkType === 'EXISTS_SUBLINK') return 'boolean';
        check(v.subLinkType === 'EXPR_SUBLINK' && cols.length === 1, 'Expected scalar observer subquery');
        return cols[0].type;
      }
      if (tag === 'CaseExpr') {
        fields(v, ['args', 'defresult']);
        const type = expression(v.defresult);
        for (const { CaseWhen: when } of v.args)
          check(
            expression(when.expr) === 'boolean' && expression(when.result) === type,
            'Unresolved observer CASE types',
          );
        return type;
      }
      throw Error('Unsupported observer expression: ' + tag);
    }
    if (node.whereClause)
      check(expression(node.whereClause) === 'boolean', 'Expected boolean observer filter');
    return (node.targetList ?? []).map(({ ResTarget: t }) => {
      fields(t, ['name', 'val']);
      return { name: t.name ?? t.val.ColumnRef?.fields.at(-1)?.String?.sval, type: expression(t.val) };
    });
  }
  try {
    const { stmts } = await parse(sql);
    check(stmts.length === 1, 'Expected one read-only SELECT');
    select(stmts[0].stmt, new Map());
    check(reads.size, 'Observer has no identified local table');
    return { effects: [], reads: [...reads].sort(), gaps: [] };
  } catch (error) {
    return { effects: [], reads: [], gaps: [error.message] };
  }
}
