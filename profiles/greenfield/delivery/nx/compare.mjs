import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Diagnostics contain compiler versions and host paths. Compare immutable inputs, actual task reasons and exits.
export function evidence(directory) {
  const reports = join(directory, 'reports');
  return readdirSync(reports)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const report = JSON.parse(readFileSync(join(reports, file)));
      const tasks = report.tasks.map(({ id, reason, status, exit }) => ({
        id,
        status,
        exit,
        reason: Array.isArray(reason) ? reason.map((item) => JSON.stringify(item)).sort() : reason
      }));
      const sha256 = createHash('sha256').update(JSON.stringify(tasks)).digest('hex');
      return {
        case: file.slice(0, -5),
        base: report.base,
        policy: report.policy,
        head: report.head,
        tree: report.tree,
        mode: report.mode,
        exit: report.verdict.exit,
        tasks: tasks.map((t) => `${t.id}=${t.status}`),
        taskEvidenceSha256: sha256
      };
    });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const expected = JSON.parse(readFileSync(new URL('./local-matrix.json', import.meta.url)));
  assert.deepEqual(evidence(resolve(process.argv[2])), expected);
  console.log(
    `Matched ${expected.length} clean-checkout cases, including all task selections, reasons and outcomes`
  );
}
