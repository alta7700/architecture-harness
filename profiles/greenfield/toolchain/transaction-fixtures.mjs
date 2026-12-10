import { isDeepStrictEqual } from 'node:util';
import { parse } from 'libpg-query';
import { analyzeSelect, observerScope } from './observer-scope.mjs';
import { sqlEffects } from './sql-effects.mjs';

function cleanLocations(value) {
  if (Array.isArray(value)) return value.map(cleanLocations);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'location')
      .map(([key, item]) => [key, cleanLocations(item)])
  );
}
async function statements(sql) {
  if (typeof sql !== 'string') throw Error('Missing fixture SQL');
  if (!sql.trim()) return [];
  return (await parse(sql)).stmts.map(({ stmt }) => cleanLocations(stmt));
}

const relationName = (node) => [node?.schemaname, node?.relname].join('.');
const qualified = /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/;
const roles = ['probe', 'probe_reader'];
const grantTypes = {
  OBJECT_SCHEMA: ['usage'],
  OBJECT_SEQUENCE: ['select', 'usage', 'update'],
  OBJECT_TABLE: ['select', 'insert', 'update', 'delete']
};

async function validateGrants(previous, next) {
  const before = await statements(previous);
  const after = await statements(next);
  // A broad old statement may be replaced with narrower explicit grants.
  // The actual ACL comparison below also checks that no old privilege disappears.
  for (const statement of after) {
    if (before.some((old) => isDeepStrictEqual(old, statement))) continue;
    const grant = statement.GrantStmt;
    if (
      !grant?.is_grant ||
      grant.targtype !== 'ACL_TARGET_OBJECT' ||
      grant.grant_option ||
      !grant.privileges?.length ||
      !grant.objects?.length ||
      !grant.grantees?.length ||
      !grant.privileges.every(({ AccessPriv: p }) => grantTypes[grant.objtype]?.includes(p.priv_name)) ||
      !grant.grantees.every(
        ({ RoleSpec: role }) =>
          roles.includes(role?.rolename) &&
          role.roletype === 'ROLESPEC_CSTRING' &&
          (role.rolename !== 'probe_reader' ||
            grant.privileges.every(({ AccessPriv: p }) => ['select', 'usage'].includes(p.priv_name)))
      )
    ) {
      throw Error('A new probe grant must name an approved role, object and privilege');
    }
    if (
      grant.objtype !== 'OBJECT_SCHEMA' &&
      !grant.objects.every(({ RangeVar: r }) => qualified.test(relationName(r)))
    ) {
      throw Error('Probe relation grants must name qualified relations');
    }
  }
}

function finiteSeed(node) {
  if (Array.isArray(node)) return node.every(finiteSeed);
  if (!node || typeof node !== 'object') return true;
  return Object.entries(node).every(([key, value]) => {
    if (
      ['FuncCall', 'SubLink', 'SQLValueFunction', 'A_Expr', 'ParamRef', 'TypeCast', 'ColumnRef'].includes(
        key
      ) ||
      key.endsWith('Stmt')
    )
      return false;
    return finiteSeed(value);
  });
}
async function validateReset(sql) {
  const rows = await statements(sql);
  if (!rows.length) throw Error('Missing fixture reset');
  for (const stmt of rows) {
    const t = stmt.TruncateStmt;
    if (
      t?.behavior === 'DROP_RESTRICT' &&
      t.relations?.length &&
      t.relations.every(({ RangeVar: r }) => qualified.test(relationName(r)))
    )
      continue;
    const i = stmt.InsertStmt;
    const data = i?.selectStmt?.SelectStmt;
    if (
      i &&
      qualified.test(relationName(i.relation)) &&
      data?.valuesLists?.length &&
      !i.withClause &&
      !i.onConflictClause &&
      !i.returningList &&
      !data.fromClause &&
      finiteSeed(data.valuesLists)
    )
      continue;
    throw Error('Fixture reset requires an explicit non-cascading TRUNCATE or literal INSERT');
  }
  return rows;
}
const allForeignKeys = `SELECT coalesce(json_agg(json_build_object(
  'parent',pn.nspname||'.'||p.relname,'child',cn.nspname||'.'||c.relname)), '[]') FROM pg_constraint k
  JOIN pg_class p ON p.oid=k.confrelid JOIN pg_namespace pn ON pn.oid=p.relnamespace
  JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace cn ON cn.oid=c.relnamespace WHERE k.contype='f'`;
async function verifyOldRecipes(base, next, foreignKeys) {
  for (const [id, old] of Object.entries(base)) {
    const recipe = next[id];
    if (!recipe || !isDeepStrictEqual({ ...recipe, reset: old.reset }, old))
      throw Error('Original transaction probe changed: ' + id);
    if (recipe.reset === old.reset) continue;
    const original = await validateReset(old.reset);
    const changed = await validateReset(recipe.reset);
    if (original.length !== changed.length) throw Error('Original seed changed: ' + id);
    for (const [index, statement] of original.entries()) {
      if (isDeepStrictEqual(statement, changed[index])) continue;
      const t = statement.TruncateStmt,
        u = changed[index].TruncateStmt;
      if (
        !t ||
        !u ||
        !isDeepStrictEqual(t, { ...u, relations: t.relations }) ||
        !t.relations.every((r) => u.relations.some((s) => isDeepStrictEqual(r, s)))
      )
        throw Error('Original seed changed: ' + id);
      const related = new Set(t.relations.map((r) => relationName(r.RangeVar)));
      // Iterating the Set includes newly discovered transitive FK references.
      for (const table of related)
        for (const fk of foreignKeys) if (fk.parent === table) related.add(fk.child);
      const requested = u.relations.map((r) => relationName(r.RangeVar)).sort();
      if (!isDeepStrictEqual(requested, [...related].sort()))
        throw Error('Fixture reset includes unrelated or missing FK tables: ' + id);
    }
  }
  for (const [id, recipe] of Object.entries(next)) if (!base[id]) await validateReset(recipe.reset);
}

// Query effective privileges rather than comparing GRANT text. PostgreSQL also
// confers column rights through table grants. Journal objects are included.
const aclQuery = `
WITH namespaces AS (
  SELECT oid,nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema'
), relations AS (
  SELECT c.oid,c.relkind,n.nspname||'.'||c.relname AS name FROM pg_class c JOIN namespaces n ON n.oid=c.relnamespace
), subjects(role) AS (VALUES ('probe'),('probe_reader')), privileges AS (
  SELECT role, 'schema:'||nspname AS object, p AS privilege FROM subjects CROSS JOIN namespaces
    CROSS JOIN unnest(ARRAY['CREATE','USAGE']) p WHERE has_schema_privilege(role,oid,p)
  UNION ALL SELECT role,'table:'||name,p FROM subjects CROSS JOIN relations
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p
    WHERE relkind IN ('r','p','v','m','f') AND has_table_privilege(role,oid,p)
  UNION ALL SELECT role,'column:'||r.name||'.'||a.attname,p FROM subjects CROSS JOIN relations r
    JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) p
    WHERE r.relkind IN ('r','p','v','m','f') AND has_column_privilege(role,r.oid,a.attnum,p)
  UNION ALL SELECT role,'sequence:'||name,p FROM subjects CROSS JOIN relations
    CROSS JOIN unnest(ARRAY['SELECT','UPDATE','USAGE']) p WHERE relkind='S' AND has_sequence_privilege(role,oid,p)
) SELECT coalesce(json_agg(privileges ORDER BY role,object,privilege),'[]') FROM privileges`;
const key = (p) => [p.role, p.object, p.privilege].join('|');

async function columnScope(sql, schema) {
  const effects = await sqlEffects(sql);
  if (effects.gaps.length) return null;
  const tables = new Set([...effects.reads, ...effects.effects.map((e) => e.table)]);
  const reads = new Map(),
    inserts = new Map(),
    aliases = new Map();
  const columns = (name) => schema.catalog.columns.filter((c) => c.relation === name).map((c) => c.name);
  const grant = (map, table, column) => {
    if (!map.has(table)) map.set(table, new Set());
    map.get(table).add(column);
  };
  const walk = (value, visit) => {
    if (!value || typeof value !== 'object') return;
    for (const [type, node] of Object.entries(value)) {
      visit(type, node);
      walk(node, visit);
    }
  };
  const ast = (await parse(sql)).stmts;
  walk(ast, (kind, r) => {
    if (kind === 'RangeVar' || kind === 'relation') {
      if (r?.schemaname && r.relname) {
        const table = relationName(r);
        aliases.set(r.alias?.aliasname ?? r.relname, table);
      }
    }
    if (kind === 'InsertStmt') {
      const table = relationName(r.relation);
      for (const column of r.cols?.map((t) => t.ResTarget.name) ?? columns(table))
        grant(inserts, table, column);
    }
  });
  walk(ast, (kind, node) => {
    if (kind !== 'ColumnRef') return;
    const names = node.fields.map((f) => (f.A_Star ? '*' : f.String?.sval));
    const column = names.at(-1),
      qualifier = names.slice(0, -1).join('.');
    const candidates = qualifier ? [aliases.get(qualifier) ?? qualifier] : tables;
    for (const table of candidates) {
      for (const name of columns(table)) if (name === column || column === '*') grant(reads, table, name);
    }
  });
  return { ...effects, selected: reads, inserted: inserts, tables };
}

// A detached read-only route can use a table that this command never needs.
// Accepted recipe entries and static SQL form an upper bound. Only actual,
// in-scope dispatch and independent observations justify added privileges.
export async function verifyObservedPrivileges({
  probes,
  inventory,
  ownership,
  schema,
  observed,
  expectedPrivileges,
  baseCommands = {}
}) {
  if (!expectedPrivileges.length) return;
  const ids = new Set(inventory.commands.map((command) => command.owner + '.' + command.operation));
  const production = new Set((ownership.sites ?? []).map((s) => s.sql));
  const writerQueries = new Set(),
    observerQueries = new Set();
  for (const run of observed) {
    if (!ids.has(run.command) || run.trace.failure) continue;
    const recipe = probes.commands[run.command];
    if (!recipe) continue;
    if (recipe.shared) {
      for (const [table, query] of Object.entries(recipe.shared.observations)) {
        if (Object.hasOwn(run.before, table) && Object.hasOwn(run.after, table)) observerQueries.add(query);
      }
      if (run.mode.startsWith('conflict-') && run.trace.waited) {
        const conflict = recipe.shared.conflicts[run.table];
        if (conflict) writerQueries.add(conflict.sql);
      }
    } else if (!Object.hasOwn(baseCommands, run.command) && Number.isSafeInteger(run.before) && Number.isSafeInteger(run.after)) {
      // The immutable original queries already have their complete reader grants
      // on both databases. They cannot justify additional privileges.
      observerQueries.add(recipe.observe);
    }
    if (
      !['success', 'branch', 'retry', 'conflict-commandFirst', 'conflict-contenderFirst'].includes(run.mode)
    )
      continue;
    const events = run.trace.events ?? run.trace.statements;
    const begin = events.find((e) => e.command === 'BEGIN' && !e.inCallback);
    if (!begin?.transaction) continue;
    for (const event of events) {
      if (
        event.inCallback &&
        !event.bypassedRunner &&
        event.transaction === begin.transaction &&
        event.session === begin.session &&
        ['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(event.command) &&
        production.has(event.sql)
      ) {
        writerQueries.add(event.sql);
      }
    }
  }
  async function classify(queries, reader) {
    const scopes = [];
    for (const sql of queries) {
      const required = await columnScope(sql, schema);
      if (!required || (reader && required.effects.length))
        throw Error('Unresolved observed SQL scope for new probe privileges');
      scopes.push(required);
    }
    return scopes;
  }
  const writes = await classify(writerQueries, false),
    observers = await classify(observerQueries, true);
  function permitted({ role, object, privilege }) {
    const [kind, name] = object.split(':');
    if (!roles.includes(role) || !name) return false;
    const table = kind === 'column' ? name.split('.').slice(0, 2).join('.') : name;
    const column = kind === 'column' ? name.split('.').at(-1) : null;
    const scopes = role === 'probe_reader' ? observers : writes;
    if (kind === 'schema') {
      const needed = new Set(scopes.flatMap((s) => [...s.tables]));
      return privilege === 'USAGE' && [...needed].some((t) => t.split('.')[0] === name);
    }
    if (kind === 'sequence') {
      // INSERT needs sequence USAGE only when it consumes an owned nextval
      // default. PostgreSQL handles generated identity values internally.
      const sequence = schema.catalog.sequences.find((s) => s.name === name);
      const column = schema.catalog.columns.find(
        (c) => c.relation === sequence?.owner_table && c.name === sequence?.owner_column
      );
      return (
        role === 'probe' &&
        privilege === 'USAGE' &&
        column?.default_expression === "nextval('" + name + "'::regclass)" &&
        writes.some(
          (w) =>
            w.inserted.has(sequence.owner_table) &&
            !w.inserted.get(sequence.owner_table).has(sequence.owner_column)
        )
      );
    }
    if (!['table', 'column'].includes(kind)) return false;
    // A table grant confers its privilege on every column. Each resulting
    // column is checked separately in the measured effective ACL delta.
    if (privilege === 'SELECT')
      return scopes.some((s) => s.selected.has(table) && (!column || s.selected.get(table).has(column)));
    if (role !== 'probe') return false;
    if (privilege === 'INSERT')
      return writes.some((s) => s.inserted.has(table) && (!column || s.inserted.get(table).has(column)));
    return writes.some((s) =>
      s.effects.some(
        (a) =>
          a.table === table &&
          a.action.toUpperCase() === privilege &&
          (!column || a.columns?.includes(column))
      )
    );
  }
  const missing = expectedPrivileges.filter((privilege) => !permitted(privilege));
  if (missing.length)
    throw Error(
      'New probe privilege lacks an observed command, conflict or observer: ' + missing.map(key).join(', ')
    );
}
function seedQuery(schema) {
  const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
  const tables = schema.catalog.relations.map(({ name }) => {
    if (!qualified.test(name)) throw Error('Unsupported original fixture relation: ' + name);
    const columns = schema.catalog.columns.filter((c) => c.relation === name).map((c) => quote(c.name));
    if (!columns.length) throw Error('Missing fixture columns: ' + name);
    return (
      "SELECT '" +
      name +
      "' AS name, (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY to_jsonb(row)::text COLLATE \"C\"),'[]') FROM (SELECT " +
      columns.join(',') +
      ' FROM ' +
      name.split('.').map(quote).join('.') +
      ') row) AS rows'
    );
  });
  const retained = tables.length
    ? '(SELECT jsonb_object_agg(name, rows) FROM (' + tables.join(' UNION ALL ') + ') states)'
    : "'{}'::jsonb";
  return 'SELECT encode(sha256(convert_to(' + retained + "::text, 'UTF8')), 'hex')";
}
export async function inspectFixture({
  transition,
  probes,
  files,
  inventory,
  ownership,
  baselineSql,
  candidateSql
}) {
  const { readSchema } = await import('./postgres-schema.mjs');
  const { baseGrants, baseCommands, baseSchemaFiles, historyTables, expectedPrivileges, expectedCatalog } =
    transition;
  if (
    !Array.isArray(baseSchemaFiles) ||
    !Array.isArray(historyTables) ||
    !Array.isArray(expectedPrivileges) ||
    !baseCommands ||
    typeof baseGrants !== 'string'
  )
    throw Error('Missing transaction fixture transition inputs');
  const ids = new Set(inventory.commands.map((c) => c.owner + '.' + c.operation));
  const unbound = Object.keys(probes.commands).find((id) => !ids.has(id));
  if (unbound) throw Error('Unbound transaction recipe: ' + unbound);
  await verifyOldRecipes(baseCommands, probes.commands, JSON.parse(candidateSql(allForeignKeys)));
  await validateGrants(baseGrants, probes.grants);
  for (const path of baseSchemaFiles) {
    if (typeof files[path] !== 'string') throw Error('Missing original fixture schema: ' + path);
    baselineSql(files[path]);
  }
  // Existing projects recorded their read-only observers before a distinct audit
  // role existed. Reconstruct only the read scope of those immutable queries.
  const readerGrants = new Set();
  const oldSchema = readSchema(baselineSql, historyTables);
  const schema = readSchema(candidateSql, historyTables);
  for (const [command, recipe] of Object.entries(baseCommands)) {
    if (recipe.shared) continue;
    const historical = await sqlEffects(recipe.observe);
    let original;
    for (const [catalog, sql] of [[oldSchema.catalog, baselineSql], [schema.catalog, candidateSql]]) {
      const selection = await observerScope(recipe.observe, catalog, query => analyzeSelect(sql, query));
      if (selection.gaps.length)
        throw Error('Unresolved legacy observer scope for ' + command + ': ' + selection.gaps.join(', '));
      if (original && !isDeepStrictEqual(original, selection)) throw Error('Legacy observer scope changed for ' + command);
      original = selection;
      const quote = name => '"' + name.replaceAll('"', '""') + '"';
      for (const table of selection.reads) {
        const names = table.split('.');
        readerGrants.add('GRANT USAGE ON SCHEMA ' + quote(names[0]) + ' TO probe_reader');
        const columns = historical.gaps.length ? ' (' + selection.columns[table].map(quote).join(',') + ')' : '';
        readerGrants.add('GRANT SELECT' + columns + ' ON ' + names.map(quote).join('.') + ' TO probe_reader');
      }
    }
  }
  for (const grant of readerGrants) {
    baselineSql(grant);
    candidateSql(grant);
  }
  if (baseGrants.trim()) baselineSql(baseGrants);
  const before = JSON.parse(baselineSql(aclQuery)).map(key);
  const query = seedQuery(oldSchema);
  const seeds = {};
  for (const [id, previous] of Object.entries(baseCommands)) {
    const witness = (sql, reset) =>
      sql('BEGIN;' + reset + ';' + query + ';ROLLBACK')
        .trim()
        .split('\n')
        .at(-1);
    const expected = witness(baselineSql, previous.reset);
    if (!/^[a-f0-9]{64}$/.test(expected) || expected !== witness(candidateSql, probes.commands[id].reset)) {
      throw Error('Original command seed differs on candidate database: ' + id);
    }
    seeds[id] = expected;
  }
  if (schema.sha256 !== (expectedCatalog?.sha256 ?? expectedCatalog))
    throw Error('Transaction fixture differs from the accepted business schema: ' + schema.sha256);
  candidateSql(probes.grants);
  const after = JSON.parse(candidateSql(aclQuery)).map(key);
  const added = after.filter((v) => !before.includes(v)).sort();
  const removed = before.filter((v) => !after.includes(v));
  if (removed.length || !isDeepStrictEqual(expectedPrivileges.map(key).sort(), added)) {
    throw Error(
      'Effective probe privileges differ from the accepted delta: ' + JSON.stringify({ added, removed })
    );
  }
  return {
    schemaVersion: schema.version,
    businessSchemaSha256: schema.sha256,
    addedPrivileges: added,
    schema,
    seeds,
    historyTables
  };
}
