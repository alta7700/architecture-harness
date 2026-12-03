// Inputs for a disposable counterfactual adoption of the accepted library.
export function libraryPolicy(toolchain) {
  const api = 'apps/api/src',
    web = 'apps/web/src',
    app = api + '/app',
    modules = api + '/modules';
  const infra = api + '/infrastructure',
    storage = modules + '/storage',
    catalog = modules + '/catalog';
  const context = (root, role, entry = root) => ({ root, role, publicEntry: entry });
  const contexts = {
    Catalog: context(catalog, 'business', catalog + '/public.ts'),
    Storage: context(storage, 'business', storage + '/public.ts'),
    Postgres: {
      ...context(infra + '/postgres', 'component', infra + '/postgres/pool.ts'),
      publicEntries: ['transactions.ts', 'unit-of-work.ts'].map((f) => infra + '/postgres/' + f)
    },
    Protocol: context(infra + '/http', 'component', infra + '/http/contract.ts'),
    Server: context(app + '/server.ts', 'entry'),
    Http: context(app + '/http.ts', 'entry'),
    Routes: context(app + '/routes.ts', 'entry'),
    Application: context(app + '/bootstrap/library.ts', 'entry'),
    AssembleStorage: context(app + '/bootstrap/storage.ts', 'assembly'),
    Desk: context(web, 'entry', web + '/main.tsx')
  };
  const consumerEdges = {
    Server: ['Http', 'Postgres', 'Application'],
    Http: ['Routes'],
    Routes: ['Catalog', 'Storage'],
    Application: ['Catalog', 'Postgres', 'AssembleStorage'],
    AssembleStorage: ['Storage', 'Postgres', 'Catalog'],
    Catalog: ['Protocol', 'Postgres'],
    Storage: ['Protocol', 'Postgres']
  };
  const layers = {
    domain: { roots: [storage + '/domain'], permits: [] },
    application: { roots: [catalog + '/application', storage + '/application'], permits: ['domain'] },
    infrastructure: {
      roots: [infra, catalog + '/infrastructure', storage + '/infrastructure'],
      permits: ['application', 'domain']
    },
    presentation: {
      roots: [catalog + '/presentation', storage + '/presentation'],
      permits: ['application', 'infrastructure']
    },
    public: {
      roots: [catalog + '/public.ts', storage + '/public.ts'],
      permits: ['infrastructure', 'application', 'presentation']
    },
    composition: { roots: [app], permits: ['infrastructure', 'public'] },
    browser: { roots: [web], permits: [] }
  };
  return {
    runnerLock: '.architecture/runner-shrinkwrap.json',
    schemaVersion: 1,
    profile: 'greenfield-typescript@0.1.0',
    roots: [api, web],
    contexts,
    permittedContextEdges: Object.entries(consumerEdges).flatMap(([a, targets]) =>
      targets.map((b) => [a, b])
    ),
    layers,
    budgets: [
      { scope: storage, metric: 'distinct-imported-contexts', threshold: 2, severity: 'warning' },
      { scope: web, metric: 'max-function-cyclomatic-complexity', threshold: 10, severity: 'warning' }
    ],
    required: {
      'DEP-01': ['module-graph'],
      'BUD-01': ['module-budgets'],
      'OWN-01': ['postgres-write-ownership'],
      'EVD-01': ['public-contracts'],
      'UOW-01': ['transaction-participation'],
      'APR-01': ['lifecycle']
    },
    greenfield: {
      toolchain,
      workspaces: [
        ['api', 'backend'],
        ['web', 'react']
      ].map(([name, role]) => ({
        role,
        root: 'apps/' + name + '/src',
        manifest: 'apps/' + name + '/package.json',
        config: 'apps/' + name + '/tsconfig.json'
      })),
      assets: [web + '/style.css'],
      ownership: '.architecture/ownership.json',
      contracts: '.architecture/contracts.json',
      transactions: '.architecture/uow.json',
      transactionProbes: '.architecture/transaction-probes.json',
      protectedInputs: ['.architecture/migrations.json', '.architecture/runner.json']
    }
  };
}
