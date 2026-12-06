// Each mode runs in a separate disposable container. Only the renderer imports project code.
import { readFileSync, writeFileSync, cpSync, symlinkSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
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
} else if (request.mode === 'storefront-sdk') {
  const { generateSdk } = await import('./storefront-sdk.mjs');
  const manifestPath = requireTool.resolve('@hey-api/openapi-ts/package.json');
  const manifest = JSON.parse(readFileSync(manifestPath));
  const { createClient } = await import(
    pathToFileURL(join(dirname(manifestPath), manifest.exports['.'].import))
  );
  const generated = await generateSdk(request.document, createClient);
  process.stdout.write(JSON.stringify({ generated }));
} else if (request.mode === 'storefront-compile') {
  const { writeTree } = await import('./storefront-sdk.mjs');
  const binding = request.binding.storefront;
  const destination = join(root, binding.sdk);
  rmSync(destination, { recursive: true, force: true });
  writeTree(destination, request.generated);
  const workspace = join(root, binding.root);
  const pkg = requireTool.resolve('astro/package.json');
  const manifest = JSON.parse(readFileSync(pkg, 'utf8'));
  const sync = spawnSync(process.execPath, [join(dirname(pkg), manifest.bin.astro ?? manifest.bin), 'sync'], {
    cwd: workspace,
    encoding: 'utf8',
    timeout: 35000
  });
  if (sync.status !== 0) throw Error('Astro sync failed: ' + (sync.stderr || sync.stdout));
  // Use the same language service as astro check and record each file after its diagnostics complete.
  const checkRequire = createRequire(requireTool.resolve('@astrojs/check'));
  const { AstroCheck } = checkRequire('@astrojs/language-server');
  const checker = new AstroCheck(
    workspace,
    checkRequire.resolve('typescript'),
    join(workspace, 'tsconfig.json')
  );
  const roots = checker.linter.getRootFileNames().filter((file) => !/\.(?:vue|svelte)$/.test(file));
  const covered = [],
    diagnostics = [];
  let exit = 0;
  for (const file of roots) {
    const result = await checker.lint({ fileNames: [file] });
    if (result.status !== 'completed' || result.fileChecked !== 1) continue;
    covered.push(relative(root, file));
    if (result.errors) {
      exit = 1;
      for (const entry of result.fileResult) diagnostics.push(entry.text);
    }
  }
  process.stdout.write(JSON.stringify({ exit, covered, diagnostic: diagnostics.join('\n') }));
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
      'false',
      ...(request.binding.storefront ? ['--listFiles'] : [])
    ],
    { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024 }
  );
  const lines = (result.stdout ?? '').split('\n');
  const covered = lines.filter((line) => line.startsWith(root + '/')).map((file) => relative(root, file));
  const diagnostic =
    lines.filter((line) => !line.startsWith('/') || /error TS\d+/.test(line)).join('\n') +
    (result.stderr ?? '');
  process.stdout.write(JSON.stringify({ exit: result.status, covered, diagnostic }));
} else throw Error('Unsupported contract worker');
