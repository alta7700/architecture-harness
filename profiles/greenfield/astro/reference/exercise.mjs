import { createHost } from './host.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { tsImport } from 'tsx/esm/api';

const { createLibrary } = await tsImport('../apps/api/src/app/routes.ts', import.meta.url);
const { editions, editionCatalog } = await tsImport(
  '../apps/api/src/modules/catalog/application/editions.ts',
  import.meta.url
);
const kit = resolve('apps/site'),
  work = mkdtempSync(join(tmpdir(), 'astro-public-'));
const a = {
  edition: 'cfab86886517be854f4d851cce9cdc0722fcf138ee9f434977b0f0a85fbbdb0b',
  products: [
    { slug: 'field-notes', title: 'Field Notes', author: 'June Park' },
    { slug: 'stone-and-ink', title: 'Stone and Ink', author: 'Eden Cole' }
  ]
};
const b = {
  edition: '807c279c57b6754daa90f6a69e8e627415edeaf97e464b32359812f095599db4',
  products: [
    { slug: 'stone-and-ink', title: 'Stone and Ink', author: 'Eden Cole' },
    { slug: 'tidal-atlas', title: 'Tidal Atlas', author: 'Robin Hart' }
  ]
};
const marker = 'build-only-' + randomUUID(),
  calls = [],
  servers = [];
const available = new Set([a.edition, b.edition]);
const queries = editionCatalog(editions);
let failing = false,
  corrupt;
const catalog = {
  ...queries,
  listProducts: (id) => (available.has(id) ? queries.listProducts(id) : undefined),
  getProduct: (id, slug) => (available.has(id) ? queries.getProduct(id, slug) : undefined),
  listBooks: async () => [],
  listCategoryProducts: (id, category) => {
    if (failing) throw Error('Disposable category service failure');
    return available.has(id) ? queries.listCategoryProducts(id, category) : undefined;
  }
};
const api = createLibrary({ catalog, storage: {} });
function listen(handle) {
  const server = createServer((req, res) =>
    Promise.resolve(handle(req, res)).catch((error) => {
      res.writeHead(500).end(String(error));
    })
  );
  servers.push(server);
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => ok('http://127.0.0.1:' + server.address().port));
  });
}
const apiOrigin = await listen(async (req, res) => {
  const response = await api.request(req.url, { method: req.method, headers: req.headers });
  if (
    corrupt &&
    response.ok &&
    (corrupt === 'list' ? req.url.endsWith('/products') : req.url.endsWith('/field-notes'))
  ) {
    const body = await response.json();
    if (corrupt === 'list') body.edition = b.edition;
    else body.product.title = 'Wrong edition';
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    return;
  }
  calls.push({
    method: req.method,
    url: req.url,
    status: response.status,
    build: req.headers.authorization === 'Bearer ' + marker
  });
  res
    .writeHead(response.status, Object.fromEntries(response.headers))
    .end(Buffer.from(await response.arrayBuffer()));
});
async function build(edition, expected = true) {
  const output = join(kit, 'dist', 'proof-' + randomUUID());
  const child = spawn(
    process.execPath,
    [resolve('node_modules/astro/astro.js'), 'build', '--outDir', output],
    {
      cwd: kit,
      env: {
        ...process.env,
        CATALOG_BUILD_API: apiOrigin,
        CATALOG_BUILD_TOKEN: marker,
        CATALOG_EDITION: edition,
        ASTRO_TELEMETRY_DISABLED: '1'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  let log = '';
  for (const s of [child.stdout, child.stderr])
    s.on('data', (chunk) => {
      log += chunk;
    });
  const exit = await new Promise((ok, fail) => {
    child.once('error', fail);
    child.once('close', ok);
  });
  if (expected === true) assert.equal(exit, 0, log);
  else assert.notEqual(exit, 0, log);
  if (typeof expected === 'string') assert.match(log, new RegExp(expected));
  if (expected !== true) {
    rmSync(output, { recursive: true, force: true });
    return;
  }
  const dir = join(work, edition);
  cpSync(output, dir, { recursive: true });
  rmSync(output, { recursive: true, force: true });
  return dir;
}
const entries = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .sort();
function digest(dir) {
  const hash = createHash('sha256');
  for (const name of entries(dir)) {
    const bytes = readFileSync(join(dir, name));
    assert(!bytes.includes(marker), 'Build credential in ' + name);
    hash.update(JSON.stringify([name, bytes.length]));
    hash.update(bytes);
  }
  return hash.digest('hex');
}
async function inspect(page, origin, edition, dir, preview = false) {
  const manifest = JSON.parse(readFileSync(join(dir, '.harness-routes.json')));
  const routes = manifest.routes.filter((r) => r.origin === 'project');
  assert.deepEqual(routes.map((r) => r.pattern).sort(), ['/', '/products/[slug]', '/sitemap.xml']);
  assert(routes.every((r) => r.isPrerendered));
  assert.equal(manifest.edition, edition.edition);
  const paths = edition.products.map((p) => '/products/' + p.slug + '/');
  assert.deepEqual(
    manifest.pages,
    ['', ...paths.map((p) => p.slice(1))].sort(),
    'Prerendered page inventory'
  );
  assert.equal(
    (await (await fetch(origin + '/robots.txt')).text()).trim(),
    'User-agent: *\nAllow: /\nSitemap: https://catalog.example/sitemap.xml'
  );
  const sitemap = await fetch(origin + '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  const links = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]).sort();
  assert.deepEqual(links, ['/', ...paths].map((p) => 'https://catalog.example' + p).sort());
  assert.deepEqual(
    entries(dir)
      .filter((p) => p.endsWith('.html'))
      .sort(),
    ['index.html', ...paths.map((p) => p.slice(1) + 'index.html')].sort()
  );
  const response = await page.goto(origin + '/');
  assert.equal(response.status(), 200);
  assert.deepEqual(
    await page.locator('li a').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href'))),
    paths
  );
  const titles = new Set(),
    descriptions = new Set();
  for (const [i, path] of ['/', ...paths].entries()) {
    const r = await page.goto(origin + path);
    const robots = (await page.locator('meta[name=robots]').allTextContents()).join(' ');
    assert(!/noindex|none/i.test(robots));
    for (const value of await page
      .locator('meta[name=robots]')
      .evaluateAll((nodes) => nodes.map((n) => n.content)))
      assert(!/noindex|none/i.test(value));
    assert.equal(r.headers()['x-robots-tag'], preview ? 'noindex' : undefined);
    assert.equal(r.status(), 200);
    const canonical = page.locator('link[rel=canonical]');
    assert.equal(await canonical.count(), 1);
    assert.equal(await canonical.getAttribute('href'), 'https://catalog.example' + path);
    assert.equal(
      await page.title(),
      i ? edition.products[i - 1].title + ' · North Shelf' : 'North Shelf · Book catalog'
    );
    assert.equal(
      await page.locator('meta[name=description]').getAttribute('content'),
      i
        ? edition.products[i - 1].title + ' by ' + edition.products[i - 1].author
        : 'Browse the independent North Shelf book catalog.'
    );
    titles.add(await page.title());
    descriptions.add(await page.locator('meta[name=description]').getAttribute('content'));
    const heading = await page.locator('h1').innerText();
    if (i) assert.equal(heading, edition.products[i - 1].title);
    else {
      assert.equal(heading, 'North Shelf');
      assert.deepEqual(
        await page.locator('li a').allTextContents(),
        edition.products.map((p) => p.title)
      );
      assert.deepEqual(
        await page
          .locator('header img')
          .evaluate((img) => [
            img.getAttribute('src'),
            img.getAttribute('width'),
            img.getAttribute('height'),
            img.loading,
            img.complete && img.naturalWidth > 0
          ]),
        ['/books.png', '360', '180', 'eager', true]
      );
    }
  }
  assert.equal(titles.size, paths.length + 1);
  assert.equal(descriptions.size, titles.size);
  assert.equal((await page.goto(origin + '/products/unknown/')).status(), 404);
}
const receipts = {};
let browser;
try {
  const dirA = await build(a.edition),
    dirB = await build(b.edition);
  await build('0'.repeat(64), false);
  for (const edition of [a, b]) {
    const buildPaths = calls.filter((c) => c.build && c.status === 200 && c.url.includes(edition.edition));
    assert(buildPaths.every((c) => c.method === 'GET'));
    assert.deepEqual(
      [...new Set(buildPaths.map((c) => c.url))].sort(),
      ['', ...edition.products.map((p) => '/' + p.slug)]
        .map((s) => '/v1/editions/' + edition.edition + '/products' + s)
        .sort()
    );
  }
  corrupt = 'list';
  await build(a.edition, 'Catalog edition digest mismatch');
  corrupt = 'detail';
  await build(a.edition, 'Inconsistent edition detail');
  corrupt = undefined;
  assert(calls.some((c) => c.build && c.status === 200));
  let active = dirA,
    now = 0;
  const originA = await listen(
    createHost({ getRoot: () => active, preview: true, apiOrigin, cacheMillis: 1000, now: () => now })
  );
  const prod = await listen(createHost({ getRoot: () => dirA, preview: false, apiOrigin }));
  const originB = await listen(createHost({ getRoot: () => dirB, preview: true, apiOrigin }));
  receipts.edition = a.edition;
  receipts.artifactSha256 = digest(dirA);
  const preview = await fetch(originA),
    live = await fetch(prod);
  assert.equal(preview.headers.get('x-robots-tag'), 'noindex');
  assert.equal(live.headers.get('x-robots-tag'), null);
  assert.equal(await preview.text(), await live.text());
  browser = await chromium.launch();
  const nojs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1080, height: 768 } });
  await inspect(await nojs.newPage(), prod, a, dirA);
  await inspect(await nojs.newPage(), originB, b, dirB, true);
  if (process.argv.includes('--controls')) {
    const controls = [
      ['canonical', 'index.html', 'https://catalog.example/', 'https://preview.example/'],
      [
        'product-noindex',
        'products/field-notes/index.html',
        '</head>',
        '<meta name="robots" content="noindex"></head>'
      ],
      ['robots', 'robots.txt', 'Allow: /', 'Disallow: /'],
      ['hydration-only', 'index.html', '>Field Notes</a>', '></a>'],
      ['hero-size', 'index.html', 'width="360"', 'data-original-width="360"'],
      ['missing-slug', 'products/stone-and-ink/index.html', null, null]
    ];
    receipts.controls = [];
    for (const [name, file, before, after] of controls) {
      const bad = join(work, 'control-' + name);
      cpSync(dirA, bad, { recursive: true });
      const target = join(bad, file),
        original = readFileSync(target, 'utf8');
      if (before === null) rmSync(target);
      else {
        assert(original.includes(before), name);
        writeFileSync(target, original.replace(before, after));
      }
      const url = await listen(createHost({ getRoot: () => bad, preview: false, apiOrigin }));
      const page = await nojs.newPage();
      await assert.rejects(inspect(page, url, a, bad), assert.AssertionError);
      await page.close();
      receipts.controls.push(name);
    }
    const host = createHost({ getRoot: () => dirA, preview: false, apiOrigin });
    const soft = await listen((req, res) =>
      req.url === '/products/unknown/' ? res.writeHead(200).end('Missing') : host(req, res)
    );
    const page = await nojs.newPage();
    await assert.rejects(inspect(page, soft, a, dirA), assert.AssertionError);
    await page.close();
    receipts.controls.push('soft-404');
  }
  const context = await browser.newContext({ viewport: { width: 1080, height: 768 } });
  const tab = await context.newPage(),
    other = await context.newPage();
  const requests = [],
    scriptUrls = new Set();
  tab.on('request', (req) => {
    if (req.resourceType() === 'script') scriptUrls.add(new URL(req.url()).pathname);
  });
  context.on('request', (req) => requests.push([req.url(), req.headers()]));
  await tab.goto(originA);
  const entriesSeen = await tab.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => ({
      url: new URL(e.name).pathname,
      bytes: e.transferSize,
      start: e.startTime,
      initiator: e.initiatorType
    }))
  );
  const hero = entriesSeen.find((e) => e.url === '/books.png');
  assert(hero && hero.initiator === 'img');
  const scripts = entriesSeen.filter((e) => scriptUrls.has(e.url));
  assert(scripts.length);
  receipts.firstScreen = {
    browser: browser.version(),
    viewport: [1080, 768],
    initialJavaScriptBytes: scripts.reduce((n, e) => n + e.bytes, 0),
    hero
  };
  active = dirB;
  await other.goto(originA);
  async function filter(page, category, message, titles) {
    await page.selectOption('select', category);
    const pending = page.waitForResponse((r) => r.url().includes('/categories/' + category + '/products'));
    await page.getByRole('button').click();
    const response = await pending;
    await page.locator('[aria-live]').filter({ hasText: message }).waitFor();
    if (titles) assert.deepEqual(await page.locator('li a').allTextContents(), titles);
    return response.status();
  }
  failing = true;
  assert.equal(await filter(tab, 'nature', 'Catalog unavailable'), 503);
  failing = false;
  await filter(tab, 'nature', 'Showing matching', ['Field Notes']);
  const before = calls.length;
  await filter(tab, 'nature', 'Showing matching', ['Field Notes']);
  assert.equal(calls.length, before, 'Repeated category read must hit the shared cache');
  await filter(other, 'nature', 'Showing matching', ['Tidal Atlas']);
  await filter(tab, 'arts', 'Showing matching', ['Stone and Ink']);
  await filter(tab, 'poetry', 'No books', []);
  available.delete(a.edition);
  now += 1001;
  assert.equal(await filter(tab, 'nature', 'edition has retired'), 410);
  assert(!JSON.stringify(requests).includes(marker));
  assert.equal((await fetch(apiOrigin + '/v1/editions/' + b.edition + '/products/unknown')).status, 404);
  receipts.api = calls;
  receipts.secondEdition = b.edition;
  receipts.secondArtifactSha256 = digest(dirB);
  if (process.env.ASTRO_ARTIFACT)
    cpSync(dirA, process.env.ASTRO_ARTIFACT, { recursive: true, errorOnExist: true, force: false });
  const out = process.env.ASTRO_REPORT;
  if (out) writeFileSync(out, JSON.stringify(receipts, null, 2) + '\n');
  console.log(JSON.stringify(receipts));
} finally {
  await browser?.close();
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  rmSync(work, { recursive: true, force: true });
}
