import { spawnSync } from 'node:child_process';

// One statement gives every inventory the same PostgreSQL snapshot. OIDs are used
// in joins only. A dump restored into another disposable database gets the same rows.
const inventory = `
WITH relations AS (
  SELECT c.oid, n.nspname || '.' || c.relname AS name, c.relkind, c.relrowsecurity
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname !~ '^pg_' AND c.relkind IN ('r','p','v','m','f')
), tables AS (
  SELECT name, relkind::text AS kind, relrowsecurity AS rls FROM relations
), triggers AS (
  SELECT r.name AS "table", t.tgname AS name, t.tgenabled::text AS enabled,
    pg_catalog.pg_get_triggerdef(t.oid) AS definition,
    pg_catalog.pg_get_functiondef(t.tgfoid) AS function
  FROM pg_catalog.pg_trigger t JOIN relations r ON r.oid=t.tgrelid WHERE NOT t.tgisinternal
), rules AS (
  SELECT r.name AS "table", w.rulename AS name, w.ev_enabled::text AS enabled,
    pg_catalog.pg_get_ruledef(w.oid) AS definition
  FROM pg_catalog.pg_rewrite w JOIN relations r ON r.oid=w.ev_class
), keys AS (
  SELECT f.name AS parent, c.name AS child, k.conname AS name,
    k.confupdtype::text AS update, k.confdeltype::text AS delete,
    ARRAY(SELECT a.attname FROM unnest(k.confkey) WITH ORDINALITY AS col(num, i)
      JOIN pg_catalog.pg_attribute a ON a.attrelid=k.confrelid AND a.attnum=col.num ORDER BY i) AS "parentColumns",
    ARRAY(SELECT a.attname FROM unnest(k.conkey) WITH ORDINALITY AS col(num, i)
      JOIN pg_catalog.pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=col.num ORDER BY i) AS "childColumns"
  FROM pg_catalog.pg_constraint k JOIN relations c ON c.oid=k.conrelid
  JOIN relations f ON f.oid=k.confrelid WHERE k.contype='f'
), inheritance AS (
  SELECT f.name AS parent, c.name AS child FROM pg_catalog.pg_inherits i
  JOIN relations c ON c.oid=i.inhrelid JOIN relations f ON f.oid=i.inhparent
)
SELECT json_build_object(
  'database', current_database(), 'server', current_setting('server_version_num'),
  'tables', coalesce((SELECT json_agg(t ORDER BY name) FROM tables t),'[]'),
  'triggers', coalesce((SELECT json_agg(t ORDER BY "table",name) FROM triggers t),'[]'),
  'rules', coalesce((SELECT json_agg(t ORDER BY "table",name) FROM rules t),'[]'),
  'foreignKeys', coalesce((SELECT json_agg(t ORDER BY parent,child,name) FROM keys t),'[]'),
  'inheritance', coalesce((SELECT json_agg(t ORDER BY parent,child) FROM inheritance t),'[]')
)::jsonb`;

function identifier(name) {
  if (typeof name !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(name))
    throw Error('Unsupported migration history identifier');
  return '"' + name + '"';
}

export function inspectCatalog(connection, histories = []) {
  const target = new URL(connection);
  const historySql = histories.map(({ table, columns }) => {
    const parts = table.split('.');
    if (parts.length !== 2 || !Array.isArray(columns) || !columns.length)
      throw Error('Invalid migration history binding');
    const select = columns.map(identifier).join(', ');
    return (
      'SELECT coalesce(json_agg(h ORDER BY ' +
      select +
      "),'[]')::jsonb FROM (SELECT " +
      select +
      ' FROM ' +
      parts.map(identifier).join('.') +
      ') h'
    );
  });
  const sql = ['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', inventory, ...historySql, 'COMMIT'].join(
    ';'
  );
  const output = readPostgres(connection, sql);
  const rows = output
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  if (rows.length !== histories.length + 1) throw Error('Missing PostgreSQL catalog or history rows');
  const [{ database, server, ...schema }, ...applied] = rows;
  if (database !== decodeURIComponent(target.pathname.slice(1)) || !/^18\d{4}$/.test(server))
    throw Error('Selected database or supported PostgreSQL 18 catalog does not match');
  return { database, server, schema, applied };
}

export function readPostgres(connection, sql) {
  if (!connection) throw Error('A disposable PostgreSQL target is required');
  const target = new URL(connection);
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !/_test$/.test(target.pathname))
    throw Error('Select a disposable PostgreSQL database ending in _test');
  const run = spawnSync('psql', ['-XAtqw', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 8 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      PGDATABASE: decodeURIComponent(target.pathname.slice(1)),
      PGHOST: target.searchParams.get('host') ?? target.hostname,
      PGPORT: target.port || '5432',
      PGUSER: decodeURIComponent(target.username),
      PGPASSWORD: decodeURIComponent(target.password),
      PGSSLMODE: target.searchParams.get('sslmode') ?? 'prefer',
      PGCONNECT_TIMEOUT: '5',
      PGOPTIONS: '-c search_path=pg_catalog -c default_transaction_read_only=on -c statement_timeout=5000'
    }
  });
  if (run.error || run.status !== 0) throw Error('Could not inspect the disposable PostgreSQL catalog');
  return run.stdout.trim();
}
