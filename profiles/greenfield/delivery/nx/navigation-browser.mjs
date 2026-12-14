import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { artifactDigest } from './artifact.mjs';
import { probeIds, verdict } from './navigation-proof.mjs';

const sha = (data) => createHash('sha256').update(data).digest('hex');
class Outcome extends Error {
  constructor(status, reason) {
    super(reason);
    this.status = status;
    this.reason = reason;
  }
}
const fail = (reason) => {
  throw new Outcome('violation', reason);
};
const gap = (reason) => {
  throw new Outcome('gap', reason);
};
const mime = (type) => type?.split(';')[0].trim().toLowerCase();
async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

export async function observeNavigation({
  binding,
  scope,
  cwd,
  build,
  browserModule,
  env,
  isolated = false
}) {
  const c = binding.contract,
    rows = new Map(),
    expected = probeIds(c);
  let browser, server, artifactSha256, origin;

  const files = new Map(),
    seenScripts = new Set(),
    pending = [],
    badBytes = new Set();
  const user = env.HARNESS_NAV_USER ?? 'fixture-' + randomBytes(8).toString('hex');
  const password = env.HARNESS_NAV_PASSWORD ?? randomBytes(24).toString('hex');
  async function probe(id, fn) {
    try {
      await fn();
      rows.set(id, { id, status: 'pass', reason: 'matched' });
    } catch (e) {
      rows.set(id, {
        id,
        status: e instanceof Outcome ? e.status : 'gap',
        reason: e instanceof Outcome ? e.reason : 'browser'
      });
    }
  }
  async function newContext() {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
    return ctx;
  }
  async function newPage(ctx) {
    const p = await ctx.newPage();
    p.setDefaultTimeout(4500);
    p.setDefaultNavigationTimeout(8000);
    p.on('response', (r) => {
      const kind = r.request().resourceType();
      if (!['script', 'stylesheet'].includes(kind)) return;
      const path = new URL(r.url()).pathname;
      pending.push(
        (async () => {
          const key = path.startsWith(c.mount + '/') ? path.slice(c.mount.length + 1) : null;
          if (!key || !files.has(key) || r.status() !== 200 || sha(await r.body()) !== files.get(key))
            badBytes.add('response');
          else if (kind === 'script') seenScripts.add(key);
        })().catch(() => badBytes.add('response'))
      );
    });
    return p;
  }
  function address(p, path) {
    const u = new URL(p.url());
    if (u.origin !== origin || u.pathname !== path || u.search || u.hash) fail('destination');
  }
  async function document(response, d, match = false) {
    if (!response) gap('unavailable');
    if (response.status() !== d.status || mime(response.headers()['content-type']) !== d.type)
      fail('document');
    if (match && sha(await response.body()) !== files.get('index.html')) {
      badBytes.add('document');
      gap('build-identity');
    }
  }
  async function unique(locator, reason) {
    if ((await locator.count()) !== 1 || !(await locator.isVisible())) fail(reason);
  }
  async function matchPage(p, page) {
    await p.waitForLoadState('domcontentloaded');
    const heading = p.getByRole('heading', { name: page.heading, exact: true });
    await heading
      .first()
      .waitFor({ timeout: 1800 })
      .catch(() => {});
    address(p, c.mount + page.path);
    await unique(heading, 'landmark');
    for (const other of c.pages.filter((other) => other.id !== page.id))
      if (
        await p
          .getByRole('heading', { name: other.heading, exact: true })
          .isVisible()
          .catch(() => true)
      )
        fail('landmark');
    for (const item of c.pages) {
      const link = p.getByRole('link', { name: item.link, exact: true });
      await unique(link, 'menu');
      if (((await link.getAttribute('aria-current')) === 'page') !== (page.id === item.id))
        fail('active-link');
      if (new URL(await link.getAttribute('href'), p.url()).href !== origin + c.mount + item.path)
        fail('menu');
    }
  }
  async function entryClick(p, link, destination) {
    const responsePromise = p
      .waitForResponse(
        (r) =>
          r.request().isNavigationRequest() &&
          r.request().frame() === p.mainFrame() &&
          new URL(r.url()).pathname === destination &&
          (r.status() < 300 || r.status() >= 400),
        { timeout: 5000 }
      )
      .catch(() => null);
    await link.click();
    return responsePromise;
  }
  async function login(p, page) {
    await p.getByLabel(c.session.user, { exact: true }).fill(user);
    await p.getByLabel(c.session.password, { exact: true }).fill(password);
    const response = await entryClick(
      p,
      p.getByRole('button', { name: c.session.submit, exact: true }),
      c.mount + page.path
    );
    await matchPage(p, page);
    if (response) await document(response, c.document, true);
    else {
      // Client-side session forms can resolve in the current document. The
      // following authenticated direct request independently checks its bytes.
      if (await p.getByRole('heading', { name: c.session.heading, exact: true }).isVisible())
        fail('landmark');
    }
  }
  try {
    artifactSha256 = artifactDigest(build);
    for (const f of readdirSync(build, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())) {
      const path = join(f.parentPath, f.name);
      files.set(relative(build, path), sha(readFileSync(path)));
    }
    const port = await freePort();
    origin = 'http://127.0.0.1:' + port;
    const args = [realpathSync(join(cwd, c.host))];
    const executable = isolated ? '/usr/bin/setpriv' : process.execPath;
    server = spawn(
      executable,
      isolated
        ? ['--reuid=1000', '--regid=1000', '--clear-groups', '--no-new-privs', process.execPath, ...args]
        : args,
      {
        cwd,
        env: {
          ...env,
          PORT: String(port),
          ADMIN_BUILD_DIR: build,
          HARNESS_NAV_USER: user,
          HARNESS_NAV_PASSWORD: password
        },
        stdio: 'ignore',
        detached: true
      }
    );
    server.on('error', () => {});
    let ready = false;
    for (let i = 0; i < 100 && server.exitCode === null; i++) {
      try {
        await fetch(origin + c.sentinel, { signal: AbortSignal.timeout(300) });
        ready = true;
        break;
      } catch {
        await sleep(50);
      }
    }
    if (!ready) gap('unavailable');
    const require = createRequire(import.meta.url);
    const { chromium } = require(browserModule);
    browser = await chromium.launch();
    let authenticated;
    for (const page of c.pages) {
      const p = await newPage(await newContext());
      const direct = () => p.goto(origin + c.mount + page.path);
      if (c.session) {
        await probe('logged-out/' + page.id, async () => {
          await document(await direct(), c.session);
          await unique(p.getByRole('heading', { name: c.session.heading, exact: true }), 'landmark');
          if (await p.getByRole('heading', { name: page.heading, exact: true }).count()) fail('landmark');
        });
        await probe('login/' + page.id, () => login(p, page));
      }
      await probe('direct/' + page.id, async () => {
        await document(await direct(), c.document, true);
        await matchPage(p, page);
      });
      await probe('reload/' + page.id, async () => {
        await document(await p.reload(), c.document, true);
        await matchPage(p, page);
      });
      if (rows.get('direct/' + page.id)?.status === 'pass') authenticated = p.context();
    }
    for (const [i, target] of c.pages.entries()) {
      const p = authenticated && (await newPage(authenticated)),
        start = c.pages[(i + 1) % c.pages.length];
      let token;
      const predecessor = (id) => {
        if (rows.get(id)?.status !== 'pass') gap('observation');
      };
      const sameDoc = async () => {
        if (!token || (await p.evaluate(() => performance.timeOrigin)) !== token) fail('document-navigation');
      };
      await probe('menu/' + target.id, async () => {
        if (!p) gap('session');
        await document(await p.goto(origin + c.mount + start.path), c.document, true);
        await matchPage(p, start);
        token = await p.evaluate(() => performance.timeOrigin);
        await p.getByRole('link', { name: target.link, exact: true }).click();
        await matchPage(p, target);
        await sameDoc();
      });
      await probe('back/' + target.id, async () => {
        predecessor('menu/' + target.id);
        await p.goBack();
        await matchPage(p, start);
        await sameDoc();
      });
      await probe('forward/' + target.id, async () => {
        predecessor('back/' + target.id);
        await p.goForward();
        await matchPage(p, target);
        await sameDoc();
      });
    }
    const p = authenticated && (await newPage(authenticated)),
      index = c.pages.find((page) => page.id === c.index);
    await probe('index', async () => {
      if (!p) gap('session');
      await p.goto(origin + c.sentinel);
      address(p, c.sentinel);
      const link = p.locator('a').filter({ visible: true });
      const candidates = await link.evaluateAll(
        (els, href) => els.map((e, i) => (e.href === href ? i : -1)).filter((i) => i >= 0),
        origin + c.mount + '/'
      );
      if (candidates.length !== 1) fail('menu');
      await document(await entryClick(p, link.nth(candidates[0]), c.mount + '/'), c.document, true);
      await matchPage(p, index);
    });
    await probe('index-back', async () => {
      if (rows.get('index')?.status !== 'pass') gap('observation');
      await p.goBack();
      address(p, c.sentinel);
    });
    await probe('index-forward', async () => {
      if (rows.get('index-back')?.status !== 'pass') gap('observation');
      await p.goForward();
      await matchPage(p, index);
    });
    await probe('unknown', async () => {
      if (!authenticated) gap('session');
      const p = await newPage(authenticated);
      await document(await p.goto(origin + c.unknown.path), c.unknown);
      address(p, c.unknown.path);
      await unique(p.getByRole('heading', { name: c.unknown.heading, exact: true }), 'landmark');
    });
    const assetContext = authenticated ?? (await newContext());
    await probe('missing-asset', async () => {
      const r = await assetContext.request.get(origin + c.missingAsset.path, { maxRedirects: 0 });
      if (
        r.status() !== c.missingAsset.status ||
        mime(r.headers()['content-type']) !== c.missingAsset.type ||
        /^\s*(?:<!doctype\s+html|<html\b)/i.test((await r.body()).subarray(0, 512).toString())
      )
        fail('asset-response');
    });
    await probe('artifact', async () => {
      await Promise.all(pending);
      if (badBytes.size || !seenScripts.size) gap('build-identity');
      for (const [name, hash] of files) {
        if (name === 'index.html') continue; // Authenticated document loads already verified the shell bytes.
        const r = await assetContext.request.get(
          origin + c.mount + '/' + name.split('/').map(encodeURIComponent).join('/'),
          { maxRedirects: 0 }
        );
        if (r.status() !== 200 || sha(await r.body()) !== hash) gap('build-identity');
      }
    });
  } catch {
    /* Missing probes are filled below using approved identifiers. */
  } finally {
    await browser?.close().catch(() => {});
    if (server?.pid) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {}
    }
  }
  const probes = expected.map((id) => rows.get(id) ?? { id, status: 'gap', reason: 'unavailable' });
  return { version: 1, scope, artifactSha256, probes, exit: verdict(probes) };
}
