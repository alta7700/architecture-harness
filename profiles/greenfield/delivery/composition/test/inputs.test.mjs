import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../verify.mjs', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the project pin covers each shipped verifier module', () => {
  const sources = ['verify.mjs', 'legacy.mjs', 'baseline.mjs'].map((file) => [
    file,
    sha(readFileSync(new URL('../' + file, import.meta.url))),
  ]);
  const result = spawnSync(process.execPath, [cli, '--pin'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), { version: '1.0.0', sha256: sha(JSON.stringify(sources)) });
});

test('a stale event or a candidate-selected policy cannot select the source or policy for verification', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'composition-options-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const baseline = 'a'.repeat(40),
    source = 'b'.repeat(40),
    other = 'c'.repeat(40);
  for (const binding of [{ source: other }, { policy: other }]) {
    const path = join(dir, 'manifest.json');
    writeFileSync(
      path,
      JSON.stringify({ schemaVersion: 1, mode: 'release', features: [], baseline, source, ...binding }),
    );
    const result = spawnSync(
      process.execPath,
      [
        cli,
        '--project',
        dir,
        '--checker',
        dir,
        '--baseline',
        baseline,
        '--source',
        source,
        '--manifest',
        path,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 2);
    const report = JSON.parse(result.stdout);
    assert.equal(report.eligibleForProduction, false);
    assert.match(report.verdict.incomplete[0], /Stale candidate manifest/);
  }
});
