import { readFileSync, writeFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';

export function bind(project, installation, layout) {
  const read = (p) => JSON.parse(readFileSync(join(project, p)));
  const write = (p, data) => writeFileSync(join(project, p), JSON.stringify(data, null, 2) + '\n');
  const policy = read('.architecture/project.json');
  const site = 'apps/site/src',
    workspaces = policy.greenfield.workspaces;
  policy.profile = 'greenfield-astro@0.1.0';
  if (layout === 'astro') {
    policy.roots = policy.roots.filter((p) => p !== 'apps/web/src');
    delete policy.contexts.Desk;
    policy.budgets = policy.budgets.filter((b) => b.scope !== 'apps/web/src');
    policy.layers.browser.roots = [];
    policy.greenfield.assets = [];
    policy.greenfield.workspaces = workspaces.filter((w) => w.role !== 'react');
  }
  policy.roots.push(site);
  policy.contexts.Storefront = { root: site, publicEntry: site + '/pages/index.astro', role: 'entry' };
  policy.layers.browser.roots.push(site);
  policy.budgets.push({
    scope: site,
    metric: 'max-function-cyclomatic-complexity',
    severity: 'warning',
    threshold: 10
  });
  policy.greenfield.workspaces.push({
    role: 'astro',
    root: site,
    manifest: 'apps/site/package.json',
    config: 'apps/site/tsconfig.json'
  });
  policy.greenfield.assets.push(site + '/catalog.css', 'apps/site/public/books.png');
  policy.greenfield.generatedRoot = site + '/generated';
  policy.greenfield.protectedInputs.push(
    'apps/site/astro.config.mjs',
    'apps/site/route-inventory.mjs',
    'scripts/exercise.mjs',
    'scripts/host.mjs',
    'scripts/storefront-contracts.mjs',
    'scripts/storefront-sdk.mjs',
    'project.json',
    'nx.json',
    '.architecture/nx-tasks.json'
  );
  policy.greenfield.toolchain = JSON.parse(readFileSync(join(installation, 'toolchain.json')));
  cpSync(join(installation, 'runner.json'), join(project, '.architecture/runner.json'));
  cpSync(
    join(installation, 'node_modules/architecture-harness/npm-shrinkwrap.json'),
    join(project, policy.runnerLock)
  );
  write('.architecture/project.json', policy);
  // Only the disposable transaction observer needs this column to witness the foreign-write control.
  const probes = read('.architecture/transaction-probes.json');
  probes.grants += ' GRANT USAGE ON SCHEMA catalog TO probe; GRANT UPDATE (title) ON catalog.books TO probe;';
  write('.architecture/transaction-probes.json', probes);
  const own = read('.architecture/ownership.json');
  const installed = JSON.parse(
    readFileSync(join(installation, 'node_modules/architecture-harness/package.json'))
  );
  if (installed.version === '0.3.0')
    own.databaseSchema = {
      version: 1,
      schemaSha256: '62d2ce79419d9e22cdbb5fcc734fa74db4d9fbf1df5736d29faef019c38d1269',
      businessSchemaSha256: '543e5477dfc4064cbe7238e98f12d10c3996c8628d473a9e8e8cbc97d0ed9a0b'
    };
  if (!own.externals?.includes('node:crypto')) {
    if (Array.isArray(own.externals)) own.externals.push('node:crypto');
  }
  write('.architecture/ownership.json', own);
}
