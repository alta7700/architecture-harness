import { createHash } from 'node:crypto';
import { createReadStream, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha } from './policy.mjs';

const [dir, source, tree] = process.argv.slice(2);
const digest = createHash('sha256');
for await (const chunk of createReadStream(join(dir, 'candidate.tar'))) digest.update(chunk);
writeFileSync(
  join(dir, 'build.json'),
  JSON.stringify({ source: sha(source), tree: sha(tree), digest: 'sha256:' + digest.digest('hex') }) + '\n'
);
