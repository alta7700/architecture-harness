import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createClient } from '@hey-api/openapi-ts';
import { tsImport } from 'tsx/esm/api';
import openapiTS, { astToString } from 'openapi-typescript';
import { differences, generateSdk, outputTree, writeTree } from './storefront-sdk.mjs';

const binding = JSON.parse(readFileSync('.architecture/contracts.json'));
const { createLibrary } = await tsImport('../apps/api/src/app/routes.ts', import.meta.url);
const inert = () => {
  throw Error('Rendering executed a handler');
};
const operations = Object.fromEntries(
  Object.entries(binding.operations).map(([owner, names]) => [
    owner,
    Object.fromEntries(names.map((name) => [name, inert]))
  ])
);
const doc = createLibrary(operations).getOpenAPI31Document(binding.document);
const schema = JSON.stringify(doc, null, 2) + '\n';
const sdk = await generateSdk(doc, createClient);
const dir = binding.storefront.sdk;
const files = { [binding.schema]: schema };
if (binding.clientTypes) files[binding.clientTypes] = binding.preamble + astToString(await openapiTS(doc));
if (process.argv.includes('--check')) {
  const changed = differences(sdk, outputTree(dir)).map((p) => dir + '/' + p);
  for (const [file, bytes] of Object.entries(files))
    if (readFileSync(file, 'utf8') !== bytes) changed.push(file);
  if (changed.length) throw Error('Stale contract output: ' + changed.join(', '));
} else {
  rmSync(dir, { recursive: true, force: true });
  writeTree(dir, sdk);
  for (const [file, bytes] of Object.entries(files)) writeFileSync(file, bytes);
}
