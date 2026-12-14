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
async function observe(dir, env = {}) {
  return observeNavigation({
    binding,
    scope,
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
