import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { workshopRuntime } from './workshop-runtime.mjs';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const [dbFile, addressFile, mode] = process.argv.slice(2);
const db = new DatabaseSync(dbFile);
db.exec(
  'CREATE TABLE IF NOT EXISTS registry (digest TEXT PRIMARY KEY, bytes BLOB NOT NULL); CREATE TABLE IF NOT EXISTS targets (name TEXT PRIMARY KEY, fence INTEGER NOT NULL, operation TEXT, source TEXT, digest TEXT, schema_version INTEGER DEFAULT 0, fault TEXT)',
);
for (const name of ['dev', 'test', 'prod'])
  db.prepare('INSERT OR IGNORE INTO targets(name,fence) VALUES(?,0)').run(name);
if (mode && mode !== '--controller-fixture') throw Error('Unknown rehearsal target mode');
const runtime = mode === '--controller-fixture' ? null : workshopRuntime();
const targetRow = (target) => db.prepare('SELECT * FROM targets WHERE name=?').get(target);
function archive(digest) {
  const blob = db.prepare('SELECT bytes FROM registry WHERE digest=?').get(digest);
  return blob && Buffer.from(blob.bytes);
}
function requireFence(row, input) {
  if (input.fence !== row.fence || input.operation !== row.operation)
    throw Error('Stale operation fenced out');
}
async function run(action, input) {
  if (action === 'publish') {
    const bytes = Buffer.from(input.bytes, 'base64');
    if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== input.digest)
      throw Error('Registry digest mismatch');
    db.prepare('INSERT OR IGNORE INTO registry VALUES(?,?)').run(input.digest, bytes);
    return { digest: input.digest };
  }
  const row = targetRow(input.target);
  if (!row) throw Error('Unknown target');
  if (action === 'fault') {
    db.prepare('UPDATE targets SET fault=? WHERE name=?').run(input.kind, input.target);
    return { ok: true };
  }
  if (['version', 'features', 'desk'].includes(action)) {
    const bytes = archive(row.digest);
    if (action === 'desk') {
      if (!runtime || !bytes) throw Error('Workshop desk unavailable');
      return runtime.desk(input.target);
    }
    const ready =
      row.schema_version === 1 && !!bytes && (!runtime || (await runtime.ready(input.target, row.digest)));
    const observation =
      action !== 'features' || !ready
        ? {}
        : runtime
          ? { runtime: 'workshop', ...(await runtime.smoke(input.target)) }
          : { features: JSON.parse(bytes.toString()).features };
    return {
      ready,
      source: row.source,
      digest: row.digest,
      ok: ready && row.fault !== 'smoke',
      fence: row.fence,
      settled: true,
      ...observation,
    };
  }
  if (input.fence < row.fence || (input.fence === row.fence && input.operation !== row.operation))
    throw Error('Stale operation fenced out');
  if (action === 'compatible') return { ok: row.schema_version === 1 };
  if (action === 'fence' || action === 'migrate') {
    db.prepare('UPDATE targets SET fence=?, operation=? WHERE name=?').run(
      input.fence,
      input.operation,
      input.target,
    );
    if (action === 'migrate') {
      if (row.fault === 'migration') throw Error('Injected migration failure');
      const bytes = archive(input.digest);
      if (!bytes) throw Error('Unknown migration artifact');
      runtime?.migrate(input.target, bytes, input.digest);
      db.exec(
        'CREATE TABLE IF NOT EXISTS applied_versions(target TEXT, version INTEGER, PRIMARY KEY(target,version))',
      );
      db.prepare('INSERT OR IGNORE INTO applied_versions VALUES(?,1)').run(input.target);
      db.prepare('UPDATE targets SET schema_version=1 WHERE name=?').run(input.target);
    }
    return { fence: input.fence, settled: true };
  }
  if (
    action !== 'deploy' ||
    row.schema_version !== 1 ||
    input.operation !== row.operation ||
    !db.prepare('SELECT 1 FROM registry WHERE digest=?').get(input.digest)
  )
    throw Error('Unexpected rollout');
  requireFence(row, input);
  const bytes = archive(input.digest);
  let retired;
  if (runtime) {
    const next = await runtime.launch(input.target, bytes, input.digest);
    try {
      requireFence(targetRow(input.target), input);
    } catch (error) {
      await runtime.stop(next);
      throw error;
    }
    retired = runtime.activate(input.target, next);
  }
  db.prepare('UPDATE targets SET source=?,digest=? WHERE name=?').run(
    input.source,
    input.digest,
    input.target,
  );
  await retired;
  if (row.fault === 'lost-ack') throw Error('Injected lost acknowledgement after commit');
  return { digest: input.digest };
}
const server = createServer(async (req, res) => {
  // The controller runs synchronous CLI jobs between observations, which can outlive an idle socket.
  res.setHeader('connection', 'close');
  try {
    let value;
    if (req.method === 'POST' && req.url.startsWith('/control/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      value = await run(req.url.slice('/control/'.length), JSON.parse(Buffer.concat(chunks).toString()));
    } else {
      const [, target, action] = req.url.split('/');
      if (req.method !== 'GET' || !['features', 'version', 'desk'].includes(action))
        throw Error('Unknown public operation');
      value = await run(action, { target });
    }
    if (typeof value === 'string') {
      res.setHeader('content-type', 'text/html');
      res.end(value);
    } else {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(value));
    }
  } catch (error) {
    res.statusCode = 409;
    res.end(error.message);
  }
});
server.listen(0, '127.0.0.1', () => writeFileSync(addressFile, 'http://127.0.0.1:' + server.address().port));

async function shutdown() {
  server.close();
  server.closeAllConnections();
  await runtime?.close();
  db.close();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
