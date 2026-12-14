import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { observeNavigation } from '../delivery/nx/navigation-browser.mjs';
import { navigationJoin, navigationRequired } from '../delivery/nx/navigation-proof.mjs';
import { applySourceFault } from './fixture/scripts/source-control.mjs';

const fixture = fileURLToPath(new URL('fixture/', import.meta.url));
const c = JSON.parse(readFileSync(new URL('contract.json', import.meta.url)));
const driver = process.env.HARNESS_CHECKER
  ? join(process.env.HARNESS_CHECKER, 'node_modules/architecture-harness/dist')
  : fileURLToPath(new URL('../../../dist/', import.meta.url));
const { inspectNavigation } = await import(pathToFileURL(join(driver, 'driver/react-navigation.js')));
const { navigationContract } = await import(pathToFileURL(join(driver, 'driver/navigation-contract.js')));
const { digest } = await import(pathToFileURL(join(driver, 'core/public.js')));
process.env.HARNESS_GREENFIELD_TOOLS ??= process.env.HARNESS_CHECKER
  ? join(process.env.HARNESS_CHECKER, 'node_modules/architecture-harness-greenfield-tools')
  : fileURLToPath(new URL('../toolchain', import.meta.url));
const policy = {
  greenfield: {
    navigation: c,
    workspaces: [
      {
        role: 'react',
        root: 'apps/admin/src',
        manifest: 'apps/admin/package.json',
        config: 'apps/admin/tsconfig.json'
      }
    ]
  }
};
const binding = navigationContract(policy);
function copy(t) {
  const dir = mkdtempSync(join(tmpdir(), 'navigation-control-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(fixture, dir, {
    recursive: true,
    filter: (f) => !f.includes('/node_modules') && !f.includes('/dist/')
  });
  symlinkSync(join(fixture, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}
const file = (dir, name) => join(dir, c.workspace, name);
function replace(dir, name, a, b) {
  const path = file(dir, name),
    source = readFileSync(path, 'utf8');
  assert.ok(source.includes(a));
  writeFileSync(path, source.replace(a, b));
}
test('compiler checks the mounted HTML, DOM container, package, routes and literal links', async (t) => {
  for (const [name, exit] of Object.entries({
    clean: 0,
    'missing-page': 1,
    'duplicate-page': 1,
    'extra-page': 1,
    'unused-second-router': 1,
    'wrong-link': 1,
    'index-push': 1,
    'dynamic-page': 2,
    'other-entry': 1,
    detached: 2,
    'lazy-page': 2
  })) {
    await t.test(name, (t) => {
      const dir = copy(t);
      if (name === 'other-entry') replace(dir, 'index.html', '/src/main.tsx', '/src/other.tsx');
      else if (name === 'detached')
        replace(dir, 'src/main.tsx', "document.getElementById('root')!", 'document.createDocumentFragment()');
      else if (name === 'lazy-page') {
        replace(
          dir,
          'src/routes.tsx',
          'export function AdminRoutes()',
          "const LazyPage = React.lazy(() => import('./session-note'));\nexport function AdminRoutes()"
        );
        replace(dir, 'src/routes.tsx', '<h1>Loan desk</h1>', '<LazyPage />');
      } else if (name !== 'clean') applySourceFault(dir, name);
      const facts = inspectNavigation(dir, policy);
      assert.equal(facts.gaps.length ? 2 : facts.violations.length ? 1 : 0, exit);
    });
  }
});
const scope = {
  base: 'a'.repeat(40),
  head: 'b'.repeat(40),
  tree: 'c'.repeat(40),
  workspace: c.workspace,
  contractSha256: binding.contractSha256,
  effectivePolicySha256: 'd'.repeat(64)
};
async function observe(dir, env = {}, contractBinding = binding) {
  return observeNavigation({
    binding: contractBinding,
    scope: {...scope, contractSha256: contractBinding.contractSha256},
    cwd: dir,
    build: file(dir, 'dist'),
    browserModule: join(fixture, 'node_modules/playwright'),
    env: { ...process.env, ...env }
  });
}
test('fresh browser capture, independent artifact and mixed typed failures', async (t) => {
  const dir = copy(t);
  cpSync(file(fixture, 'dist'), file(dir, 'dist'), { recursive: true });
  const proof = await observe(dir);
  assert.equal(proof.exit, 0, JSON.stringify(proof.probes.filter((p) => p.status !== 'pass')));
  const facts = inspectNavigation(dir, policy),
    expected = { version: facts.dependencyVersion, files: [c.entry, c.routes] };
  const input = { headCommit: scope.head };
  const h = {
    input,
    evidence: { navigation: facts },
    required: [
      { scope: 'project', rule: 'EVD-01', check: 'react-admin-navigation', expected: expected.files }
    ],
    adapterResults: [
      {
        schemaVersion: 1,
        scope: 'project',
        check: 'react-admin-navigation',
        evidenceRef: '#/evidence/navigation',
        adapter: 'react-admin-navigation@1',
        covered: expected.files,
        observedInputSha256: digest(input),
        rawExit: 0,
        findings: [],
        unresolved: []
      }
    ]
  };
  const a = {
    navigation: proof,
    uncached: true,
    tasks: [{ id: 'p:nav', buildExit: 0, exit: 0, status: 'passed' }]
  };
  const check = (r = a, report = h, artifact = file(dir, 'dist')) =>
    navigationJoin(binding, scope, 'p:nav', r, report, artifact, expected);
  assert.equal(check().exit, 0);
  assert.equal(check({ ...a, tasks: [] }).exit, 2);
  assert.equal(check({ ...a, navigation: { ...proof, scope: { ...scope, head: scope.base } } }).exit, 2);
  const stale = join(dir, 'other-build');
  cpSync(file(dir, 'dist'), stale, { recursive: true });
  writeFileSync(join(stale, 'extra.txt'), 'older build');
  assert.equal(check(a, h, stale).exit, 2);
  for (const key of ['pages', 'mounted', 'routeSets', 'dependencyVersion']) {
    const bad = structuredClone(h);
    delete bad.evidence.navigation[key];
    assert.equal(check(a, bad).exit, 2);
  }
  const bad = structuredClone(a);
  bad.navigation.probes[0] = null;
  bad.navigation.probes[1] = { id: 'index', status: 'violation', reason: 'document' };
  const mixed = check(bad);
  assert.equal(mixed.exit, 2);
  assert.ok(mixed.probes.some((p) => p.status === 'violation'));
  const markers = {
    HARNESS_NAV_USER: 'private-user-canary',
    HARNESS_NAV_PASSWORD: 'private-password-canary',
    HARNESS_NAV_DOM_MARKER: 'private-dom-canary',
    HARNESS_NAV_ERROR_MARKER: 'private-error-canary'
  };
  const failure = await observe(dir, {
    ...markers,
    NAV_FIXTURE_FAULTS: 'drop-returns,asset-html,browser-error'
  });
  assert.equal(failure.exit, 2);
  assert.ok(failure.probes.some((p) => p.id === 'missing-asset' && p.status === 'violation'));
  for (const value of Object.values(markers)) assert.ok(!JSON.stringify(failure).includes(value));
  for (const faults of ['drop-returns', 'drop-returns,wrong-unknown']) {
    const independent = await observe(dir, { NAV_FIXTURE_FAULTS: faults });
    assert.equal(independent.exit, 2);
    for (const id of ['index', 'index-back', 'index-forward'])
      assert.equal(independent.probes.find((p) => p.id === id).status, 'pass', id);
    assert.deepEqual(
      independent.probes.find((p) => p.id === 'unknown'),
      faults.includes('wrong-unknown')
        ? { id: 'unknown', status: 'violation', reason: 'document' }
        : { id: 'unknown', status: 'pass', reason: 'matched' }
    );
  }
  const host = join(dir, c.host),
    original = readFileSync(host, 'utf8');
  writeFileSync(
    host,
    original.replace(
      "send(200, 'text/html', shell);\n  }",
      "send(path === '/desk/' ? 500 : 200, 'text/html', shell);\n  }"
    )
  );
  const brokenIndex = await observe(dir);
  assert.deepEqual(
    brokenIndex.probes.find((p) => p.id === 'index'),
    { id: 'index', status: 'violation', reason: 'document' }
  );
  const assetRead = "await readFile(resolve(buildDir, 'assets', match[1]))";
  assert.ok(original.includes(assetRead));
  writeFileSync(
    host,
    original.replace(
      assetRead,
      `Buffer.concat([await readFile(resolve(buildDir, 'assets', match[1])), Buffer.from('/* other build */')])`
    )
  );
  const otherBytes = await observe(dir);
  assert.deepEqual(
    otherBytes.probes.find((p) => p.id === 'artifact'),
    { id: 'artifact', status: 'gap', reason: 'build-identity' }
  );
  assert.equal(otherBytes.probes.find((p) => p.id === 'direct/loans').status, 'pass');
});
test('selection includes page-only, server and shared changes and skips reviewed documentation', () => {
  const docs = ['docs/**/*.md'];
  for (const changed of [
    'apps/admin/src/page.tsx',
    'scripts/host.mjs',
    'shared/auth.ts',
    'package-lock.json'
  ])
    assert.ok(navigationRequired(c, [changed], docs, false));
  assert.equal(navigationRequired(c, ['docs/guide.md'], docs, false), false);
  assert.ok(navigationRequired(c, [], docs, true));
});

test('unknown document policy preserves HTML and admits a heading-free plain-text 404', () => {
  function bind(unknown) {
    return navigationContract({greenfield: {...policy.greenfield, navigation: {...c, unknown}}});
  }
  const text = {path: c.unknown.path, status: 404, type: 'text/plain'};
  assert.equal(bind(c.unknown).contractSha256, digest(c));
  assert.notEqual(bind(text).contractSha256, binding.contractSha256);
  for (const invalid of [
    {...text, status: 200}, {...text, type: 'application/json'}, {...text, heading: 'Missing'},
    {path: text.path, status: 404, type: 'text/html'}, {...text, path: c.missingAsset.path},
  ]) assert.throws(() => bind(invalid), /Invalid adopted React navigation contract/);
});

test('each finite presentation construct is independent of route inventory', async (t) => {
  const cases = [
    ['conditional setup before render', '  return (',
      "  let label = 'Staff'; if (document.hidden) { label = 'Away'; } else { label = 'Here'; }\n  return ("],
    ['ordinary setup control flow', '  return (',
      "  let value = 0; for (const n of [1, 2]) value += n;\n" +
      "  try { value++; } finally { value--; }\n" +
      "  switch (value) { case 0: value++; break; default: value--; }\n  return ("],
    ['simple guard', '  return (',
      "  if (document.hidden) return <p>Loading</p>;\n  return ("],
    ['braced guard', '  return (',
      "  if (document.hidden) { return <p>Loading</p>; }\n  return ("],
    ['JSX fragment and local child', '<h1>Loan desk</h1>',
      '<><h1>Loan desk</h1><SessionNote /></>'],
    ['immutable local alias in shell', '  return (',
      '  const notice = <aside>Information</aside>;\n  return (', '<main>', '<main>{notice}'],
    ['conditional content', '<h1>Loan desk</h1>',
      '<div><h1>Loan desk</h1>{document.hidden && <p>Waiting</p>}{document.hidden ? <span>Closed</span> : <span>Open</span>}</div>'],
    ['inline list expression', '<h1>Loan desk</h1>',
      "<div><h1>Loan desk</h1>{['Desk'].map(name => <p key={name}>{name}</p>)}</div>"],
    ['inline list block', '<h1>Loan desk</h1>',
      "<div><h1>Loan desk</h1>{['Desk'].map(name => { return <p key={name}>{name}</p>; })}</div>"],
  ];
  for (const [name, before, after, beforeMore, afterMore] of cases) {
    await t.test(name, (t) => {
      const dir = copy(t);
      replace(dir, 'src/routes.tsx', before, after);
      if (beforeMore) replace(dir, 'src/routes.tsx', beforeMore, afterMore);
      const facts = inspectNavigation(dir, policy);
      assert.deepEqual(facts.pages, ['loans', 'returns']);
      assert.equal(facts.mounted, 1);
      assert.equal(facts.routeSets, 1);
      assert.deepEqual(facts.gaps, []);
      assert.deepEqual(facts.violations, []);
    });
  }
});

test('ambiguous and unreachable rendered branches cannot prove a finite inventory', async (t) => {
  const point = 'export function AdminRoutes() {';
  const fallback = '<Routes><Route path="alternative" element={<p>Other</p>} /></Routes>';
  const cases = [
    ['alternative guard', point, point + '\n  if (document.hidden) return ' + fallback + ';'],
    ['unreachable terminal', point, point + '\n  return <h1>Loading</h1>;'],
    ['constant guard hides terminal', point, point + '\n  const closed = "yes"; if (closed) return <p>Closed</p>;'],
    ['nonreturning initializer', point, point + '\n  const stop = (): never => { throw Error("Closed"); }; const value = stop();'],
    ['unconditional stop before terminal', point, point + '\n  while (true) { document.title = "Closed"; }'],
    ['conditional declaration', '<Routes>', '<Routes>{document.hidden && <Route path="loans" element={<p>Other</p>} />}'],
    ['generated declaration', '<Routes>',
      '<Routes>{["loans"].map(path => <Route key={path} path={path} element={<p>Desk</p>} />)}'],
    ['generated menu link', '<main>',
      '<main>{["loans"].map(path => <NavLink key={path} to={path}>Loans</NavLink>)}'],
  ];
  for (const [name, before, after] of cases) {
    await t.test(name, (t) => {
      const dir = copy(t);
      replace(dir, 'src/routes.tsx', before, after);
      const facts = inspectNavigation(dir, policy);
      assert.ok(facts.gaps.length, JSON.stringify(facts));
      if (name === 'unreachable terminal') assert.deepEqual(facts.pages, []);
    });
  }
});

test('a proved routing mismatch survives independent dynamic presentation', (t) => {
  const dir = copy(t);
  replace(dir, 'src/routes.tsx', '<Routes>',
    '<Routes>{["loans"].map(path => <Route key={path} path={path} element={<p>Desk</p>} />)}' +
    '<Route path="other" element={<p>Extra</p>} />');
  const facts = inspectNavigation(dir, policy);
  assert.ok(facts.violations.includes('page-inventory'));
  assert.ok(facts.gaps.includes('unresolved-mounted-router'));
});

test('Chromium observes the mounted session guard and the configured unknown response', async (t) => {
  const dir = copy(t);
  const guardedFile = join(dir, 'guarded/routes.tsx');
  cpSync(guardedFile, join(dir, c.routes));
  const text = {path: c.unknown.path, status: 404, type: 'text/plain'};
  const textPolicy = {greenfield: {...policy.greenfield, navigation: {...c, unknown: text}}};
  const textBinding = navigationContract(textPolicy);
  const facts = inspectNavigation(dir, textPolicy);
  assert.deepEqual(facts.violations, []);
  assert.deepEqual(facts.gaps, []);
  assert.deepEqual(facts.pages, ['loans', 'returns']);
  function build() {
    execFileSync('npm', ['run', 'build', '--workspace', '@fixture/admin'], {cwd: dir, stdio: 'pipe'});
  }
  build();
  const env = {NAV_FIXTURE_CLIENT_GUARD: '1', NAV_FIXTURE_UNKNOWN_TYPE: 'text/plain'};
  const correct = await observe(dir, env, textBinding);
  assert.equal(correct.exit, 0, JSON.stringify(correct.probes.filter(p => p.status !== 'pass')));
  assert.equal(correct.probes.length, 20);

  const scenarios = [
    ['different status', {...env, NAV_FIXTURE_FAULTS: 'unknown-status'}, textBinding, 1, 'document'],
    ['HTML served for text', {...env, NAV_FIXTURE_UNKNOWN_TYPE: 'text/html'}, textBinding, 1, 'document'],
    ['text served for HTML', env, binding, 1, 'document'],
    ['response unavailable', {...env, NAV_FIXTURE_FAULTS: 'drop-unknown'}, textBinding, 2, null],
  ];
  for (const [name, host, adopted, exit, reason] of scenarios) {
    await t.test(name, async () => {
      const proof = await observe(dir, host, adopted);
      assert.equal(proof.exit, exit);
      const unknown = proof.probes.find(p => p.id === 'unknown');
      assert.equal(unknown.status, exit === 1 ? 'violation' : 'gap');
      if (reason) assert.equal(unknown.reason, reason);
      assert.equal(proof.probes.filter(p => p.status === 'pass').length, 19);
    });
  }
  const html = {...env, NAV_FIXTURE_UNKNOWN_TYPE: 'text/html'};
  for (const [name, heading] of [['incorrect HTML heading', '<h1>Another page</h1>'], ['missing HTML heading', '<p>Unknown page</p>']]) {
    await t.test(name, async () => {
      const source = readFileSync(join(fixture, c.host), 'utf8');
      assert.ok(source.includes('<h1>Unknown page</h1>'));
      writeFileSync(join(dir, c.host), source.replace('<h1>Unknown page</h1>', heading));
      const proof = await observe(dir, html, binding);
      assert.equal(proof.exit, 1);
      assert.deepEqual(proof.probes.find(p => p.id === 'unknown'),
        {id: 'unknown', status: 'violation', reason: 'landmark'});
    });
  }
  cpSync(join(fixture, c.host), join(dir, c.host));
  replace(dir, 'src/routes.tsx', '<h1>Staff sign in</h1>', '<h1>Different entrance</h1>');
  build();
  const wrongHeading = await observe(dir, env, textBinding);
  for (const page of c.pages) {
    assert.deepEqual(wrongHeading.probes.find(p => p.id === 'logged-out/' + page.id),
      {id: 'logged-out/' + page.id, status: 'violation', reason: 'landmark'});
    assert.equal(wrongHeading.probes.find(p => p.id === 'login/' + page.id).status, 'pass');
  }
  assert.equal(wrongHeading.exit, 1);
});
