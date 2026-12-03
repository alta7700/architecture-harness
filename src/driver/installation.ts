import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest } from '../core/public.js';

export function installedRunner() {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const sources = readdirSync(join(root, 'dist'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length));
  return digest(
    [...sources, 'npm-shrinkwrap.json', 'package.json'].sort().map((p) => [
      p,
      createHash('sha256')
        .update(readFileSync(join(root, p)))
        .digest('hex')
    ])
  );
}

export function verifyInstallation(bytes: Buffer) {
  const release = JSON.parse(bytes.toString());
  if (
    !release.producer?.repository ||
    !/^[0-9a-f]{40}$/.test(release.producer.revision) ||
    ![release.packageSha256, release.toolPackageSha256].every((v) => /^[a-f0-9]{64}$/.test(v)) ||
    release.installedSha256 !== installedRunner()
  )
    throw Error(
      'Installed greenfield runner differs from the accepted distribution or its immutable locator is missing'
    );
  return release;
}
