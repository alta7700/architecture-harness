import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function checkAdoptionControls(receipts, args, options) {
  const temp = mkdtempSync(join(tmpdir(), 'harness-adoption-controls-'));
  try {
    for (const name of ['before-archive', 'after-archive', 'baseline', 'application', 'joined'])
      copyFileSync(join(receipts, name + '.json'), join(temp, name + '.json'));
    const raw = readFileSync(join(receipts, 'replay.json'));
    for (const mixed of [false, true]) {
      const report = JSON.parse(raw);
      const orders = report.evidence.transactions.observed.filter((row) => row.command === 'Orders.place');
      const placed = orders.find((row) => row.mode === 'branch' && row.branch === 'placed');
      placed.trace.value.receipt.createdAt = '2000-01-01T00:00:00.000Z';
      if (mixed) delete orders.find((row) => row.mode === 'compatible-readers').snapshots.before;
      writeFileSync(join(temp, 'replay.json'), JSON.stringify(report));
      const result = spawnSync(process.execPath, [...args, '--receipts', temp], options);
      assert.equal(result.status, mixed ? 2 : 1, result.stderr);
      assert.match(result.stderr, /Unexpected public result/);
      if (mixed) assert.match(result.stderr, /snapshot/i);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
