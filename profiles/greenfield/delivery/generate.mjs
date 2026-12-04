import { mkdirSync,writeFileSync } from 'node:fs';
import { dirname,join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from './policy.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here,'../../..');
const output = process.argv[2];
if (!output || process.argv.length !== 3) throw Error('Usage: generate.mjs NEW_WORKFLOW_DIRECTORY');
mkdirSync(output,{recursive:true});
const revision = git(root,['rev-parse','HEAD']);
for (const name of ['delivery-application','delivery-verify','delivery-control']) {
  const source = git(root,['show',revision + ':profiles/greenfield/delivery/workflows/' + name + '.yml']);
  if (!source.includes('HARNESS_KIT_REVISION')) throw Error('Missing immutable kit pin');
  writeFileSync(join(output,name + '.yml'),source.replaceAll('HARNESS_KIT_REVISION',revision)+'\n',{flag:'wx'});
}
