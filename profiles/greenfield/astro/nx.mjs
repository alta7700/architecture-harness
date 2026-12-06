import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function nxSettings(project, layout) {
  const write = (file, data) => writeFileSync(join(project, file), JSON.stringify(data, null, 2) + '\n');
  const read = (file) => JSON.parse(readFileSync(new URL('../delivery/nx/overlay/' + file, import.meta.url)));
  const settings = read('nx.json'),
    definition = read('project.json'),
    policy = read('.architecture/nx-tasks.json');
  const inp = settings.namedInputs,
    targets = definition.targets;
  if (layout === 'astro') {
    for (const name of ['web-types', 'web-build', 'ui']) delete targets[name];
    delete policy.requiredFiles.ui;
  }
  inp.contract = [
    '{workspaceRoot}/apps/api/src/**/presentation/**/*',
    '{workspaceRoot}/apps/api/src/app/routes.ts',
    '{workspaceRoot}/apps/api/src/app/http.ts',
    '{workspaceRoot}/contracts/openapi.json',
    '{workspaceRoot}/apps/site/src/generated/**/*',
    '{workspaceRoot}/apps/web/src/api.generated.ts'
  ];
  inp.site = ['{workspaceRoot}/apps/site/src/**/*', '{workspaceRoot}/apps/site/public/**/*'];
  inp.edition = ['{workspaceRoot}/apps/api/src/modules/catalog/application/editions.ts'];
  inp.shared.push(
    '{workspaceRoot}/apps/site/astro.config.mjs',
    '{workspaceRoot}/apps/site/package.json',
    '{workspaceRoot}/apps/site/tsconfig.json'
  );
  targets['site-types'] = {
    command: 'npm run check -w @library/storefront',
    inputs: ['site', 'contract', 'shared'],
    cache: true
  };
  targets['site-pages'] = {
    command: 'node scripts/exercise.mjs',
    inputs: ['site', 'contract', 'edition', 'shared'],
    cache: false
  };
  policy.storefrontEvidenceTarget = 'site-pages';
  policy.targets = Object.keys(targets);
  policy.requiredFiles['site-pages'] = ['apps/site/src/pages/**/*.astro', 'scripts/exercise.mjs'];
  policy.affectedPaths.push('apps/site/src/**/*', 'apps/site/public/**/*');
  policy.protectedInputs.push(
    'apps/site/astro.config.mjs',
    'apps/site/route-inventory.mjs',
    'scripts/exercise.mjs',
    'scripts/host.mjs',
    'scripts/storefront-contracts.mjs',
    'scripts/storefront-sdk.mjs'
  );
  write('nx.json', settings);
  write('project.json', definition);
  write('.architecture/nx-tasks.json', policy);
}
