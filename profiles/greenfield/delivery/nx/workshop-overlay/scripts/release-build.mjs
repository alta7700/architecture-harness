import { cpSync, copyFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

const output = process.env.HARNESS_RELEASE_DIR;
if (!output || !isAbsolute(output))
  throw Error('Set HARNESS_RELEASE_DIR to the existing release staging directory');
cpSync(new URL('../packages/desk/dist/', import.meta.url), join(output, 'desk'), { recursive: true });
copyFileSync(new URL('../contracts/openapi.json', import.meta.url), join(output, 'openapi.json'));
