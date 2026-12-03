import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('contract generation uses public HTTP registrations with the PostgreSQL driver blocked', () => {
  const args = ['--import', './test/support/block-pg.mjs', '--import', 'tsx'];
  const control = spawnSync(process.execPath, [...args, '--input-type=module', '-e', "await import('pg')"], {
    encoding: 'utf8'
  });
  assert.equal(control.status, 1);
  assert.match(control.stderr, /PostgreSQL driver loading blocked/);
  const generate = spawnSync(process.execPath, [...args, 'scripts/contracts.ts', '--check'], {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: 'postgresql://offline.invalid:1/unreachable' }
  });
  assert.equal(generate.status, 0, generate.stderr);
});
