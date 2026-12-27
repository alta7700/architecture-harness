import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function checkLiteralAdoption(receipts, args, options) {
  const temp = mkdtempSync(join(tmpdir(), 'literal-adoption-'));
  try {
    for (const name of ['before-archive', 'after-archive', 'baseline', 'application', 'joined'])
      copyFileSync(join(receipts, name + '.json'), join(temp, name + '.json'));
    const raw = readFileSync(join(receipts, 'replay.json'));
    for (const [missing, reordered, exit] of [[false, true, 1], [true, false, 2], [true, true, 2]]) {
      const report = JSON.parse(raw), rows = report.evidence.transactions.observed;
      const i = rows.findIndex((r) => r.command === 'Orders.place' && r.mode === 'branch');
      if (reordered) [rows[i], rows[i + 1]] = [rows[i + 1], rows[i]];
      if (missing) delete rows.find((r) => r.command === 'Orders.place' && r.mode === 'race-commit').trace.second;
      writeFileSync(join(temp, 'replay.json'), JSON.stringify(report));
      const result = spawnSync(process.execPath, [...args, '--receipts', temp], options);
      assert.equal(result.status, exit, result.stderr);
      assert.equal(result.stderr.includes('Misordered attributed transaction runs'), reordered, result.stderr);
      if (missing) assert.match(result.stderr, /Missing, reordered or mismatched statement evidence/);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
