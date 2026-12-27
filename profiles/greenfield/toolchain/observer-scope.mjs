import { parse } from 'libpg-query';
import { sqlEffects } from './sql-effects.mjs';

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
export async function observerScope(sql, schema, analyze) {
  const reads = new Set(),
    selected = new Map();
  function select(statement, outerCtes) {
    const node = statement?.SelectStmt;
    check(node, 'Expected one read-only SELECT');
    fields(node, ['targetList', 'fromClause', 'whereClause', 'op', 'limitOption', 'withClause']);
    check(node.op === 'SETOP_NONE', 'Unsupported observer set operation');
    const ctes = new Map(outerCtes);
    const local = new Set();
    if (node.withClause) {
      fields(node.withClause, ['ctes']);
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
        ctes.set(c.ctename, { cols, used: false });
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
        const cte = ctes.get(r.relname);
        cte.used = true;
        sources.set(alias, cte.cols);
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
          !(schema.rules ?? []).some((r) => r.relation === name),
        'Missing or unsupported observer base table: ' + name,
      );
      reads.add(name);
      if (!selected.has(name)) selected.set(name, new Set());
      sources.set(
        alias,
        schema.columns
          .filter((c) => c.relation === name)
          .map((c) => ({ table: name, name: c.name, type: columnType(c.type) })),
      );
    }
    function expression(value) {
      const [tag, v] = Object.entries(value ?? {})[0] ?? [];
      if (tag === 'TypeCast') {
        const names = v.typeName?.names?.map((n) => n.String?.sval);
        check(
          names?.length === 2 && names[0] === 'pg_catalog' && ['int2', 'int4', 'int8'].includes(names[1]) &&
            !v.typeName.arrayBounds &&
            !v.typeName.typmods &&
            expression(v.arg) === 'integer',
          'Unsupported observer cast',
        );
        return 'integer';
      }
      if (tag === 'ColumnRef') {
        const path = v.fields.map((f) => f.String?.sval);
        check(path.length === 1 || path.length === 2, 'Unsupported observer column');
        const groups = path.length === 1 ? [...sources.values()] : [sources.get(path[0]) ?? []];
        const matches = groups.flat().filter((c) => c.name === path.at(-1));
        check(
          matches.length === 1 && matches[0].type,
          'Ambiguous or unsupported observer column: ' + path.join('.'),
        );
        if (matches[0].table) selected.get(matches[0].table).add(matches[0].name);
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
          v.kind === 'AEXPR_OP' && v.name.length === 1 && ['=', '<>', '<', '<=', '>', '>=', '~'].includes(op),
          'Unsupported observer operator',
        );
        const left = expression(v.lexpr),
          right = expression(v.rexpr);
        const text = [left, right].every((t) => ['text', 'literal'].includes(t));
        check(text || (op !== '~' && left === right), 'Unresolved observer comparison types');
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
        const parts = v.funcname.map(n => n.String?.sval);
        check(parts.length === 1 || (parts.length === 2 && parts[0] === 'pg_catalog'), 'Unsupported observer function schema');
        const name = parts.at(-1);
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
    const outputs = (node.targetList ?? []).map(({ ResTarget: t }) => {
      fields(t, ['name', 'val']);
      return { name: t.name ?? t.val.ColumnRef?.fields.at(-1)?.String?.sval, type: expression(t.val) };
    });
    for (const name of local) check(ctes.get(name).used, 'Unreferenced observer CTE: ' + name);
    return outputs;
  }
  try {
    const { stmts } = await parse(sql);
    check(stmts.length === 1, 'Expected one read-only SELECT');
    select(stmts[0].stmt, new Map());
    check(reads.size, 'Observer has no identified local table');
    const columns = {};
    for (const [table, names] of selected) {
      columns[table] = [...names].sort();
    }
    if (analyze) await analyze(sql);
    return { effects: [], reads: [...reads].sort(), columns, gaps: [] };
  } catch (error) {
    // Historical SELECTs may use more SQL than the typed boolean/CTE subset.
    // Ask PostgreSQL to resolve their expressions with the reader's search path.
    // No new function or CTE is admitted through this compatibility path.
    if (analyze) {
      try {
        const { stmts } = await parse(sql);
        const legacy = await sqlEffects(sql);
        check(
          stmts.length === 1 &&
            stmts[0].stmt.SelectStmt &&
            !legacy.gaps.length &&
            !legacy.effects.length &&
            legacy.reads.length,
          error.message,
        );
        function readOnly(tree) {
          if (!tree || typeof tree !== 'object') return;
          for (const [k, v] of Object.entries(tree)) {
            check(
              ![
                'withClause',
                'lockingClause',
                'intoClause',
                'TypeCast',
                'CollateClause',
                'RangeFunction',
                'SQLValueFunction',
              ].includes(k),
              error.message,
            );
            if (k === 'A_Expr') check(v.name.length === 1, error.message);
            readOnly(v);
          }
        }
        readOnly(stmts[0].stmt);
        for (const table of new Set(legacy.reads)) {
          const r = schema.relations.find((r) => r.name === table);
          check(
            r?.relkind === 'r' &&
              !r.relrowsecurity &&
              !r.relispartition &&
              !schema.inheritance.some((i) => i.parent === table || i.child === table) &&
              !schema.rules.some((rule) => rule.relation === table),
            error.message,
          );
          check(
            schema.columns
              .filter((c) => c.relation === table)
              .every((c) => /^[a-z][a-z0-9 (),[\]]*$/.test(c.type)),
            error.message,
          );
        }
        await analyze(sql);
        return { ...legacy, reads: [...new Set(legacy.reads)].sort() };
      } catch {
        // Preserve the original unresolved input for the command diagnostic.
      }
    }
    return { effects: [], reads: [], gaps: [error.message] };
  }
}

// Resolve names and types without executing the observer or accepting extra SQL.
export function analyzeSelect(run, query) {
  const hex = Buffer.from('PREPARE harness_observe AS ' + query).toString('hex');
  run(
    "BEGIN READ ONLY; SET LOCAL search_path=pg_catalog; DO $$BEGIN EXECUTE convert_from(decode('" +
      hex +
      "','hex'),'UTF8'); END$$; DEALLOCATE harness_observe; ROLLBACK",
  );
}

export function readerGrants(selections, catalog) {
  const tables = new Map(),
    statements = new Set();
  for (const { selection, historical } of selections) {
    for (const table of selection.reads) {
      if (!tables.has(table)) tables.set(table, { all: false, columns: new Set() });
      const scope = tables.get(table);
      if (historical) scope.all = true;
      else for (const column of selection.columns[table]) scope.columns.add(column);
    }
  }
  const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
  for (const [table, scope] of tables) {
    const parts = table.split('.');
    statements.add('GRANT USAGE ON SCHEMA ' + quote(parts[0]) + ' TO probe_reader');
    if (!scope.all && !scope.columns.size) {
      const first = catalog.columns
        .filter((c) => c.relation === table)
        .sort((a, b) => a.position - b.position)[0];
      check(first, 'No column available for observer row count');
      scope.columns.add(first.name);
    }
    const columns = scope.all ? '' : ' (' + [...scope.columns].sort().map(quote).join(',') + ')';
    statements.add('GRANT SELECT' + columns + ' ON ' + parts.map(quote).join('.') + ' TO probe_reader');
  }
  return [...statements];
}
