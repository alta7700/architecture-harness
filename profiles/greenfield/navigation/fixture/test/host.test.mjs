import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cp, mkdtemp, readFile, realpath, rm, symlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'vite';
import { chromium } from 'playwright';
import { applySourceFault } from '../scripts/source-control.mjs';
import { startFixture } from '../scripts/host.mjs';

const buildDir = fileURLToPath(new URL('../apps/admin/dist/', import.meta.url));
const synthetic = {
  user: 'fixture-staff', password: 'synthetic-only-password',
  note: 'fixture-private-note-canary', errorMarker: 'fixture-private-error-canary',
};
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function serve(t, faults = []) {
  const server = await startFixture({ port: 0, buildDir, ...synthetic, faults });
  t.after(() => new Promise((ok, fail) => {
    server.close((error) => error ? fail(error) : ok());
    server.closeAllConnections();
  }));
  return 'http://127.0.0.1:' + server.address().port;
}

async function newPage(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  return page;
}

const pages = { loans: ['Loans', 'Loan desk'], returns: ['Returns', 'Return desk'] };
async function identifies(page, slug) {
  const [label, heading] = pages[slug];
  await page.getByRole('heading', { name: heading, level: 1, exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/desk/' + slug);
  assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
  assert.equal(await page.locator('nav a[aria-current="page"]').count(), 1);
  assert.equal(await page.getByRole('link', { name: label, exact: true }).getAttribute('aria-current'), 'page');
}

async function signIn(page) {
  await page.getByRole('heading', { name: 'Staff sign in', level: 1, exact: true }).waitFor();
  await page.getByLabel('User', { exact: true }).fill(synthetic.user);
  await page.getByLabel('Password', { exact: true }).fill(synthetic.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('fresh sessions retain each direct URL and serve the built shell on reload', async (t) => {
  const origin = await serve(t);
  const shell = await readFile(new URL('../apps/admin/dist/index.html', import.meta.url));
  for (const slug of Object.keys(pages)) {
    const page = await newPage(t);
    const address = origin + '/desk/' + slug;
    const entry = await page.goto(address);
    assert.equal(entry.status(), 200);
    assert.match(entry.headers()['content-type'], /^text\/html\b/);
    assert.equal((await page.request.get(origin + '/desk/session-note')).status(), 401);
    await signIn(page);
    await identifies(page, slug);
    const reloaded = await page.reload();
    assert.equal(reloaded.status(), 200);
    assert.match(reloaded.headers()['content-type'], /^text\/html\b/);
    assert.ok((await reloaded.body()).equals(shell));
    await identifies(page, slug);
    await page.waitForFunction((note) => document.querySelector('main p')?.textContent === note, synthetic.note);
  }
});

test('index replaces history and menu restores the address, heading and active link in both directions', async (t) => {
  const origin = await serve(t);
  const page = await newPage(t);
  await page.goto(origin + '/desk/loans');
  await signIn(page);
  await page.goto(origin + '/sentinel');
  await page.locator('a[href="/desk/"]').click();
  await identifies(page, 'loans');
  await page.goBack();
  await page.locator('a[href="/desk/"]').waitFor();
  assert.equal(new URL(page.url()).pathname, '/sentinel');
  await page.goForward();
  await identifies(page, 'loans');
  for (const [from, to] of [['loans', 'returns'], ['returns', 'loans']]) {
    await page.getByRole('link', { name: pages[to][0], exact: true }).click();
    await identifies(page, to);
    await page.goBack();
    await identifies(page, from);
    await page.goForward();
    await identifies(page, to);
  }
});

test('unknown document and missing asset have separate HTTP outcomes', async (t) => {
  const origin = await serve(t);
  const page = await newPage(t);
  const response = await page.goto(origin + '/desk/missing');
  assert.equal(response.status(), 404);
  assert.match(response.headers()['content-type'], /^text\/html\b/);
  assert.equal(await page.getByRole('heading', { name: 'Unknown page', level: 1 }).count(), 1);
  const asset = await page.request.get(origin + '/desk/assets/absent.js');
  assert.equal(asset.status(), 404);
  assert.match(asset.headers()['content-type'], /^text\/plain\b/);
});

test('faults can co-exist and leave independent routes observable', async (t) => {
  const origin = await serve(t, ['drop-returns', 'asset-html', 'browser-error']);
  const page = await newPage(t);
  const errorObserved = page.waitForEvent('pageerror');
  await page.goto(origin + '/desk/loans');
  assert.ok((await errorObserved).message === synthetic.errorMarker);
  await signIn(page);
  await identifies(page, 'loans');
  const swallowed = await page.request.get(origin + '/desk/assets/absent.js');
  assert.equal(swallowed.status(), 200);
  assert.match(swallowed.headers()['content-type'], /^text\/html\b/);
  await assert.rejects(page.goto(origin + '/desk/returns'), /ERR_(EMPTY_RESPONSE|CONNECTION_RESET)/);
});

test('a compiled wrong menu target takes the browser to the wrong desk', async (t) => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'admin-navigation-source-')));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const app = join(temp, 'apps/admin');
  await cp(fileURLToPath(new URL('../apps/admin/', import.meta.url)), app, {
    recursive: true, filter: (file) => !['dist', 'node_modules'].includes(basename(file)),
  });
  const deps = fileURLToPath(new URL('../node_modules', import.meta.url));
  await symlink(deps, join(temp, 'node_modules'), 'dir');
  applySourceFault(temp, 'wrong-link');
  await build({ root: app, logLevel: 'silent' });
  const server = await startFixture({ port: 0, buildDir: join(app, 'dist'), ...synthetic });
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const page = await newPage(t);
  await page.goto('http://127.0.0.1:' + server.address().port + '/desk/loans');
  await signIn(page);
  await page.getByRole('link', { name: 'Returns', exact: true }).click();
  assert.equal(new URL(page.url()).pathname, '/desk/loans');
  assert.equal(await page.getByRole('heading', { name: 'Return desk', exact: true }).count(), 0);
  assert.equal(await page.locator('nav a[aria-current="page"]').count(), 2);
});
