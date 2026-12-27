import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const allowedFaults = [
  'missing-fallback', 'unknown-status', 'drop-unknown', 'asset-html', 'wrong-unknown', 'drop-returns', 'forget-deep-link', 'browser-error',
];

export async function startFixture({
  port, buildDir, user, password, clientGuard = false, unknownType = 'text/html', faults = [], note = 'Synthetic staff note', errorMarker = 'Synthetic browser error',
}) {
  if (!user || !password) throw Error('Fixture requires a synthetic user and password');
  if (faults.some((fault) => !allowedFaults.includes(fault))) throw Error('Unknown fixture fault');
  const enabled = new Set(faults);
  const routes = new Set(['/desk/', '/desk/loans', '/desk/returns']);
  const shell = await readFile(resolve(buildDir, 'index.html'));
  const sessions = new Set();
  const assets = { '.js': 'application/javascript', '.css': 'text/css' };
  const errorScript = enabled.has('browser-error') ? '<script src="/fixture-error.js" defer></script>' : '';
  const login = '<!doctype html><html lang="en"><title>Staff sign in</title><main><h1>Staff sign in</h1>' +
    '<form method="post"><label>User <input name="user" required></label> ' +
    '<label>Password <input type="password" name="password" required></label> <button>Sign in</button></form></main>' +
    errorScript + '</html>';
  const unknown = '<!doctype html><html lang="en"><title>Unknown page</title><main><h1>Unknown page</h1></main></html>';
  const sentinel = '<!doctype html><html lang="en"><title>Sentinel</title><main><a href="/desk/">Open desk</a></main></html>';

  async function handle(request, response) {
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    const send = (status, type, body) => {
      response.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(body);
    };
    const authenticated = (request.headers.cookie ?? '').split(';').some((cookie) =>
      cookie.trim().startsWith('fixture_session=') && sessions.has(cookie.trim().slice('fixture_session='.length))
    );
    if (request.method === 'POST' && routes.has(path)) {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 4096) return send(413, 'text/plain', 'Form too large');
      }
      const fields = new URLSearchParams(body);
      if (fields.get('user') !== user || fields.get('password') !== password) return send(403, 'text/html', login);
      const token = randomBytes(24).toString('hex');
      sessions.add(token);
      response.writeHead(303, {
        'Set-Cookie': 'fixture_session=' + token + '; HttpOnly; SameSite=Strict; Path=/desk',
        Location: enabled.has('forget-deep-link') ? '/desk/' : path,
        'Cache-Control': 'no-store',
      });
      return response.end();
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, 'text/plain', 'Method unavailable');
    if (path === '/sentinel') return send(200, 'text/html', sentinel);
    if (path === '/desk/index.html') return send(200, 'text/html', authenticated || clientGuard ? shell : login);
    if (path === '/fixture-error.js' && enabled.has('browser-error'))
      return send(200, 'application/javascript', 'throw new Error(' + JSON.stringify(errorMarker) + ');');
    if (path === '/desk/session-note') {
      if (clientGuard && enabled.has('browser-error')) response.setHeader('X-Fixture-Error', errorMarker);
      return authenticated ? send(200, 'text/plain', note) : send(401, 'text/plain', 'Sign in required');
    }
    if (path.startsWith('/desk/assets/')) {
      const match = /^\/desk\/assets\/([A-Za-z0-9_-]+(\.js|\.css))$/.exec(path);
      if (match) {
        try {
          return send(200, assets[match[2]], await readFile(resolve(buildDir, 'assets', match[1])));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      return enabled.has('asset-html') ? send(200, 'text/html', shell) : send(404, 'text/plain', 'Missing asset');
    }
    if (!routes.has(path)) {
      if (enabled.has('drop-unknown')) return response.destroy();
      if (enabled.has('wrong-unknown') && path === '/desk/missing') return send(200, 'text/html', shell);
      return send(enabled.has('unknown-status') ? 410 : 404, unknownType,
        unknownType === 'text/html' ? unknown : 'Missing page');
    }
    if (enabled.has('drop-returns') && path === '/desk/returns') return response.destroy();
    if (!authenticated && !clientGuard) return send(200, 'text/html', login);
    if (enabled.has('missing-fallback') && path === '/desk/returns') return send(404, 'text/html', unknown);
    send(200, 'text/html', shell);
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain' });
      response.end('Fixture request failed');
    });
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await startFixture({
    port: Number(process.env.PORT ?? 4173),
    clientGuard: process.env.NAV_FIXTURE_CLIENT_GUARD === '1',
    unknownType: process.env.NAV_FIXTURE_UNKNOWN_TYPE ?? 'text/html',
    buildDir: resolve(process.env.ADMIN_BUILD_DIR ?? 'apps/admin/dist'),
    user: process.env.HARNESS_NAV_USER,
    password: process.env.HARNESS_NAV_PASSWORD,
    faults: (process.env.NAV_FIXTURE_FAULTS ?? '').split(',').filter(Boolean),
    note: process.env.HARNESS_NAV_DOM_MARKER,
    errorMarker: process.env.HARNESS_NAV_ERROR_MARKER,
  });
  console.log(JSON.stringify({ port: server.address().port }));
}
