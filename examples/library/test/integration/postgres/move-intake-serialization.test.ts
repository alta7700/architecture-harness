import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

test('bypassing the intake shelf lock fails both mixed-writer controls', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'move-intake-control-'));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const oracle = 'test/integration/postgres/move-contention.test.ts';
  for (const path of ['package.json', 'apps/api/package.json', 'apps/api/src', 'test/support', oracle]) {
    const target = join(cwd, path);
    await mkdir(dirname(target), { recursive: true });
    await cp(path, target, { recursive: true });
  }
  await symlink(join(process.cwd(), 'node_modules'), join(cwd, 'node_modules'), 'dir');
  const file = join(cwd, 'apps/api/src/modules/storage/infrastructure/postgres-shelf.ts');
  const original = 'SELECT capacity FROM storage.shelves WHERE shelf_id = $1 FOR UPDATE';
  const source = await readFile(file, 'utf8');
  assert.equal(source.split(original).length, 2, 'the mutation must target only the intake lock');
  await writeFile(file, source.replace(original, original.replace(' FOR UPDATE', '')));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      '--test',
      '--test-reporter=spec',
      '--test-name-pattern',
      'move then intake|intake then move',
      oracle
    ],
    { cwd, env, encoding: 'utf8', timeout: 45000, killSignal: 'SIGKILL' }
  );
  const output = child.stdout + child.stderr;
  assert.ifError(child.error);
  assert.equal(child.status, 1, output);
  assert.match(output, /fail 2\b/, output);
  const missingLocks = output.match(
    /AssertionError \[ERR_ASSERTION\]: expected explicit lock before count or placement write; observed SELECT COUNT/gi
  );
  assert.equal(missingLocks?.length, 2, output);
  t.diagnostic(
    JSON.stringify({
      mutation: 'intake without explicit lock',
      childExit: child.status,
      failedLockWitnesses: missingLocks.length
    })
  );
});
