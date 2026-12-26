// Install the PostgreSQL extension at the same trusted commit as discovery.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git, sha } from './manifest.mjs';

const checker = resolve(process.argv[2]);
const dir = join(checker,'postgres');
const producer = git('rev-parse','HEAD').toString().trim();
if (JSON.parse(readFileSync(join(checker,'discovery.json'))).producer !== producer)
  throw Error('Install discovery from the same producer');
mkdirSync(dir);
const files = {};
const prefix = 'profiles/python/postgres/';
for (const path of git('ls-tree','-r','--name-only',producer,'--',prefix).toString().trim().split('\n')) {
  const name = path.slice(prefix.length);
  if (!/^[\w.-]+$/.test(name)) throw Error('Expected a committed worker file');
  const bytes = git('show',producer+':'+path);
  writeFileSync(join(dir,name),bytes);
  files[name] = sha(bytes);
}
writeFileSync(join(checker,'postgres.json'),JSON.stringify({producer,files},null,2));
