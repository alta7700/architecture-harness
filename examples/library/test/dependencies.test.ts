import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Reviewed direct imports in this reference tree. A leading "type " means the
// target disappears entirely from the emitted module. This is a local fixture.
const bindings: Record<string, string[]> = {
  server: ['@hono/node-server', 'bootstrap/library', 'database', 'http'],
  database: ['pg'],
  http: ['app', '@hono/node-server/serve-static', 'hono/http-exception', 'node:path', 'node:url'],
  app: ['@hono/zod-openapi', 'type catalog/public', 'type storage/public'],
  'bootstrap/library': [
    'type pg',
    'catalog/public',
    'bootstrap/storage',
    'infrastructure/postgres/transactions'
  ],
  'bootstrap/storage': ['type catalog/public', 'type infrastructure/postgres/transactions', 'storage/public'],
  'infrastructure/postgres/transactions': ['type pg'],
  'catalog/public': ['type infrastructure/postgres/transactions', 'catalog/infrastructure/postgres-catalog'],
  'catalog/infrastructure/postgres-catalog': ['type infrastructure/postgres/transactions'],
  'storage/public': [
    'type infrastructure/postgres/transactions',
    'storage/application/accept-copy',
    'type storage/application/read-shelf',
    'storage/infrastructure/postgres-shelf',
    'storage/infrastructure/postgres-unit-of-work'
  ],
  'storage/application/accept-copy': ['storage/domain/shelf'],
  'storage/application/read-shelf': [],
  'storage/domain/shelf': [],
  'storage/infrastructure/postgres-shelf': [
    'type infrastructure/postgres/transactions',
    'type storage/application/accept-copy',
    'type storage/application/read-shelf'
  ],
  'storage/infrastructure/postgres-unit-of-work': [
    'type infrastructure/postgres/transactions',
    'type storage/application/accept-copy',
    'storage/infrastructure/postgres-shelf'
  ],
  'web/api': ['openapi-fetch', 'type web/api.generated'],
  'web/api.generated': [],
  'web/Intake': ['react', 'web/api'],
  'web/ShelfDesk': ['react', 'web/api', 'web/Intake', 'web/useIntakeRecovery'],
  'web/useIntakeRecovery': ['react', 'type web/api'],
  'web/main': [
    'react',
    'react-dom/client',
    'web/api',
    'web/ShelfDesk',
    'web/style.css',
    '@fontsource/pt-serif/latin-400.css',
    '@fontsource/pt-serif/cyrillic-400.css',
    '@fontsource-variable/inter/wght.css'
  ],
  'scripts/setup': ['node:crypto', 'node:fs/promises', 'database', 'db/collection.json'],
  'scripts/contracts': ['node:fs/promises', 'openapi-typescript', 'app']
};

const root = fileURLToPath(new URL('../', import.meta.url));
function compiler(project: string) {
  const path = join(root, 'apps', project, 'tsconfig.json');
  const config = ts.readConfigFile(path, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(path)).options;
}
const configs = { api: compiler('api'), web: compiler('web') };
function name(file: string) {
  return relative(root, file)
    .replace(/^apps\/api\/src\//, '')
    .replace(/^apps\/web\/src\//, 'web/')
    .replace(/\.tsx?$/, '');
}

function imports(file: string, source: string) {
  const refs = new Set<string>();
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function literal(node: ts.Node | undefined) {
    if (!node || !ts.isStringLiteralLike(node)) throw Error('Unclassified module reference in ' + name(file));
    refs.add(node.text);
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) literal(node.moduleSpecifier);
    } else if (ts.isImportTypeNode(node)) {
      if (!ts.isLiteralTypeNode(node.argument)) throw Error('Unclassified import type');
      literal(node.argument.literal);
    } else if (ts.isExternalModuleReference(node)) literal(node.expression);
    else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    )
      literal(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return refs;
}
function directEdges(file: string, source: string) {
  const options = name(file).startsWith('web/') ? configs.web : configs.api;
  // Preserve JSX here so this inventory describes explicit source dependencies.
  const js = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { ...options, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve }
  }).outputText;
  const runtime = imports(file, js);
  const edges = new Set<string>();
  for (const specifier of imports(file, source)) {
    const target = ts.resolveModuleName(specifier, file, options, ts.sys).resolvedModule;
    let key = specifier;
    if (target && !target.resolvedFileName.includes('/node_modules/')) key = name(target.resolvedFileName);
    else if (specifier.startsWith('.')) {
      const asset = resolve(dirname(file), specifier);
      if (!existsSync(asset)) throw Error('Unresolved import ' + specifier);
      key = name(asset);
    }
    edges.add((runtime.has(specifier) ? '' : 'type ') + key);
  }
  return [...edges].sort();
}
function verify(file: string, source: string) {
  const expected = bindings[name(file)];
  assert.ok(expected, 'Unclassified production file ' + name(file));
  assert.deepEqual(directEdges(file, source), [...expected].sort(), name(file));
}
test('reviewed source and emitted dependencies cover both applications and administrative scripts', () => {
  const seen: string[] = [];
  for (const sub of ['apps/api/src', 'apps/web/src', 'scripts']) {
    const dir = join(root, sub);
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
      const file = join(entry.parentPath, entry.name);
      verify(file, readFileSync(file, 'utf8'));
      seen.push(name(file));
    }
  }
  assert.deepEqual(seen.sort(), Object.keys(bindings).sort());
});
test('reference boundaries reject adverse changes even when the import erases', () => {
  for (const [path, extra] of [
    ['apps/api/src/storage/domain/shelf.ts', "import type { Pool } from 'pg';"],
    ['apps/api/src/storage/application/read-shelf.ts', "type Driver = import('pg').Pool;"],
    [
      'apps/api/src/infrastructure/postgres/transactions.ts',
      "export { createStorage } from '../../storage/public.ts';"
    ],
    ['apps/api/src/bootstrap/storage.ts', "import '../storage/infrastructure/postgres-shelf.ts';"],
    ['apps/api/src/app.ts', "import { type StorageOperations as Ops } from './storage/public.ts';"],
    ['apps/web/src/api.ts', "import '../../../db/collection.json';"],
    ['scripts/contracts.ts', "import '../apps/api/src/database.ts';"]
  ]) {
    const file = join(root, path),
      source = readFileSync(file, 'utf8');
    assert.throws(() => verify(file, source + '\n' + extra), assert.AssertionError);
  }
});

test('the dependency inventory permits a graph-clean capacity defect and the domain oracle detects it', async () => {
  const file = join(root, 'apps/api/src/storage/domain/shelf.ts');
  const source = readFileSync(file, 'utf8');
  const mutant = source.replace('shelf.occupied >= shelf.capacity', 'shelf.occupied > shelf.capacity');
  assert.notEqual(mutant, source);
  verify(file, mutant);
  async function checkCapacity(code: string) {
    const { outputText } = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.ESNext } });
    const module = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
    assert.deepEqual(module.placeCopy({ shelfId: 'A', capacity: 1, occupied: 1 }, 'book'), {
      accepted: false,
      code: 'SHELF_FULL'
    });
  }
  await checkCapacity(source);
  await assert.rejects(checkCapacity(mutant), assert.AssertionError);
});
