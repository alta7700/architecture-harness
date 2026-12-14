import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmSync,
  chmodSync,
  chownSync
} from 'node:fs';
import { join } from 'node:path';
import { artifactDigest } from './artifact.mjs';
import { observeNavigation } from './navigation-browser.mjs';
import { probeIds } from './navigation-proof.mjs';

export function missingNavigation(binding, scope) {
  return {
    version: 1,
    scope,
    probes: probeIds(binding.contract).map((id) => ({ id, status: 'gap', reason: 'unavailable' })),
    exit: 2
  };
}
export function freshBuild(cwd, build, files, isolated) {
  if (
    files.some((f) => f === build || f.startsWith(build + '/')) ||
    build.split('/').some((s) => s.startsWith('.') || s === 'node_modules')
  )
    throw Error('navigation-output-must-be-untracked');
  const root = realpathSync(cwd),
    path = join(root, build);
  let parent = root;
  for (const segment of build.split('/')) {
    parent = join(parent, segment);
    if (existsSync(parent) && (!lstatSync(parent).isDirectory() || realpathSync(parent) !== parent))
      throw Error('navigation-output-path');
  }
  rmSync(path, { recursive: true, force: true });
  mkdirSync(path, { recursive: true });
  if (isolated) {
    chownSync(path, 1000, 1000);
    chmodSync(path, 0o700);
  }
}
export async function collectNavigation({ binding, scope, cwd, output, env, browserModule, isolated }) {
  const source = join(realpathSync(cwd), binding.contract.build);
  try {
    if (realpathSync(source) !== source || existsSync(output)) return missingNavigation(binding, scope);
    artifactDigest(source);
    cpSync(source, output, { recursive: true });
  } catch {
    return missingNavigation(binding, scope);
  }
  return observeNavigation({ binding, scope, cwd, build: source, browserModule, env, isolated });
}
