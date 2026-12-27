import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const checker = resolve(process.argv[2]);
const scratch = mkdtempSync(join(tmpdir(), 'python-kit-test-'));
const dir = join(scratch, 'python');
function check(why) {
  const run = spawnSync(process.execPath, [join(dir, 'replay.mjs'), 'positive'], { encoding: 'utf8' });
  const result = JSON.parse(run.stdout);
  assert.equal(run.status, why ? 2 : 0);
  assert.equal(run.status, result.verdict.exit);
  if (why) {
    assert(result.verdict.incomplete.some(g => g.includes(why)));
    assert.equal(result.evidence.backend.payload, null);
  }
  console.log(why ?? 'clean installation', run.status);
}
try {
  for (const entry of ['node_modules','runner.json']) symlinkSync(join(checker,entry), join(scratch,entry));
  cpSync(join(checker,'python'), dir, { recursive: true, verbatimSymlinks: true });
  check();
  const file = join(dir, 'worker/payload.py');
  appendFileSync(file, '\nraise SystemExit(99)\n');
  check('Python kit pin mismatch for worker/payload.py');
  cpSync(join(checker, 'python/worker/payload.py'), file);
  renameSync(join(dir, '.venv'), join(scratch,'absent'));
  check('Missing required Python 3.14.3 runtime');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
