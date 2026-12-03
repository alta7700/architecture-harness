import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { root } from '../../../scripts/history.mjs';

const out = resolve(process.env.HARNESS_ARTIFACTS ?? join(root, 'artifacts/greenfield'));
const release = JSON.parse(readFileSync(join(out, 'distribution.json'), 'utf8'));
const scratch = mkdtempSync(join(tmpdir(), 'installed-controls-'));
try {
  const archives = [
    ['architecture-harness', release.packageSha256],
    ['architecture-harness-greenfield-tools', release.toolPackageSha256]
  ].map(([name, digest]) => {
    const file = join(out, name + '-0.1.0.tgz');
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), digest, file);
    return file;
  });
  execFileSync('npm', [
    'install',
    '--prefix',
    scratch,
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--install-strategy=nested',
    ...archives
  ]);
  const dir = join(root, 'profiles/greenfield/test');
  const tests = readdirSync(dir)
    .filter((d) => d.endsWith('-review'))
    .sort()
    .flatMap((d) =>
      readdirSync(join(dir, d))
        .filter((f) => f.endsWith('.test.mjs'))
        .map((f) => join(dir, d, f))
    );
  const child = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], {
    env: {
      ...process.env,
      HARNESS_ARTIFACTS: out,
      HARNESS_GREENFIELD_TOOLS: join(scratch, 'node_modules', 'architecture-harness-greenfield-tools')
    },
    encoding: 'utf8',
    timeout: 900000,
    maxBuffer: 16 * 1024 * 1024
  });
  writeFileSync(join(out, 'controls.tap'), child.stdout ?? '');
  process.stdout.write(child.stdout ?? '');
  process.stderr.write(child.stderr ?? '');
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 2;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
