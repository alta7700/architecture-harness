import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const root = join(import.meta.dirname, '../..');
export const git = (...args) => execFileSync('git', args, {
  cwd: root, env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' }
});
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export function manifest(producer) {
  const sources = {
    'first-loan.bundle': 'examples/python-library-history/first-loan.bundle',
    'pyproject.toml': 'examples/python-library/pyproject.toml',
    'uv.lock': 'examples/python-library/uv.lock',
    'tools.sha256': 'examples/python-library/tools.sha256'
  };
  for (const [prefix, directory] of [['worker', 'worker'], ['observation', 'evidence/observation']]) {
    const dir = 'profiles/python/' + directory;
    for (const path of git('ls-tree', '-r', '--name-only', producer, '--', dir).toString().trim().split('\n')) {
      const file = path.slice(dir.length + 1);
      if (!/^[a-z]+\.(json|py)$/.test(file)) throw Error('Unexpected packaged file ' + path);
      sources[prefix + '/' + file] = path;
    }
  }
  return { producer, files: Object.fromEntries(Object.entries(sources).map(([name, path]) =>
    [name, { path, sha256: sha(git('show', producer + ':' + path)) }])) };
}

if (process.argv[1] === import.meta.filename) {
  console.log(JSON.stringify(manifest(process.argv[2]), null, 2));
}
