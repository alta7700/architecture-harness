import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { copyRelease } from '../support/release.mjs';

for (const [label, source, lint, format] of [
  ['formatted debugger', 'debugger;\n', 1, 0],
  ['lint-clean whitespace', 'const   shelf = 1;\nexport { shelf };\n', 0, 1]
]) {
  test('independent source checks: ' + label, async (t) => {
    const cwd = await copyRelease(t);
    const file = join(cwd, 'apps/api/src/quality-witness.ts');
    await writeFile(file, source);
    function run(command, status) {
      const result = spawnSync('npm', ['run', command], { cwd, encoding: 'utf8', timeout: 30000 });
      assert.equal(result.status, status, result.stdout + result.stderr);
    }
    for (const [command, status] of [
      ['lint', lint],
      ['format:check', format]
    ]) {
      run(command, status);
      assert.equal(await readFile(file, 'utf8'), source);
    }
    if (format) {
      run('format', 0);
      assert.notEqual(await readFile(file, 'utf8'), source);
      run('lint', 0);
      run('format:check', 0);
    }
  });
}
