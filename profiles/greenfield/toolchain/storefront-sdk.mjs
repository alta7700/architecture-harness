import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function outputTree(dir, prefix = '') {
  const tree = {};
  if (!existsSync(dir)) return tree;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(tree, outputTree(path, name + '/'));
    else if (entry.isFile()) tree[name] = readFileSync(path, 'utf8');
    else throw Error('Unexpected SDK output entry ' + name);
  }
  return tree;
}

export async function generateSdk(document, packageRoot) {
  const source = mkdtempSync(join(tmpdir(), 'hey-api-'));
  try {
    const input = join(source, 'openapi.json');
    const output = join(source, 'sdk');
    writeFileSync(input, JSON.stringify(document));
    const require = createRequire(join(packageRoot, 'package.json'));
    const manifestPath = require.resolve('@hey-api/openapi-ts/package.json');
    const manifest = JSON.parse(readFileSync(manifestPath));
    const { createClient } = await import(pathToFileURL(join(dirname(manifestPath), manifest.exports['.'].import)));
    await createClient({ input, output, configFile: false, logs: { level: 'silent' },
      plugins: ['@hey-api/typescript', '@hey-api/client-fetch', {name:'@hey-api/sdk',operations:{strategy:'flat'}}] });
    const tree = outputTree(output);
    if (!Object.hasOwn(tree,'sdk.gen.ts')) throw Error('Hey API did not generate named operations');
    return tree;
  } finally { rmSync(source, { recursive: true, force: true }); }
}

export function differences(expected, actual) {
  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort().filter(file => expected[file] !== actual[file]);
}

export function writeTree(dir, tree) {
  mkdirSync(dir, { recursive: true });
  for (const [file, content] of Object.entries(tree)) {
    const target = join(dir, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}
