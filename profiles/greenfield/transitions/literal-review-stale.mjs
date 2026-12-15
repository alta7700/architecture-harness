import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, commit, json, read } from '../../../scripts/history.mjs';

export function checkStaleDecisions({ checker, base, head, change }) {
  const temp = mkdtempSync(join(tmpdir(), 'literal-reviewed-source-'));
  const checkout = join(temp, 'project');
  const cli = join(checker, 'node_modules/architecture-harness/dist/driver/cli.js');
  const source = 'apps/api/src/modules/orders/public.ts';
  const binding = '.architecture/transaction-probes.json';
  try {
    execFileSync('git', ['clone', '-q', '--no-checkout', process.cwd(), checkout]);
    for (const file of [source, binding]) {
      git(checkout, 'checkout', '-q', '--detach', head);
      if (file === source) appendFileSync(join(checkout, source), '\n// Edited after the independent verdict.\n');
      else {
        const probes = JSON.parse(read(checkout, binding));
        probes.commands['Orders.place'].shared.unknownResult.status = 'UNREVIEWED';
        json(checkout, binding, probes);
      }
      const changed = commit(checkout, 'Change a reviewed input');
      const run = spawnSync(process.execPath, [cli, 'gate', 'accept-readiness', '--base', base,
        '--head', changed, '--change', change, '--format', 'json'], {
        cwd: checkout, encoding: 'utf8', maxBuffer: 96 * 1024 * 1024
      });
      const report = JSON.parse(run.stdout);
      assert.equal(report.verdict.exit, run.status);
      assert.ok(run.status === 1 || run.status === 2, file);
      if (file === source)
        assert.ok(report.evidence.conformance.blockers.includes('Stale reviewed implementation: ' + source));
      else assert.ok(report.policyFindings.some((f) => f.rule === 'GOV-01') ||
        report.verdict.incomplete.some((reason) => JSON.stringify(reason).includes('transition')));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
