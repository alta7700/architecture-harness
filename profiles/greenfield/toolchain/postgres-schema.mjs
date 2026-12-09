import { createHash } from 'node:crypto';

// All deparsers run with a fixed search_path. OIDs join catalog rows but never identify an object in a receipt.
export function canonicalDigest(value) {
  function stable(entry) {
    if (Array.isArray(entry)) return entry.map(stable);
    if (entry && typeof entry === 'object')
      return Object.fromEntries(
        Object.keys(entry)
          .sort()
          .map((key) => [key, stable(entry[key])])
      );
    return entry;
  }
  return createHash('sha256')
    .update(JSON.stringify(stable(value)))
    .digest('hex');
}

export function qualifiedName(value) {
  if (typeof value !== 'string' || !/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(value))
    throw Error('Expected a schema-qualified PostgreSQL identifier');
  return value;
}

function query(excludeTables) {
  const hidden = excludeTables.map((name) => "'" + qualifiedName(name) + "'").join(',');
  const objectName = "n.nspname || '.' || c.relname";
  const objects = {
    relations: `SELECT name, relkind, relpersistence, relrowsecurity, relforcerowsecurity, relispartition,
      am.amname AS access_method, c.reloptions FROM rel c LEFT JOIN pg_am am ON am.oid=c.relam`,
    columns: `SELECT r.name AS relation, a.attnum AS position, a.attname AS name,
      format_type(a.atttypid,a.atttypmod) AS type, a.attnotnull AS required,
      a.attidentity AS identity, a.attgenerated AS generated, a.attndims AS dimensions,
      pg_get_expr(d.adbin,d.adrelid) AS default_expression, cn.nspname || '.' || co.collname AS collation
      FROM rel r JOIN pg_attribute a ON a.attrelid=r.oid
      LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum
      LEFT JOIN pg_collation co ON co.oid=a.attcollation LEFT JOIN pg_namespace cn ON cn.oid=co.collnamespace
      WHERE a.attnum>0 AND NOT a.attisdropped`,
    constraints: `SELECT r.name AS relation, k.conname AS name, k.contype AS type, k.condeferrable,
      k.condeferred, k.convalidated, k.conenforced, pg_get_constraintdef(k.oid,false) AS definition
      FROM rel r JOIN pg_constraint k ON k.conrelid=r.oid`,
    indexes: `SELECT r.name AS relation, ci.relname AS name, pg_get_indexdef(i.indexrelid) AS definition,
      i.indisvalid, i.indisready, i.indislive, i.indisreplident FROM rel r
      JOIN pg_index i ON i.indrelid=r.oid JOIN pg_class ci ON ci.oid=i.indexrelid`,
    triggers: `SELECT r.name AS relation, CASE WHEN t.tgisinternal THEN NULL ELSE t.tgname END AS name,
      t.tgisinternal, t.tgtype, t.tgenabled, k.conname AS associated_constraint,
      k.conrelid::regclass::text AS constraint_relation,
      CASE WHEN t.tgisinternal THEN t.tgfoid::regprocedure::text ELSE pg_get_triggerdef(t.oid,false) END AS definition,
      CASE WHEN NOT t.tgisinternal THEN pg_get_functiondef(t.tgfoid) END AS implementation
      FROM rel r JOIN pg_trigger t ON t.tgrelid=r.oid LEFT JOIN pg_constraint k ON k.oid=t.tgconstraint`,
    rules: `SELECT r.name AS relation,w.rulename AS name,w.ev_enabled,pg_get_ruledef(w.oid,false) AS definition
      FROM rel r JOIN pg_rewrite w ON w.ev_class=r.oid`,
    policies: `SELECT r.name AS relation,p.polname AS name,p.polpermissive,p.polcmd,
      ARRAY(SELECT CASE WHEN role=0 THEN 'PUBLIC' ELSE pg_get_userbyid(role)::text END FROM unnest(p.polroles) role ORDER BY 1) AS roles,
      pg_get_expr(p.polqual,r.oid) AS expression, pg_get_expr(p.polwithcheck,r.oid) AS with_check
      FROM rel r JOIN pg_policy p ON p.polrelid=r.oid`,
    inheritance: `SELECT i.inhparent::regclass::text AS parent,r.name AS child,i.inhseqno
      FROM rel r JOIN pg_inherits i ON i.inhrelid=r.oid`,
    sequences: `SELECT c.name,format_type(s.seqtypid,NULL) AS type,s.seqstart,s.seqincrement,s.seqmax,
      s.seqmin,s.seqcache,s.seqcycle,r.name AS owner_table,a.attname AS owner_column
      FROM objects c JOIN pg_sequence s ON s.seqrelid=c.oid
      LEFT JOIN pg_depend d ON d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype IN ('a','i')
        AND d.refclassid='pg_class'::regclass AND d.refobjsubid>0
      LEFT JOIN objects r ON r.oid=d.refobjid LEFT JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum=d.refobjsubid
      WHERE r.oid IS NULL OR r.oid IN (SELECT oid FROM rel)`,
    unsupported: `SELECT name AS object, 'relation kind ' || relkind::text AS reason FROM rel WHERE relkind <> 'r'
      UNION ALL SELECT r.name || '.' || a.attname,'user-defined column type' FROM rel r
      JOIN pg_attribute a ON a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped
      JOIN pg_type t ON t.oid=a.atttypid WHERE t.typnamespace <> 'pg_catalog'::regnamespace
      UNION ALL SELECT n.nspname || '.' || t.typname,'user-defined type' FROM pg_type t
      JOIN local_ns n ON n.oid=t.typnamespace
      WHERE t.typrelid=0 AND t.typelem=0
      UNION ALL SELECT s.name,'standalone sequence' FROM objects s WHERE s.relkind='S' AND NOT EXISTS (
        SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=s.oid
        AND d.refclassid='pg_class'::regclass AND d.refobjsubid>0 AND d.deptype IN ('a','i'))
      UNION ALL SELECT n.nspname,'empty application namespace' FROM local_ns n WHERE n.nspname<>'public'
        AND NOT EXISTS (SELECT FROM objects r WHERE r.relnamespace=n.oid)
      UNION ALL SELECT extname,'extension' FROM pg_extension WHERE extname<>'plpgsql'
      UNION ALL SELECT pg_describe_object(d.classid,d.objid,d.objsubid),'unclassified schema object'
        FROM pg_depend d JOIN local_ns n ON n.oid=d.refobjid WHERE d.refclassid='pg_namespace'::regclass
        AND d.classid NOT IN ('pg_class'::regclass,'pg_type'::regclass,'pg_proc'::regclass,
          'pg_constraint'::regclass,'pg_extension'::regclass)
      UNION ALL SELECT p.oid::regprocedure::text,'user routine' FROM pg_proc p JOIN local_ns n ON n.oid=p.pronamespace
      UNION ALL SELECT e.evtname,'event trigger' FROM pg_event_trigger e`
  };
  const collections = Object.entries(objects).map(
    ([name, select]) =>
      "'" +
      name +
      "', (SELECT coalesce(jsonb_agg(x ORDER BY to_jsonb(x)::text COLLATE \"C\"),'[]'::jsonb) FROM (" +
      select +
      ') x)'
  );
  return `WITH local_ns AS (SELECT * FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema'),
    objects AS (SELECT c.*, ${objectName} AS name FROM pg_class c JOIN local_ns n ON n.oid=c.relnamespace),
    rel AS (SELECT * FROM objects WHERE relkind NOT IN ('i','I','S','t') ${hidden ? ' AND name NOT IN (' + hidden + ')' : ''})
    SELECT jsonb_build_object(${collections.join(',')})`;
}

function snapshot(sql, queries) {
  const commands = [
    'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    'SET LOCAL search_path=pg_catalog',
    ...queries,
    'COMMIT'
  ];
  return sql(commands.join(';'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}
function receipt(catalog) {
  if (catalog.unsupported.length)
    throw Error('Unsupported PostgreSQL catalog object: ' + JSON.stringify(catalog.unsupported));
  return { version: 1, sha256: canonicalDigest({ version: 1, catalog }), catalog };
}
export function readSchema(sql, excludeTables = []) {
  const [catalog] = snapshot(sql, [query(excludeTables)]);
  return receipt(catalog);
}
export function readSchemaEvidence(sql, histories, runnerJournal) {
  if (!Array.isArray(histories) || !histories.length) throw Error('Missing PostgreSQL migration history');
  const tables = histories.map((h) => qualifiedName(h.table));
  const historySql = histories.map(({ table, columns }) => {
    if (
      !Array.isArray(columns) ||
      !columns.length ||
      !columns.every((c) => typeof c === 'string' && /^[a-z_][a-z0-9_]*$/.test(c))
    )
      throw Error('Invalid migration journal columns');
    const names = columns.map((c) => '"' + c + '"').join(',');
    const relation = table
      .split('.')
      .map((c) => '"' + c + '"')
      .join('.');
    return (
      'SELECT coalesce(jsonb_agg(h ORDER BY ' +
      names +
      "), '[]') FROM (SELECT " +
      names +
      ' FROM ' +
      relation +
      ') h'
    );
  });
  // node-pg-migrate 9 determines applied order from these two columns, even when
  // the accepted journal projection contains only stable migration names.
  if (runnerJournal) {
    const table = qualifiedName(runnerJournal)
      .split('.')
      .map((part) => '"' + part + '"')
      .join('.');
    historySql.push("SELECT coalesce(jsonb_agg(name ORDER BY run_on,id),'[]') FROM " + table);
  }
  const [server, full, business, ...applied] = snapshot(sql, [
    "SELECT to_json(current_setting('server_version_num'))",
    query([]),
    query(tables),
    ...historySql
  ]);
  if (!/^18\d{4}$/.test(server)) throw Error('Expected supported PostgreSQL 18 catalog');
  const appliedOrder = runnerJournal ? applied.pop() : undefined;
  return { server, full: receipt(full), business: receipt(business), applied, appliedOrder };
}
