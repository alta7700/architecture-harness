import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { git, manifest, root } from './manifest.mjs';
import { manifest as pinned, sha, verify } from './adapter/integrity.mjs';

try {
  assert.equal(process.argv.length, 3, 'Expected a new checker directory');
  const checker = resolve(process.argv[2]);
  const dir = join(checker, 'python');
  const adapter = join(import.meta.dirname, 'adapter');
  const pin = pinned(adapter);
  assert.deepEqual(manifest(pin.producer), pin);
  assert(!existsSync(checker), 'Choose a new directory');
  execFileSync(process.execPath, [join(root, 'profiles/greenfield/start/setup.mjs'),
    'install-shared-review', checker], { stdio: 'inherit' });
  mkdirSync(dir);
  for (const name of ['integrity.mjs', 'report.mjs', 'replay.mjs', 'worker.json'])
    copyFileSync(join(adapter, name), join(dir, name));
  for (const name of ['worker', 'observation']) mkdirSync(join(dir, name));
  for (const [file, info] of Object.entries(pin.files))
    writeFileSync(join(dir, file), git('show', pin.producer + ':' + info.path));
  const tools = readFileSync(join(dir, 'tools.sha256'), 'utf8').trim().split('\n');
  for (const row of tools) {
    const [expected, name] = row.split(/\s+/);
    const binary = execFileSync('/usr/bin/which', [name], { encoding: 'utf8' }).trim();
    assert.equal(sha(readFileSync(binary)), expected, 'Native tool mismatch for ' + name);
  }
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, UV_OFFLINE: process.env.UV_OFFLINE };
  execFileSync('uv', ['sync','--locked','--no-dev','--no-build','--no-python-downloads',
    '--python',execFileSync('/usr/bin/which', ['python3.14'], {encoding:'utf8'}).trim()], { cwd: dir, env, stdio: 'inherit' });
  console.log(JSON.stringify(verify(dir)));
} catch (error) {
  console.error('Incomplete Python installation:', error.message);
  process.exitCode = 2;
}
