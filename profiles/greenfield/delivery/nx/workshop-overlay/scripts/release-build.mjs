import { cpSync, copyFileSync, mkdirSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

// Vite already supplies this compiler in the accepted npm lock. Resolve its own dependency.
const require = createRequire(resolve('package.json'));
const { build, version } = createRequire(require.resolve('vite/package.json'))('esbuild');
if (version !== '0.28.2') throw Error('Expected the accepted Vite compiler esbuild 0.28.2');

const output = process.env.HARNESS_RELEASE_DIR;
if (!output || !isAbsolute(output))
  throw Error('Set HARNESS_RELEASE_DIR to the existing release staging directory');
const options = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  external: ['pg-native'],
  logLevel: 'warning'
};
await build({
  ...options,
  entryPoints: ['packages/service/src/app/server.ts'],
  format: 'cjs',
  outfile: join(output, 'service.cjs')
});
mkdirSync(join(output, 'scripts'), { recursive: true });
await build({
  ...options,
  entryPoints: ['scripts/migrate.mjs'],
  format: 'esm',
  outfile: join(output, 'scripts/migrate.mjs'),
  banner: {
    js: "import { createRequire as createRuntimeRequire } from 'node:module'; const require = createRuntimeRequire(import.meta.url);"
  }
});
cpSync('db', join(output, 'db'), { recursive: true });
cpSync('packages/desk/dist', join(output, 'desk'), { recursive: true });
copyFileSync('contracts/openapi.json', join(output, 'openapi.json'));
