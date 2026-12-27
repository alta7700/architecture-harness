import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@hey-api/openapi-ts';
import { generateSdk, writeTree, differences, outputTree } from '../node_modules/architecture-harness-greenfield-tools/storefront-sdk.mjs';
import { sha } from '../python/integrity.mjs';

const root = import.meta.dirname;
const profile = ['service','returns'].includes(process.argv[3]) ? process.argv[3] : 'consumer';
const pin = JSON.parse(readFileSync(join(root,profile+'.json')));
const hash = tree => Object.fromEntries(Object.entries(tree).map(([path,body]) => [path,sha(body)]));
const generate = schema => generateSdk(schema, createClient);
const compile = dir => {
  const files = profile === 'consumer' ? ['caller.ts'] : ['caller.ts','list.ts'];
  if (profile === 'returns') files.push('return.ts');
  for(const name of files) copyFileSync(join(root,name),join(dir,name));
  writeFileSync(join(dir,'tsconfig.json'), JSON.stringify({ compilerOptions: {
    target:'ES2022', module:'CommonJS', strict:true, types:[], outDir:'build', noEmitOnError:true
  }, files }));
  const child = spawnSync(process.execPath, [join(root,'node_modules/typescript/bin/tsc'), '--pretty','false'],
    { cwd: dir, timeout:30000, encoding:'utf8' });
  if (child.status !== 0 && !child.stdout?.includes('error TS')) throw Error('Missing TypeScript result');
  return { exit:child.status, diagnostics:child.stdout };
};

if (process.argv[2] === 'install') {
  const tree = await generate(pin.schema);
  if (differences(pin.hashes,hash(tree)).length) throw Error('Pinned consumer regeneration mismatch');
  const dir = join(root,profile);
  writeTree(join(dir,'sdk'), tree);
  writeFileSync(join(dir,'package.json'),'{"type":"commonjs"}');
  const built = compile(dir);
  if (built.exit) throw Error(built.diagnostics);
} else {
  // Candidate output is typechecked in isolation. Only the pinned caller runs over HTTP.
  const dir = mkdtempSync('/private/tmp/ah-sdk-');
  try {
    const tree = await generate(JSON.parse(readFileSync(0)));
    writeTree(join(dir,'sdk'),tree);
    const hashes = hash(tree);
    const installed = hash(outputTree(join(root,profile,'sdk')));
    const stale = [...new Set([...differences(installed,hashes), ...differences(pin.hashes,installed)])].sort();
    console.log(JSON.stringify({ hashes, installed, stale, ...compile(dir) }));
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}
