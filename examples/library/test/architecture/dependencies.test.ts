import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Reviewed direct imports in this reference tree. A leading "type " means the
// target disappears entirely from the emitted module. This is a local fixture.
const bindings: Record<string, string[]> = {
  'app/server': ['@hono/node-server', 'app/bootstrap/library', 'infrastructure/postgres/pool', 'app/http'],
  'infrastructure/postgres/pool': ['pg'],
  'app/http': ['app/routes', '@hono/node-server/serve-static', 'node:path', 'node:url'],
  'app/routes': ['@hono/zod-openapi', 'modules/catalog/public', 'modules/storage/public'],
  'infrastructure/http/contract': ['@hono/zod-openapi', 'hono/http-exception'],
  'app/bootstrap/library': [
    'type pg',
    'modules/catalog/public',
    'app/bootstrap/storage',
    'infrastructure/postgres/transactions'
  ],
  'app/bootstrap/storage': [
    'type modules/catalog/public',
    'type infrastructure/postgres/transactions',
    'modules/storage/public'
  ],
  'infrastructure/postgres/transactions': ['type pg'],
  'infrastructure/postgres/unit-of-work': ['infrastructure/postgres/transactions'],
  'modules/catalog/public': [
    'type infrastructure/postgres/transactions',
    'modules/catalog/infrastructure/postgres-catalog',
    'type modules/catalog/application/operations',
    'modules/catalog/presentation/http/routes'
  ],
  'modules/catalog/application/operations': [],
  'modules/catalog/infrastructure/postgres-catalog': [
    'type modules/catalog/application/operations',
    'type infrastructure/postgres/transactions'
  ],
  'modules/catalog/presentation/http/routes': [
    '@hono/zod-openapi',
    'infrastructure/http/contract',
    'type modules/catalog/application/operations'
  ],
  'modules/storage/public': [
    'type infrastructure/postgres/transactions',
    'modules/storage/application/move-copy',
    'modules/storage/application/accept-copy',
    'type modules/storage/application/operations',
    'modules/storage/infrastructure/postgres-shelf',
    'modules/storage/infrastructure/postgres-unit-of-work',
    'modules/storage/presentation/http/routes'
  ],
  'modules/storage/application/move-copy': ['modules/storage/domain/shelf'],
  'modules/storage/application/operations': [
    'type modules/storage/application/move-copy',
    'type modules/storage/application/accept-copy',
    'type modules/storage/application/read-shelf'
  ],
  'modules/storage/application/accept-copy': ['modules/storage/domain/shelf'],
  'modules/storage/application/read-shelf': [],
  'modules/storage/domain/shelf': [],
  'modules/storage/infrastructure/postgres-shelf': [
    'type modules/storage/application/move-copy',
    'type infrastructure/postgres/transactions',
    'type modules/storage/application/accept-copy',
    'type modules/storage/application/read-shelf'
  ],
  'modules/storage/infrastructure/postgres-unit-of-work': [
    'type modules/storage/application/move-copy',
    'infrastructure/postgres/unit-of-work',
    'type infrastructure/postgres/transactions',
    'type modules/storage/application/accept-copy',
    'modules/storage/infrastructure/postgres-shelf'
  ],
  'modules/storage/presentation/http/routes': [
    '@hono/zod-openapi',
    'infrastructure/http/contract',
    'type modules/storage/application/operations'
  ],
  'web/api': ['openapi-fetch', 'type web/api.generated'],
  'web/api.generated': [],
  'web/Intake': ['react', 'web/api'],
  'web/ShelfDesk': [
    'react',
    'web/api',
    'web/Intake',
    'web/useIntakeRecovery',
    'web/MoveCopy',
    'web/MoveRecovery'
  ],
  'web/MoveCopy': ['react', 'web/api'],
  'web/MoveRecovery': ['react', 'web/api', 'type web/MoveCopy'],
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
  'scripts/setup': [
    'node:crypto',
    'node:fs/promises',
    'node:url',
    'node-pg-migrate',
    'infrastructure/postgres/pool',
    'scripts/check-baseline'
  ],
  'scripts/check-baseline': ['type pg'],
  'db/migrations/001-baseline.mjs': ['node:crypto', 'node:fs/promises'],
  'scripts/contracts': ['node:fs/promises', 'openapi-typescript', 'app/routes']
};

const root = fileURLToPath(new URL('../../', import.meta.url));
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
  for (const sub of ['apps/api/src', 'apps/web/src', 'scripts', 'db/migrations']) {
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
    ['apps/api/src/modules/storage/domain/shelf.ts', "import type { Pool } from 'pg';"],
    ['apps/api/src/modules/storage/application/read-shelf.ts', "type Driver = import('pg').Pool;"],
    [
      'apps/api/src/infrastructure/postgres/transactions.ts',
      "export { createStorage } from '../../modules/storage/public.ts';"
    ],
    [
      'apps/api/src/app/bootstrap/storage.ts',
      "import '../../modules/storage/infrastructure/postgres-shelf.ts';"
    ],
    [
      'apps/api/src/modules/storage/infrastructure/postgres-shelf.ts',
      "import { type SqlSession as Db } from '../../../infrastructure/postgres/transactions.ts';"
    ],
    ['apps/api/src/app/routes.ts', "import '../modules/storage/presentation/http/routes.ts';"],
    ['apps/api/src/modules/storage/domain/shelf.ts', "import '../presentation/http/routes.ts';"],
    ['apps/web/src/api.ts', "import '../../../db/collection.json';"],
    ['scripts/contracts.ts', "import '../apps/api/src/infrastructure/postgres/pool.ts';"]
  ]) {
    const file = join(root, path),
      source = readFileSync(file, 'utf8');
    assert.throws(() => verify(file, source + '\n' + extra), assert.AssertionError);
  }
});

test('the dependency inventory permits a graph-clean capacity defect and the domain oracle detects it', async () => {
  const file = join(root, 'apps/api/src/modules/storage/domain/shelf.ts');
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
