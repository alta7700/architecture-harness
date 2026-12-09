import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { prepare } from './prepare.mjs';
import { bind } from './settings.mjs';
import { commit, git, json, put, sha } from '../../../scripts/history.mjs';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    checker: { type: 'string' },
    layout: { type: 'string' },
    cases: { type: 'string' },
    'prepare-only': { type: 'boolean' }
  }
});
const out = resolve(values.out),
  checker = resolve(values.checker),
  layout = values.layout;
const project = join(out, 'consumer'),
  change = 'adjust-public-catalog',
  dir = 'openspec/changes/' + change,
  decisions = 'architecture/decisions/' + change;
const args = (program, argv) =>
  execFileSync(program, argv, {
    cwd: project,
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 24 * 1024 * 1024,
    encoding: 'utf8'
  });
const resultFile = join(out, 'history.json');
mkdirSync(out, { recursive: true });
function revise(file, before, after) {
  const full = join(project, file);
  const old = readFileSync(full, 'utf8');
  if (!old.includes(before)) throw Error(file + ': expected control input missing');
  writeFileSync(full, old.replace(before, after));
}
function setup() {
  prepare(project, layout);
  args('npm', ['ci', '--ignore-scripts', '--no-fund', '--no-audit', '--prefer-offline']);
  args('npm', ['run', 'contracts']);
  bind(project, checker, layout);
  args(join(project, 'node_modules/.bin/biome'), ['format', '--write', '.']);
  args('npm', ['run', 'contracts', '--', '--check']);
  args('npm', ['run', 'contracts']);
  args('npm', ['run', 'contracts', '--', '--check']);
  const origin = commit(project, 'Bind actual consumers and independent tools for the synthetic storefront');
  json(project, '.architecture/adoption.json', {
    origin,
    id: 'fixture-astro',
    maintainer: 'fixture-owner',
    reviewer: 'fixture-reviewer',
    deltas: [],
    exceptions: [],
    hard: []
  });
  const baseline = commit(project, 'Adopt settings in the synthetic history');
  const spec = 'specs/catalog/spec.md';
  put(
    project,
    dir + '/' + spec,
    '## Purpose\n\nReaders can browse the current public edition of the library catalog.\n\n## ADDED Requirements\n\n### Requirement: Browse the catalog\nThe catalog SHALL serve its public edition.\n\n#### Scenario: Open\n- **WHEN** a reader opens the catalog\n- **THEN** it displays the books.\n'
  );
  json(project, dir + '/obligations.json', {
    change,
    acceptedApplication: baseline,
    obligations: [{ id: 'browse', version: 1, selectors: [spec + '#Requirement: Browse the catalog'] }]
  });
  const design = commit(project, 'Specify the synthetic catalog feature');
  json(project, decisions + '/design-review.json', {
    role: 'independent reviewer',
    verdict: 'approved',
    designCommit: design
  });
  const reviewed = commit(project, 'Record synthetic design review');
  json(project, decisions + '/approval.json', {
    change,
    authority: 'maintainer',
    decision: 'approved',
    designCommit: design,
    independentReview: { commit: reviewed, path: decisions + '/design-review.json' },
    inventory: {
      commit: design,
      path: dir + '/obligations.json',
      sha256: createHash('sha256')
        .update(readFileSync(join(project, dir + '/obligations.json')))
        .digest('hex')
    },
    obligations: [{ id: 'browse', version: 1 }]
  });
  put(project, '.architecture/active-change', change + '\n');
  const base = commit(project, 'Record synthetic feature approval');
  const states = {};
  function variant(name, edit) {
    git(project, 'switch', '--detach', '--quiet', base);
    edit();
    states[name] = commit(project, 'Exercise ' + name);
    git(project, 'update-ref', 'refs/heads/fixture-' + name, states[name]);
  }
  const css = 'apps/site/src/catalog.css';
  variant('style', () => revise(css, '46rem', '48rem'));
  variant('sdk-stale', () => revise('apps/site/src/generated/sdk.gen.ts', '// This file', '// Changed file'));
  const site = 'apps/site/src/',
    route = 'apps/api/src/modules/catalog/presentation/http/publications.ts';
  variant('api', () => {
    revise(
      route,
      "200: json(list, 'Edition catalog'),",
      "200: json(list, 'Edition catalog'), 406: json(z.object({ code: z.literal('FORMAT_UNAVAILABLE') }), 'Requested format unavailable'),"
    );
    revise(
      route,
      'const value = catalog.listProducts',
      "if (c.req.header('accept') === 'text/csv') return c.json({ code: 'FORMAT_UNAVAILABLE' } as const, 406);\n    const value = catalog.listProducts"
    );
    args(join(project, 'node_modules/.bin/biome'), ['format', '--write', route]);
    args('npm', ['run', 'contracts']);
  });
  variant('edition', () => {
    revise(
      'apps/api/src/modules/catalog/application/editions.ts',
      'export const editions = [',
      "export const editions = [\n  createEdition([{ slug: 'public-gardens', title: 'Public Gardens', author: 'J. Lee', category: 'nature' }]),"
    );
    args(join(project, 'node_modules/.bin/biome'), [
      'format',
      '--write',
      'apps/api/src/modules/catalog/application/editions.ts'
    ]);
  });
  variant('missing-sdk', () => rmSync(join(project, site + 'generated/index.ts')));
  variant('orphan-sdk', () =>
    put(project, site + 'generated/removed.gen.ts', 'export const removed = true;\n')
  );
  variant('stale-schema', () =>
    revise('contracts/openapi.json', 'Edition catalog', 'Superseded description')
  );
  const renamedProduct = 'product.omit({ title: true }).extend({ displayTitle: z.string() })';
  variant('fresh-page-error', () => {
    revise(
      route,
      'json(z.object({ edition, product }),',
      'json(z.object({ edition, product: ' + renamedProduct + ' }),'
    );
    revise(
      route,
      'product: value.product }, 200)',
      'product: { ...value.product, displayTitle: value.product.title } }, 200)'
    );
    revise(
      site + 'client/build.ts',
      'data.product.title !== expected.title',
      'data.product.displayTitle !== expected.title'
    );
    args('npm', ['run', 'contracts']);
  });
  variant('fresh-filter-error', () => {
    revise(
      route,
      "json(list, 'Matching products')",
      'json(z.object({edition, products: z.array(' + renamedProduct + ")}), 'Matching products')"
    );
    revise(
      route,
      'value ? c.json(value, 200)',
      'value ? c.json({ ...value, products:value.products.map(p => ({ ...p, displayTitle:p.title })) }, 200)'
    );
    args('npm', ['run', 'contracts']);
  });
  variant('removed-operation', () => {
    const location = join(project, route),
      original = readFileSync(location, 'utf8');
    const without = original.replace(/  api.openapi\(categoryRoute,[\s\S]*?\n  }\);\n/, '');
    assert.notEqual(without, original);
    writeFileSync(location, without);
  });
  variant('handwritten', () =>
    revise(
      site + 'client/filter.ts',
      'const request = ++sequence;',
      "void fetch('/v1/books');\n    const request = ++sequence;"
    )
  );
  variant('unknown-dispatch', () =>
    revise(
      site + 'client/filter.ts',
      'const request = ++sequence;',
      'void fetch(String(form.dataset.api));\n    const request = ++sequence;'
    )
  );
  variant('side-effect-import', () =>
    revise(site + 'client/filter.ts', 'import { createClient }', "import './build';\nimport { createClient }")
  );
  variant('shadowed-sdk', () =>
    revise(
      site + 'client/filter.ts',
      'await listCategoryProducts({',
      'await ({ listCategoryProducts: async (_input: unknown) => ({ data: undefined, response: undefined }) }).listCategoryProducts({'
    )
  );
  variant('indirect-fetch', () =>
    revise(
      site + 'client/filter.ts',
      'const request = ++sequence;',
      "const requestResource = window.fetch.bind(window); void requestResource('/v1/books');\n    const request = ++sequence;"
    )
  );
  variant('absolute-owned', () =>
    revise(
      site + 'client/filter.ts',
      'const request = ++sequence;',
      "void fetch('https://catalog.example/v1/books');\n    const request = ++sequence;"
    )
  );
  variant('uncovered-compiler', () => {
    const location = 'apps/site/tsconfig.json',
      cfg = JSON.parse(readFileSync(join(project, location)));
    cfg.exclude = ['src/pages/sitemap.xml.ts'];
    json(project, location, cfg);
  });
  variant('client-origin', () =>
    revise(
      site + 'client/filter.ts',
      'window.location.origin',
      "'https://unrelated.example' /* window.location.origin */"
    )
  );
  variant('operation-origin', () =>
    revise(
      site + 'client/filter.ts',
      'listCategoryProducts({ client,',
      'listCategoryProducts({ client, baseUrl: "https://unrelated.example",'
    )
  );
  if (layout === 'mixed')
    variant('react-excluded', () => {
      const file = 'apps/web/tsconfig.json',
        cfg = JSON.parse(readFileSync(join(project, file)));
      cfg.include = ['src/api.generated.ts'];
      json(project, file, cfg);
    });
  variant('erased-frontend-boundary', () =>
    revise(
      site + 'pages/index.astro',
      '---\n',
      "---\nimport type { BookDescription } from '../../../api/src/modules/catalog/application/operations.ts';\n"
    )
  );
  variant('removed-guarantee', () => {
    const location = join(project, route);
    const old = readFileSync(location, 'utf8');
    const changed = old.replace(/410: retired,\s*/, '');
    assert.notEqual(changed, old);
    writeFileSync(location, changed);
    args('npm', ['run', 'contracts']);
  });
  variant('duplicate-id', () =>
    revise(route, "operationId: 'listCategoryProducts'", "operationId: 'listProducts'")
  );
  variant('uow-escape', () =>
    revise(
      'apps/api/src/modules/storage/infrastructure/postgres-shelf.ts',
      'return { ...placement, copyId:',
      "await sql.query('COMMIT');\n      return { ...placement, copyId:"
    )
  );
  if (layout === 'mixed')
    variant('react-caller', () => revise('apps/web/src/api.ts', "'listBooks'", "'removedOperation'"));
  variant('unknown', () => put(project, 'unclassified.txt', 'new input\n'));
  variant('policy', () => revise('project.json', 'npm run check -w', 'npm run build -w'));
  variant('ssr', () =>
    revise('apps/site/src/pages/products/[slug].astro', '---\n', '---\nexport const prerender = false;\n')
  );
  variant('foreign-write', () =>
    revise(
      'apps/api/src/modules/storage/infrastructure/postgres-shelf.ts',
      'return { ...placement, copyId:',
      `await sql.query("UPDATE catalog.books SET title = 'Foreign write' WHERE false");\n      return { ...placement, copyId:`
    )
  );
  variant('unknown-owner', () =>
    revise(
      'apps/api/src/modules/catalog/infrastructure/postgres-catalog.ts',
      'return {',
      'void sql.query("UPDATE " + String(process.env.TABLE) + " SET name = name");\n  return {'
    )
  );
  git(project, 'switch', '--detach', '--quiet', base);
  const history = { layout, origin, baseline, base, states };
  writeFileSync(resultFile, JSON.stringify(history, null, 2) + '\n');
  return history;
}
const history = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile)) : setup();
if (!values['prepare-only']) {
  const cli = join(checker, 'node_modules/architecture-harness/dist/driver/cli.js');
  const env = {
    ...process.env,
    HARNESS_GREENFIELD_TOOLS: join(checker, 'node_modules/architecture-harness-greenfield-tools')
  };
  const cases = (values.cases ?? 'baseline,style,sdk-stale,ssr,foreign-write,unknown-owner').split(',');
  for (const name of cases) {
    const baseline = name === 'baseline',
      head = baseline ? history.baseline : history.states[name],
      base = baseline ? head : history.base;
    const run = spawnSync(
      process.execPath,
      [
        cli,
        'check',
        '--base',
        base,
        '--head',
        head,
        ...(baseline ? [] : ['--change', change]),
        '--format',
        'json'
      ],
      { cwd: project, env, encoding: 'utf8', timeout: 850000, maxBuffer: 40 * 1024 * 1024 }
    );
    if (run.error) throw run.error;
    writeFileSync(join(out, name + '.json'), run.stdout);
    const report = JSON.parse(run.stdout);
    console.log(name, JSON.stringify(report.verdict));
    if (name === 'baseline')
      for (const path of ['apps/site/public/books.png', 'apps/site/src/pages/products/[slug].astro']) {
        const expected = createHash('sha256')
          .update(readFileSync(join(project, path)))
          .digest('hex');
        assert.equal(report.evidence.materialized[path], expected);
        assert.equal(report.evidence.contracts.observed.materialized[path], expected);
      }
    const expected =
      name === 'duplicate-id' && layout === 'mixed'
        ? 2
        : ['baseline', 'style', 'api', 'edition'].includes(name)
          ? 0
          : [
                'ssr',
                'unknown-owner',
                'unknown-dispatch',
                'uncovered-compiler',
                'indirect-fetch',
                'shadowed-sdk',
                'client-origin',
                'operation-origin',
                'react-excluded'
              ].includes(name)
            ? 2
            : 1;
    const required = {
      ssr: /On-demand or unproved/,
      'foreign-write': /Storage writes catalog.books owned by Catalog/,
      'unknown-owner': /Unbounded SQL at query call/,
      'uow-escape': /changed the active PostgreSQL transaction/,
      'sdk-stale': /sdk.gen.ts.*Stale generated SDK output/,
      'orphan-sdk': /removed.gen.ts.*Stale generated SDK output/,
      'missing-sdk': /index.ts.*Stale generated SDK output/,
      'stale-schema': /Stale generated OpenAPI/,
      'fresh-page-error': /\[slug\].astro/,
      'fresh-filter-error': /filter.ts/,
      handwritten: /Handwritten request to owned API/,
      'unknown-dispatch': /Unresolved request destination/,
      'absolute-owned': /Handwritten request to owned API/,
      'shadowed-sdk': /Missing actual generated caller/,
      'indirect-fetch': /Unresolved indirect fetch destination/,
      'side-effect-import': /Browser reaches build-only adapter/,
      'uncovered-compiler': /Missing from Astro compiler inputs|Unapproved|protected/i,
      'erased-frontend-boundary': /DEP-01:private/,
      'removed-guarantee': /410/,
      'react-excluded': /Missing from React compiler inputs/,
      'client-origin': /Unresolved browser SDK client origin/,
      'operation-origin': /Unresolved browser SDK client origin/,
      'duplicate-id': /colliding operation identity/,
      'removed-operation': /Required operation was removed/,
      'react-caller': /Client fails against fresh types/
    }[name];
    if (required)
      assert.match(
        JSON.stringify({
          findings: report.findings,
          results: report.adapterResults,
          verdict: report.verdict,
          contract: report.evidence?.contracts?.blocking,
          ownership: report.evidence?.ownership?.gaps
        }),
        required
      );
    assert.equal(run.status, expected);
    assert.equal(report.verdict.exit, expected);
  }
}
