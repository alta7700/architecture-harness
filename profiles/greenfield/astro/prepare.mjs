import { extendLibraryTests } from './fixture-tests.mjs';
import { nxSettings } from './nx.mjs';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = dirname(fileURLToPath(import.meta.url));
export function prepare(target, layout) {
  if (!['astro', 'mixed'].includes(layout) || existsSync(target))
    throw Error('Select a new directory and astro or mixed layout');
  execFileSync('git', [
    'clone',
    '-q',
    '-b',
    'feature/move-copy-between-shelves',
    resolve(kit, '../../../examples/library-history/library.bundle'),
    target
  ]);
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: target, encoding: 'utf8' }).trim();
  if (base !== 'dee9f806b678cadf68465ccc08edc81aa3ab995a')
    throw Error('Unexpected reference library revision');
  const copy = (from, to) =>
    cpSync(join(kit, from), join(target, to), {
      recursive: true,
      filter: (path) =>
        !['node_modules', 'dist', '.astro', 'package-lock.json'].includes(path.split('/').at(-1))
    });
  function edit(file, before, after) {
    const path = join(target, file);
    const old = readFileSync(path, 'utf8');
    if (old.split(before).length !== 2) throw Error('Expected reference source changed: ' + file);
    writeFileSync(path, old.replace(before, after));
  }
  copy('site', 'apps/site');
  const api = 'apps/api/src/';
  const catalog = api + 'modules/catalog/';
  copy('reference/editions.ts', catalog + 'application/editions.ts');
  copy('reference/publications.ts', catalog + 'presentation/http/publications.ts');
  edit(
    catalog + 'public.ts',
    'import type { SqlSession }',
    "import { editionCatalog } from './application/editions.ts';\nexport { createPublications } from './presentation/http/publications.ts';\nimport type { SqlSession }"
  );
  edit(catalog + 'public.ts', '): CatalogOperations {', ') {');
  edit(
    catalog + 'public.ts',
    'return createCatalogQueries(sql);',
    'return { ...createCatalogQueries(sql), ...editionCatalog() };'
  );
  edit(
    api + 'app/routes.ts',
    'createCatalogRoutes, type CatalogOperations',
    'createCatalogRoutes, createPublications, type CatalogOperations'
  );
  edit(
    api + 'app/routes.ts',
    "Pick<CatalogOperations, 'listBooks'>",
    "Pick<CatalogOperations, 'listBooks'> & Parameters<typeof createPublications>[0]"
  );
  edit(
    api + 'app/routes.ts',
    "  api.route('/', createStorageRoutes(storage));",
    "  api.route('/', createStorageRoutes(storage));\n  api.route('/', createPublications(catalog));"
  );
  const apiConfig = JSON.parse(readFileSync(join(target, 'apps/api/tsconfig.json')));
  apiConfig.include = ['src'];
  writeFileSync(join(target, 'apps/api/tsconfig.json'), JSON.stringify(apiConfig, null, 2) + '\n');
  const registry = JSON.parse(readFileSync(join(target, '.architecture/contracts.json')));
  registry.operations.catalog.push('listProducts', 'getProduct', 'listCategoryProducts');
  registry.storefront = {
    root: 'apps/site',
    config: 'apps/site/astro.config.mjs',
    audit: 'apps/site/route-inventory.mjs',
    sdk: 'apps/site/src/generated',
    pages: [
      'apps/site/src/pages/index.astro',
      'apps/site/src/pages/products/[slug].astro',
      'apps/site/src/pages/sitemap.xml.ts'
    ],
    callers: {
      'apps/site/src/pages/index.astro': ['listProducts', 'listCategoryProducts'],
      'apps/site/src/pages/products/[slug].astro': ['getProduct', 'listProducts'],
      'apps/site/src/pages/sitemap.xml.ts': ['listProducts']
    },
    buildAdapter: 'apps/site/src/client/build.ts',
    browserAdapter: 'apps/site/src/client/filter.ts',
    apiOrigin: 'https://catalog.example',
    apiPath: '/v1/'
  };
  if (layout === 'astro') {
    rmSync(join(target, 'apps/web'), { recursive: true });
    delete registry.clientTypes;
    delete registry.clientConfig;
  }
  writeFileSync(join(target, '.architecture/contracts.json'), JSON.stringify(registry, null, 2) + '\n');
  const manifest = JSON.parse(readFileSync(join(target, 'package.json')));
  manifest.workspaces =
    layout === 'mixed' ? ['apps/api', 'apps/web', 'apps/site'] : ['apps/api', 'apps/site'];
  manifest.devDependencies.nx = '24.1.1';
  manifest.scripts['start:api'] = manifest.scripts.start;
  manifest.scripts.start = 'node scripts/host.mjs';
  manifest.scripts.typecheck =
    layout === 'mixed'
      ? 'tsc -p apps/api && tsc -p apps/web && npm run check -w @library/storefront'
      : 'tsc -p apps/api && npm run check -w @library/storefront';
  manifest.scripts.build =
    'npm run typecheck && npm run build -w @library/storefront' +
    (layout === 'mixed' ? ' && npm run build -w @library/web' : '');
  if (layout === 'astro') manifest.scripts.test = manifest.scripts.test.replace(' && npm run test:e2e', '');
  manifest.scripts['test:storefront'] = 'node scripts/exercise.mjs';
  manifest.scripts.contracts = 'node scripts/storefront-contracts.mjs';
  writeFileSync(join(target, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  copy('reference/storefront-contracts.mjs', 'scripts/storefront-contracts.mjs');
  copy('../toolchain/storefront-sdk.mjs', 'scripts/storefront-sdk.mjs');
  copy('reference/exercise.mjs', 'scripts/exercise.mjs');
  copy('reference/host.mjs', 'scripts/host.mjs');
  extendLibraryTests(target, layout);
  nxSettings(target, layout);
  const lock = join(kit, 'locks', layout + '.json');
  if (existsSync(lock)) cpSync(lock, join(target, 'package-lock.json'));
  return registry;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  prepare(resolve(process.argv[2]), process.argv[3]);
