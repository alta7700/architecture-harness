import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('a graph-clean full-shelf defect fails the real public placement oracle', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'move-placement-control-'));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  for (const path of ['apps', 'db', 'scripts', 'test', 'package.json']) {
    await cp(path, join(cwd, path), { recursive: true, filter: (file) => !file.endsWith('/dist') });
  }
  await symlink(join(process.cwd(), 'node_modules'), join(cwd, 'node_modules'), 'dir');
  const file = join(cwd, 'apps/api/src/modules/storage/public.ts');
  const source = await readFile(file, 'utf8');
  const original = 'moveCopy: createMoveCopy(createMoveUnitOfWork(transactions)),';
  assert.ok(source.includes(original), 'full-shelf control needs the real Storage command binding');
  await writeFile(
    file,
    source.replace(
      original,
      `
    async moveCopy(copyId, source, destination) {
      const result = await createMoveCopy(createMoveUnitOfWork(transactions))(copyId, source, destination);
      if (!result.accepted && result.code === 'SHELF_FULL') {
        await sql.query('DELETE FROM storage.copies WHERE id = $1 AND shelf_id = $2', [Number(copyId.slice(3)), source]);
      }
      return result;
    },
  `
    )
  );

  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  function run(file: string, name: string) {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--test', '--test-reporter=spec', '--test-name-pattern', name, file],
      { cwd, env, encoding: 'utf8', timeout: 45000 }
    );
    assert.ifError(result.error);
    return { status: result.status, log: result.stdout + result.stderr };
  }
  const graph = run('test/architecture/dependencies.test.ts', '^reviewed source and emitted dependencies');
  assert.equal(graph.status, 0, graph.log);
  assert.match(graph.log, /pass 1\b/);
  const oracle = run(
    'test/contract/http/move.test.ts',
    '^public full-shelf refusal preserves every placement$'
  );
  assert.equal(oracle.status, 1, oracle.log);
  assert.match(oracle.log, /complete public placement/, oracle.log);
});
