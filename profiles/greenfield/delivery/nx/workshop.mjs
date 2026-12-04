import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

assert.equal(process.argv.length, 3, 'Supply the prepared workshop checkout');
const project = resolve(process.argv[2]);
const overlay = fileURLToPath(new URL('./workshop-overlay/', import.meta.url));
const current = JSON.parse(readFileSync(join(project, 'package.json')));
const expected = JSON.parse(readFileSync(join(overlay, 'package.json')));
delete expected.devDependencies.nx;
delete expected.scripts['delivery:build'];
assert.deepEqual(current, expected, 'Install the reference overlay on the original workshop manifest');
assert(!existsSync(join(project, 'nx.json')), 'Workshop already has an Nx configuration');
cpSync(overlay, project, { recursive: true });
console.log('Workshop application graph, inventory and locked Nx package prepared for review');
