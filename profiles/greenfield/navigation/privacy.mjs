import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function privateMarkers(layout) {
  if (!['react','mixed'].includes(layout)) throw Error('Expected a synthetic layout');
  return ['user','password','note','browser'].map((name) =>
    createHash('sha256').update('navigation-qualification/'+name+'/'+layout).digest('hex'));
}
export function checkBytes(bytes,markers) {
  const b=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
  if (markers.some(s=>b.includes(s))) throw Error('Navigation output contains a private marker');
}
export function scanOutput(path,markers) {
  const entry=lstatSync(path);
  if(entry.isDirectory()) for(const name of readdirSync(path)) scanOutput(join(path,name),markers);
  else if(entry.isFile()) checkBytes(readFileSync(path),markers);
  else throw Error('Public output must be regular');
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [layout,...paths]=process.argv.slice(2);
  if(!paths.length) throw Error('Supply layout and public output paths');
  for(const path of paths)scanOutput(path,privateMarkers(layout));
}
