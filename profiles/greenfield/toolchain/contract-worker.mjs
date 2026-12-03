// Each mode runs in a separate disposable container. Only the renderer imports project code.
import { readFileSync, writeFileSync, cpSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const requireTool = createRequire('/toolchain/package.json');
const request = JSON.parse(readFileSync(0, 'utf8'));
const root = '/scratch/project';
cpSync('/source', root, { recursive: true });
symlinkSync('/toolchain/node_modules', join(root, 'node_modules'));
process.chdir(root);
if (request.mode === 'render') {
  const [file, name] = request.binding.registry.split('#');
  const registry = await import(pathToFileURL(join(root, file)));
  const operations = Object.fromEntries(
    Object.entries(request.binding.operations).map(([owner, names]) => [
      owner,
      Object.fromEntries(
        names.map((n) => [
          n,
          () => {
            throw Error('Contract rendering executed a handler');
          }
        ])
      )
    ])
  );
  const app = registry[name](operations);
  const doc = app.getOpenAPI31Document(request.binding.document);
  process.stdout.write(JSON.stringify(doc));
} else if (request.mode === 'types') {
  const { default: generator, astToString } = requireTool('openapi-typescript');
  const types = request.binding.preamble + astToString(await generator(request.document));
  process.stdout.write(JSON.stringify({ types }));
} else if (request.mode === 'compile') {
  writeFileSync(join(root, request.binding.clientTypes), request.types);
  const result = spawnSync(
    process.execPath,
    [
      requireTool.resolve('typescript/bin/tsc'),
      '-p',
      request.binding.clientConfig,
      '--noEmit',
      '--pretty',
      'false'
    ],
    { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024 }
  );
  process.stdout.write(
    JSON.stringify({ exit: result.status, diagnostic: (result.stdout ?? '') + (result.stderr ?? '') })
  );
} else throw Error('Unsupported contract worker');
