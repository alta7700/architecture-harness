// Extend an installed stage-2 pair. Only a trusted Harness revision supplies workers.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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
execFileSync('uv', ['pip', 'install', '--no-build', '--no-python-downloads', '--require-hashes',
  '--python', join(kit, '.venv/bin/python'), '--target', join(checker, 'grimp'),
  '-r', join(dir, 'analyzers.txt')], { stdio: 'inherit' });
execFileSync('npm', ['ci','--ignore-scripts','--no-audit','--no-fund'], { cwd:dir, stdio:'inherit' });
for (const mode of ['consumer','service','returns']) execFileSync(process.execPath, [join(dir,'client.mjs'),'install',mode], { cwd:dir, stdio:'inherit' });
// A consumer repository has no dependency on Git objects from the reference.
const fixture = Object.fromEntries(['db/seed.sql','db/migrations/202612260001_lending.sql','pyproject.toml','uv.lock']
  .map(name => [name,sha(git('show', 'c4a25cdea574c2d62e6c3edd9bd360f37d90a6bf:examples/python-library/' + name))]));
const setup = Object.fromEntries(['scripts/with-db','scripts/check','.python-version'].map(
  file=>[file,sha(git('show','e15b3fae34c208777a8df99fca30b81b8feb1038:examples/python-library/'+file))]));
const runtime = {};
for (const folder of ['grimp','discovery/consumer/build','discovery/service/build','discovery/returns/build']) {
  const base = join(checker,folder);
  for (const file of readdirSync(base,{recursive:true,withFileTypes:true})) {
    if (!file.isFile() || file.name === '.lock') continue;
    const path = join(file.parentPath,file.name);
    runtime[path.slice(checker.length + 1)] = sha(readFileSync(path));
  }
}
writeFileSync(join(checker,'discovery.json'),JSON.stringify({producer,files,fixture,setup,runtime,titles:sha(git('show', producer+':profiles/python/postgres/202612260002_titles.sql'))},null,2));
