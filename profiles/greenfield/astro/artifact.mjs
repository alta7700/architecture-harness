import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function artifactDigest(root) {
  const hash = createHash('sha256');
  const files = [];
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw Error('Unsupported published artifact entry ' + entry.name);
    files.push(join(entry.parentPath, entry.name).slice(root.length + 1));
  }
  for (const name of files.sort()) {
    const data = readFileSync(join(root, name));
    hash.update(JSON.stringify([name, data.length]));
    hash.update(data);
  }
  if (!files.includes('index.html')) throw Error('Published storefront lacks index.html');
  return hash.digest('hex');
}
