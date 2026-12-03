import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inside, safePath } from '../core/public.js';

export function git(...args: string[]) {
  return execFileSync('git', ['--no-replace-objects', ...args], {
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}
export class Snapshot {
  tree: string;
  entries = new Map<string, { mode: string; oid: string }>();
  constructor(readonly commit: string) {
    if (!/^[0-9a-f]{40}$/.test(commit) || git('cat-file', '-t', commit).toString().trim() !== 'commit')
      throw Error('Expected a full Git commit ID: ' + commit);
    this.tree = git('rev-parse', commit + '^{tree}')
      .toString()
      .trim();
    for (const record of git('ls-tree', '-rz', '--full-tree', commit)
      .toString()
      .split('\0')
      .filter(Boolean)) {
      const tab = record.indexOf('\t');
      const [mode, , oid] = record.slice(0, tab).split(' ');
      this.entries.set(record.slice(tab + 1), { mode, oid });
    }
  }
  read(path: string) {
    const entry = this.entries.get(path);
    if (!entry || !['100644', '100755'].includes(entry.mode))
      throw Error('Missing regular committed file: ' + path);
    return git('cat-file', 'blob', entry.oid);
  }
  json(path: string) {
    return JSON.parse(this.read(path).toString());
  }
  materialize(
    dir: string,
    overrides: Map<string, Buffer>,
    problems: string[],
    roots: string[],
    assets: string[] = []
  ) {
    for (const [file, entry] of this.entries) {
      if (!/\.(?:[cm]?[jt]sx?|json)$/.test(file) && !assets.includes(file) && entry.mode.startsWith('100'))
        continue;
      if (
        !safePath(file) ||
        file.split('/').some((s) => ['.git', 'node_modules'].includes(s)) ||
        !entry.mode.startsWith('100')
      ) {
        if (roots.some((r) => inside(file, r) || inside(r, file)))
          problems.push('Unsupported snapshot entry: ' + file);
        continue;
      }
      const path = join(dir, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, overrides.get(file) ?? this.read(file));
    }
    for (const [file, bytes] of overrides) {
      const target = join(dir, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
    }
  }
}
