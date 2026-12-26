import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const pin = 'ed2487af486621929cf57a9e6e70a6aa582fcae896aec74489166230f45cebed';
export function manifest(root) {
  const bytes = readFileSync(join(root, 'worker.json'));
  if (sha(bytes) !== pin) throw Error('Python worker manifest digest mismatch');
  return JSON.parse(bytes);
}

export function verify(root) {
  const { files, producer } = manifest(root);
  for (const dir of ['worker', 'observation']) {
    const path = join(root, dir);
    if (!lstatSync(path).isDirectory() || readdirSync(path).some(f => !files[dir + '/' + f]))
      throw Error('Unexpected Python kit entry in ' + dir);
  }
  for (const [file, info] of Object.entries(files)) {
    const path = join(root, file);
    if (!existsSync(path) || !lstatSync(path).isFile() || sha(readFileSync(path)) !== info.sha256)
      throw Error('Python kit pin mismatch for ' + file);
  }
  const runtime = join(root,'.venv/bin/python');
  if (!existsSync(runtime)) throw Error('Missing required Python 3.14.3 runtime');
  const tools = Object.fromEntries(readFileSync(join(root, 'tools.sha256'), 'utf8').trim()
    .split('\n').map(line => line.split(/\s+/).reverse()));
  if (sha(readFileSync(runtime)) !== tools['python3.14']) throw Error('Python runtime digest mismatch');
  return { producer, worker: pin, lock: files['uv.lock'].sha256, tools };
}
