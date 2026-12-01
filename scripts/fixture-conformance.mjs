// Rebuild the three ordinary controls and propagate the installed checker's real status.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { history, put, read, commit } from './history.mjs';
const [name, bin, destination] = process.argv.slice(2);
if (!['clean', 'violation', 'incomplete'].includes(name)) throw Error('Unknown fixture control');
const out = resolve(destination),
  binary = resolve(bin);
mkdirSync(out, { recursive: true });
const h = history(mkdtempSync(join(tmpdir(), 'raw-check-')));
let head = h.base;
if (name !== 'clean') {
  const file = 'modules/orders/public.ts';
  const edit =
    name === 'incomplete'
      ? 'export const load=(path:string)=>import(path);'
      : "import {reserve} from '../warehouse/public.ts';\nexport const directCall = () => reserve([],new Map());";
  put(h.dir, file, edit + '\n' + read(h.dir, file));
  head = commit(h.dir, name);
}
const p = spawnSync(
  binary,
  ['check', '--base', h.base, '--head', head, '--format', 'json', '--change', 'pilot'],
  { cwd: h.dir, encoding: 'utf8' }
);
if (p.error) throw p.error;
writeFileSync(join(out, 'report.json'), p.stdout);
writeFileSync(join(out, 'diagnostics.txt'), p.stderr);
console.log(JSON.stringify({ base: h.base, head, verdict: JSON.parse(p.stdout).verdict }));
process.exitCode = p.status ?? 2;
