import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [kit, checker] = process.argv.slice(2).map(p => resolve(p));
assert.ok(kit && checker, 'Supply the 0.4.0 kit checkout and installed checker');
const revision = '523f0605ebceff3687616f3d73ab8a9ad335ce1d';
const git = (...args) => execFileSync('git', ['-C', kit, ...args]);
const json = path => JSON.parse(readFileSync(path));
const loadModule = path => import(pathToFileURL(path));
const nav = join(kit, 'profiles/greenfield/navigation');
const release = json(join(nav, 'release.json'));
assert.equal(git('rev-parse', 'HEAD').toString().trim(), revision);
git('diff', '--quiet', revision, '--', 'profiles/greenfield/navigation', 'profiles/greenfield/delivery/nx');
assert.equal(release.version, '0.4.0');
assert.equal(json(join(checker, 'runner.json')).producer.revision, release.producer);
for (const [file, hash] of Object.entries(release.archives)) {
  assert.equal(createHash('sha256').update(readFileSync(join(checker, file))).digest('hex'), hash);
}
const driver = join(checker, 'node_modules/architecture-harness/dist/driver');
process.env.HARNESS_GREENFIELD_TOOLS = join(checker, 'node_modules/architecture-harness-greenfield-tools');
const { navigationContract } = await loadModule(join(driver, 'navigation-contract.js'));
const { inspectNavigation } = await loadModule(join(driver, 'react-navigation.js'));
const { observeNavigation } = await loadModule(join(kit, 'profiles/greenfield/delivery/nx/navigation-browser.mjs'));
const contract = json(join(nav, 'contract.json'));
const policy = { greenfield: { navigation: contract, workspaces: [{
  role: 'react', root: 'apps/admin/src', manifest: 'apps/admin/package.json', config: 'apps/admin/tsconfig.json',
}] } };
const binding = navigationContract(policy);
const plain = structuredClone(policy);
plain.greenfield.navigation.unknown = {path: contract.unknown.path, status: 404, type: 'text/plain'};
assert.throws(() => navigationContract(plain), /Invalid adopted React navigation contract/);

function replaceOnce(source, before, after) {
  assert.equal(source.split(before).length, 2, 'Expected one fixture anchor');
  return source.replace(before, after);
}

const cwd = mkdtempSync(join(tmpdir(), 'harness-neutral-router-'));
try {
  const snapshot = git('archive', '--format=tar', revision + ':profiles/greenfield/navigation/fixture');
  execFileSync('tar', ['-xf', '-', '-C', cwd], {input: snapshot});
  execFileSync('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], {cwd});
  const routeFile = join(cwd, contract.routes);
  const routes = readFileSync(routeFile, 'utf8');
  function inspect(source) {
    writeFileSync(routeFile, source);
    const {mounted, routeSets, pages, violations, gaps} = inspectNavigation(cwd, policy);
    return {mounted, routeSets, pages, violations, gaps};
  }
  const clean = inspect(routes);
  const guarded = inspect(replaceOnce(routes, 'export function AdminRoutes() {',
    "export function AdminRoutes() {\n  if (document.documentElement.dataset.session === 'expired') return <h1>Staff sign in</h1>;"));
  const fragment = inspect(replaceOnce(routes, 'element={<h1>Loan desk</h1>}', 'element={<><h1>Loan desk</h1></>}'));
  const localNotice = inspect(replaceOnce(replaceOnce(routes, 'export function AdminRoutes() {',
    'export function AdminRoutes() {\n  const notice = <aside>Information</aside>;'), '<main>', '<main>{notice}'));
  const pageList = inspect(replaceOnce(routes, 'element={<h1>Loan desk</h1>}',
    'element={<div><h1>Loan desk</h1>{["available"].map(name => <p key={name}>{name}</p>)}</div>}'));
  assert.deepEqual(localNotice, {...clean, gaps: ['unresolved-mounted-router']});
  assert.deepEqual(pageList, {...clean, gaps: ['unresolved-mounted-router']});
  assert.deepEqual(clean, { mounted: 1, routeSets: 1, pages: ['loans', 'returns'], violations: [], gaps: [] });
  assert.deepEqual(guarded, {...clean, routeSets: 0, pages: [], gaps: ['unresolved-mounted-router']});
  assert.deepEqual(fragment, {...clean, pages: ['returns'], gaps: ['unresolved-mounted-router']});

  writeFileSync(routeFile, routes);
  execFileSync('npm', ['run', 'build'], {cwd});
  const build = join(cwd, contract.build);
  async function browser() {
    const {exit, probes, artifactSha256} = await observeNavigation({
      binding, scope: {workspace: binding.workspace, contractSha256: binding.contractSha256},
      cwd, build, browserModule: join(cwd, 'node_modules/playwright'), env: process.env,
    });
    return {exit, passed: probes.filter(p => p.status === 'pass').length,
      other: probes.filter(p => p.status !== 'pass'), artifactSha256};
  }
  const html = await browser();
  assert.equal(html.passed, 20, JSON.stringify(html.other));
  assert.equal(html.exit, 0);
  const hostFile = join(cwd, contract.host);
  const host = readFileSync(hostFile, 'utf8');
  writeFileSync(hostFile, replaceOnce(host, ": send(404, 'text/html', unknown);", ": send(404, 'text/plain', 'Missing page');"));
  const {startFixture} = await loadModule(hostFile);
  const server = await startFixture({port: 0, buildDir: build, user: 'fixture', password: 'fixture'});
  const http = {};
  try {
    for (const [name, path] of [['unknown', contract.unknown.path], ['missingAsset', contract.missingAsset.path]]) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + path, {redirect: 'manual'});
      http[name] = {status: response.status, type: response.headers.get('content-type').split(';')[0]};
      await response.body?.cancel();
      assert.deepEqual(http[name], {status: 404, type: 'text/plain'});
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
  const textWithHtmlExpectation = await browser();
  assert.equal(textWithHtmlExpectation.exit, 1);
  assert.equal(textWithHtmlExpectation.passed, 19);
  assert.deepEqual(textWithHtmlExpectation.other, [{id: 'unknown', status: 'violation', reason: 'document'}]);
  assert.equal(html.artifactSha256, textWithHtmlExpectation.artifactSha256);
  const report = {kit: revision, producer: release.producer, version: release.version,
    binding: {htmlWithHeading: 'accepted', plainTextWithoutHeading: 'rejected'}, http,
    compiler: {clean, guarded, fragment, localNotice, pageList}, browser: {html, textWithHtmlExpectation}};
  console.log(JSON.stringify(report, null, 2));
} finally { rmSync(cwd, {force: true, recursive: true}); }
