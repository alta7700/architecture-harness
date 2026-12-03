import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function recordObservation(kind, name, rawReport, processExit) {
  const root = process.env.HARNESS_ARTIFACTS;
  if (!root) return;
  const dir = join(root, 'controls', kind);
  mkdirSync(dir, { recursive: true });
  const file =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') + '.json';
  writeFileSync(join(dir, file), JSON.stringify({ name, processExit, report: rawReport }, null, 2) + '\n');
}
