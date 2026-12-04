import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from './policy.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const output = process.argv[2];
if (!output || process.argv.length !== 3) throw Error('Usage: generate.mjs NEW_WORKFLOW_DIRECTORY');
mkdirSync(output, { recursive: true });
const revision = git(root, ['rev-parse', 'HEAD']);
const names = ['delivery-application', 'delivery-verify', 'delivery-control'];
for (const name of names) {
  if (existsSync(join(output, name + '.yml'))) throw Error('A delivery workflow already exists: ' + name);
}
const files = names.map((name) => {
  const source = git(root, ['show', revision + ':profiles/greenfield/delivery/workflows/' + name + '.yml']);
  if (!source.includes('HARNESS_KIT_REVISION')) throw Error('Missing immutable kit pin');
  return { name, content: source.replaceAll('HARNESS_KIT_REVISION', revision) + '\n' };
});
for (const { name, content } of files) writeFileSync(join(output, name + '.yml'), content, { flag: 'wx' });
