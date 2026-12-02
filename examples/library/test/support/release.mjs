import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const previous = 'bdea48a79fd2dfe83bf2829f6df7c7b6e3db932d';

export async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'library-release-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

export async function copyRelease(t) {
  const dir = await scratch(t);
  for (const path of ['db', 'scripts', 'apps/api/src', 'package.json', 'biome.json']) {
    await cp(join(root, path), join(dir, path), { recursive: true });
  }
  await symlink(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}

export async function comparisonRelease(t) {
  const dir = await scratch(t);
  const bundle = join(root, '../library-history/library.bundle');
  let repository = root;
  if (existsSync(bundle)) {
    repository = join(dir, 'history');
    execFileSync('git', ['clone', '--quiet', '--bare', bundle, repository]);
  }
  const tree = join(dir, 'comparison');
  await mkdir(tree);
  const archive = execFileSync('git', ['-C', repository, 'archive', previous]);
  execFileSync('tar', ['-xf', '-', '-C', tree], { input: archive });
  await symlink(join(root, 'node_modules'), join(tree, 'node_modules'), 'dir');
  return tree;
}
