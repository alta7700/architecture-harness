// Rebuild the three ordinary controls and propagate the installed checker's real status.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ordinary } from './history.mjs';
const [name, bin, destination] = process.argv.slice(2);
if (!['clean', 'violation', 'incomplete'].includes(name)) throw Error('Unknown fixture control');
const out = resolve(destination),
  binary = resolve(bin);
mkdirSync(out, { recursive: true });
const h = ordinary(mkdtempSync(join(tmpdir(), 'raw-check-')), name);
const { head } = h;
const p = spawnSync(
  binary,
  ['check', '--base', h.base, '--head', head, '--format', 'json', '--change', 'pilot'],
  { cwd: h.dir, encoding: 'utf8' }
);
if (p.error) throw p.error;
writeFileSync(join(out, 'report.json'), p.stdout);
writeFileSync(join(out, 'diagnostics.txt'), p.stderr);
console.log(JSON.stringify({ base: h.base, head, verdict: JSON.parse(p.stdout).verdict }));
rmSync(h.dir, { recursive: true, force: true });
process.exitCode = p.status ?? 2;
