import { parse } from 'libpg-query';

function cleanLocations(value) {
  if (Array.isArray(value)) return value.map(cleanLocations);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'location')
      .map(([key, item]) => [key, cleanLocations(item)])
  );
}
export async function sqlStatements(sql) {
  if (typeof sql !== 'string') throw Error('Missing PostgreSQL statement');
  if (!sql.trim()) return [];
  return (await parse(sql)).stmts.map(({ stmt }) => cleanLocations(stmt));
}


const writes = new Map([
  ['InsertStmt', 'insert'],
  ['UpdateStmt', 'update'],
  ['DeleteStmt', 'delete']
]);
const builtinAggregates = new Set(['count', 'pg_catalog.count']);

// Parse only. The project statement is never submitted to a database.
export async function sqlEffects(sql) {
  const effects = [],
    reads = [],
    gaps = [];
  let parsed;
  try {
    parsed = await parse(sql);
  } catch {
    return { effects, reads, gaps: ['PostgreSQL could not parse this statement'] };
  }
  function visit(tree) {
    if (!tree || typeof tree !== 'object') return;
    for (const [type, node] of Object.entries(tree)) {
      if (writes.has(type)) {
        const { schemaname, relname, catalogname } = node.relation ?? {};
        if (!schemaname || !relname || catalogname)
          gaps.push('Write requires a schema-qualified local table');
        else {
          const columns = type === 'UpdateStmt' ? node.targetList?.map((t) => t.ResTarget?.name) : undefined;
          effects.push({ action: writes.get(type), table: schemaname + '.' + relname, columns });
          if (node.onConflictClause?.action === 'ONCONFLICT_UPDATE') {
            effects.push({
              action: 'update',
              table: schemaname + '.' + relname,
              columns: node.onConflictClause.targetList?.map((t) => t.ResTarget?.name)
            });
          }
        }
      } else if (
        type.endsWith('Stmt') &&
        !['SelectStmt', 'TransactionStmt', 'withClause', 'selectStmt'].includes(type)
      ) {
        gaps.push('Unsupported PostgreSQL operation: ' + type);
      } else if (type === 'FuncCall') {
        const name = node.funcname.map((part) => part.String?.sval).join('.');
        if (!builtinAggregates.has(name)) gaps.push('Unclassified SQL function: ' + name);
      } else if (type === 'RangeVar') {
        if (node.schemaname && node.relname && !node.catalogname)
          reads.push(node.schemaname + '.' + node.relname);
        else gaps.push('Read requires an identified local relation');
      } else if (type === 'intoClause') gaps.push('Unclassified SELECT INTO target');
      visit(node);
    }
  }
  if (!parsed.stmts.length) gaps.push('Empty PostgreSQL statement');
  for (const { stmt } of parsed.stmts) visit(stmt);
  return { effects, reads, gaps };
}

export function followWrites(schema, writes, owners) {
  const blocking = [],
    gaps = [],
    witnesses = [];
  for (const write of writes) {
    const queue = [{ ...write, path: [] }],
      seen = new Set();
    while (queue.length) {
      const current = queue.shift();
      const { action, table, columns, path } = current;
      const key = JSON.stringify([table, action, columns]);
      if (seen.has(key)) continue;
      seen.add(key);
      const identity = { actor: write.actor, location: write.location, table, action, path };
      const declared = owners[table];
      if (!write.actor || !Array.isArray(declared) || declared.length !== 1)
        gaps.push({ ...identity, reason: 'Missing or ambiguous actor or table owner' });
      else {
        const witness = { ...identity, owner: declared[0] };
        witnesses.push(witness);
        if (declared[0] !== write.actor) blocking.push(witness);
      }
      if (!schema) continue;
      const relation = schema.tables.find((t) => t.name === table);
      if (relation?.kind !== 'r' || relation.rls)
        gaps.push({ ...identity, reason: 'Missing or unsupported live relation ' + table });
      for (const entry of [...schema.triggers, ...schema.rules].filter((r) => r.table === table))
        gaps.push({
          ...identity,
          reason:
            'Unclassified PostgreSQL action ' +
            entry.name +
            (schema.triggers.includes(entry) ? ' (trigger)' : ' (rule)')
        });
      if (schema.inheritance.some((i) => i.parent === table || i.child === table))
        gaps.push({ ...identity, reason: 'Inherited relation requires write classification' });
      if (action !== 'delete' && action !== 'update') continue;
      for (const fk of schema.foreignKeys.filter((k) => k.parent === table)) {
        if (action === 'update' && columns?.every((c) => c && !fk.parentColumns.includes(c))) continue;
        const effect = fk[action];
        if (effect === 'a' || effect === 'r') continue;
        if (!['c', 'n', 'd'].includes(effect)) {
          gaps.push({ ...identity, reason: 'Unknown FK action on ' + fk.name });
          continue;
        }
        const next = action === 'delete' && effect === 'c' ? 'delete' : 'update';
        queue.push({
          table: fk.child,
          action: next,
          columns: next === 'update' ? fk.childColumns : undefined,
          path: [...path, { constraint: fk.name, from: table, to: fk.child, action: effect }]
        });
      }
    }
  }
  return { blocking, gaps, witnesses };
}
