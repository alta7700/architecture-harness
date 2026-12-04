import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const [dbFile,addressFile] = process.argv.slice(2);
const db = new DatabaseSync(dbFile);
db.exec('CREATE TABLE IF NOT EXISTS registry (digest TEXT PRIMARY KEY, bytes BLOB NOT NULL); CREATE TABLE IF NOT EXISTS targets (name TEXT PRIMARY KEY, fence INTEGER NOT NULL, operation TEXT, source TEXT, digest TEXT, schema_version INTEGER DEFAULT 0, fault TEXT)');
for (const name of ['dev','test','prod']) db.prepare('INSERT OR IGNORE INTO targets(name,fence) VALUES(?,0)').run(name);
function run(action,input) {
  if (action === 'publish') {
    const bytes = Buffer.from(input.bytes,'base64');
    if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== input.digest) throw Error('Registry digest mismatch');
    db.prepare('INSERT OR IGNORE INTO registry VALUES(?,?)').run(input.digest,bytes);
    return {digest:input.digest};
  }
  const row = db.prepare('SELECT * FROM targets WHERE name=?').get(input.target);
  if (!row) throw Error('Unknown target');
  if (action === 'fault') {
    db.prepare('UPDATE targets SET fault=? WHERE name=?').run(input.kind,input.target);
    return {ok:true};
  }
  if (['version','features','desk'].includes(action)) {
    const blob = db.prepare('SELECT bytes FROM registry WHERE digest=?').get(row.digest);
    let features = [], desk;
    if (blob) {
      const bytes = Buffer.from(blob.bytes);
      if (bytes[0] === 123) features = JSON.parse(bytes.toString()).features;
      else {
        const member = name => execFileSync('tar',['-xOf','-','./'+name],{input:bytes,encoding:'utf8'});
        const spec = JSON.parse(member('openapi.json'));
        desk = member('desk/index.html');
        if (spec.paths['/queue-info']?.get) features.push('expose-equipment-queue');
        if (spec.paths['/devices']?.post?.responses['409']) features.push('report-device-conflict');
      }
    }
    if (action === 'desk') {
      if (!desk) throw Error('Workshop desk unavailable');
      return desk;
    }
    return {ready:row.schema_version === 1 && !!blob,source:row.source,digest:row.digest,
      ok:!!blob && row.fault !== 'smoke',features,fence:row.fence,settled:true};
  }
  if (input.fence < row.fence || (input.fence === row.fence && input.operation !== row.operation)) throw Error('Stale operation fenced out');
  if (action === 'compatible') return {ok:row.schema_version === 1};
  if (action === 'fence' || action === 'migrate') {
    db.prepare('UPDATE targets SET fence=?, operation=? WHERE name=?').run(input.fence,input.operation,input.target);
    if (action === 'migrate') {
      if (row.fault === 'migration') throw Error('Injected migration failure');
      db.exec('CREATE TABLE IF NOT EXISTS applied_versions(target TEXT, version INTEGER, PRIMARY KEY(target,version))');
      db.prepare('INSERT OR IGNORE INTO applied_versions VALUES(?,1)').run(input.target);
      db.prepare('UPDATE targets SET schema_version=1 WHERE name=?').run(input.target);
    }
    return {fence:input.fence,settled:true};
  }
  if (action !== 'deploy' || row.schema_version !== 1 || input.operation !== row.operation ||
    !db.prepare('SELECT 1 FROM registry WHERE digest=?').get(input.digest)) throw Error('Unexpected rollout');
  db.prepare('UPDATE targets SET source=?,digest=? WHERE name=?').run(input.source,input.digest,input.target);
  if (row.fault === 'lost-ack') throw Error('Injected lost acknowledgement after commit');
  return {digest:input.digest};
}
const server = createServer(async (req,res)=>{
  try {
    let value;
    if (req.method === 'POST' && req.url.startsWith('/control/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      value = run(req.url.slice('/control/'.length),JSON.parse(Buffer.concat(chunks).toString()));
    } else {
      const [,target,action] = req.url.split('/');
      if (req.method !== 'GET' || !['features','version','desk'].includes(action)) throw Error('Unknown public operation');
      value = run(action,{target});
    }
    if (typeof value === 'string') { res.setHeader('content-type','text/html'); res.end(value); }
    else { res.setHeader('content-type','application/json'); res.end(JSON.stringify(value)); }
  } catch (error) {
    res.statusCode = 409; res.end(error.message);
  }
});
server.listen(0,'127.0.0.1',()=>writeFileSync(addressFile,'http://127.0.0.1:' + server.address().port));
