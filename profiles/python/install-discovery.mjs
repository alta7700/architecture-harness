// Extend an installed stage-2 pair. Only a trusted Harness revision supplies workers.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git, sha } from './manifest.mjs';
import { verify } from './adapter/integrity.mjs';

const checker = resolve(process.argv[2]);
const kit = join(checker, 'python');
const tools = verify(kit).tools;
const dir = join(checker, 'discovery');
mkdirSync(dir);
const producer = git('rev-parse', 'HEAD').toString().trim();
const files = {};
const prefix = 'profiles/python/discovery/';
for (const path of git('ls-tree', '-r', '--name-only', producer, '--', prefix).toString().trim().split('\n')) {
  const name = path.slice(prefix.length);
  if (!/^[\w.-]+$/.test(name)) throw Error('Expected a committed worker file');
  const bytes = git('show', producer + ':' + path);
  writeFileSync(join(dir, name), bytes);
  files[name] = sha(bytes);
}
for (const [name, hash] of Object.entries(tools)) {
  const path = execFileSync('/usr/bin/which', [name], { encoding: 'utf8' }).trim();
  if (sha(readFileSync(path)) !== hash) throw Error('Native pin mismatch for ' + name);
}
writeFileSync(join(checker, 'discovery.json'), JSON.stringify({ producer, files }, null, 2));
execFileSync('uv', ['pip', 'install', '--no-build', '--no-python-downloads', '--require-hashes',
  '--python', join(kit, '.venv/bin/python'), '--target', join(checker, 'grimp'),
  '-r', join(dir, 'analyzers.txt')], { stdio: 'inherit' });
