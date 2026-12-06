import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function extendLibraryTests(project, layout) {
  function edit(file, replace) {
    const path = join(project, file);
    writeFileSync(path, replace(readFileSync(path, 'utf8')));
  }
  edit('test/contract/http/routes.test.ts', (s) =>
    s
      .replace('five public operations', 'adopted public operations')
      .replace(
        "'GET /v1/books',",
        "'GET /v1/books',\n    'GET /v1/editions/:edition/categories/:category/products',\n    'GET /v1/editions/:edition/products',\n    'GET /v1/editions/:edition/products/:slug',"
      )
  );
  edit('test/integration/postgres/intake.test.ts', (s) =>
    s.replace(
      "'get /v1/books',",
      "'get /v1/books',\n      'get /v1/editions/{edition}/categories/{category}/products',\n      'get /v1/editions/{edition}/products',\n      'get /v1/editions/{edition}/products/{slug}',"
    )
  );
  edit('test/contract/http/offline.test.ts', (s) =>
    s.replace('scripts/contracts.ts', 'scripts/storefront-contracts.mjs')
  );
  edit('test/architecture/dependencies.test.ts', (s) => {
    s = s.replace(
      "  'modules/catalog/public': [",
      "  'modules/catalog/public': [\n    'modules/catalog/application/editions', 'modules/catalog/presentation/http/publications',"
    );
    s = s.replace(
      'const root =',
      `Object.assign(bindings,{
      'modules/catalog/application/editions':['node:crypto'],
      'modules/catalog/presentation/http/publications':['@hono/zod-openapi','infrastructure/http/contract','type modules/catalog/application/editions'],
      'scripts/host.mjs':['node:fs','node:path','node:http','node:url'],
      'scripts/storefront-contracts.mjs':['node:fs','@hey-api/openapi-ts','tsx/esm/api','openapi-typescript','scripts/storefront-sdk.mjs'],
      'scripts/storefront-sdk.mjs':['node:fs','node:os','node:path'],
      'scripts/exercise.mjs':['scripts/host.mjs','node:assert/strict','node:child_process','node:crypto','node:http','node:fs','node:os','node:path','playwright','tsx/esm/api']
    });
    const root =`
    );
    if (layout === 'astro')
      s = s
        .replace("web: compiler('web')", "web: compiler('api')")
        .replace("'apps/api/src', 'apps/web/src', 'scripts'", "'apps/api/src', 'scripts'")
        .replace("    ['apps/web/src/api.ts', \"import '../../../db/collection.json';\"],", '')
        .replace(
          'const root =',
          'for (const name of Object.keys(bindings)) if(name.startsWith("web/")) delete bindings[name];\nconst root ='
        );
    return s;
  });
  const path = join(project, 'biome.json'),
    config = JSON.parse(readFileSync(path));
  config.files.includes.push('!**/generated', '!**/.astro');
  writeFileSync(path, JSON.stringify(config, null, 2) + '\n');
}
