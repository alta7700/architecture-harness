import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
export function createHost({ getRoot, preview, apiOrigin, cacheMillis = 30000, now = Date.now }) {
  const cache = new Map();
  return async function serve(req, res) {
    const root = getRoot();
    const url = new URL(req.url, 'http://site.invalid');
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    if (url.pathname.split('/').some((s) => s.startsWith('.'))) return res.writeHead(404).end();
    if (url.pathname.startsWith('/v1/')) {
      let cached = cache.get(req.method + url.pathname);
      if (!cached || cached.expires <= now()) {
        const result = await fetch(apiOrigin + url.pathname, { method: req.method });
        cached = { status: result.status, body: await result.text(), expires: now() + cacheMillis };
        if (result.ok) cache.set(req.method + url.pathname, cached);
      }
      res
        .writeHead(cached.status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        .end(cached.body);
      return;
    }
    let file = resolve(root, '.' + url.pathname);
    if (file !== root && !file.startsWith(root + sep)) return res.writeHead(404).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end('Product not found');
    const ext = file.split('.').at(-1);
    res
      .writeHead(200, {
        'content-type':
          {
            html: 'text/html',
            css: 'text/css',
            js: 'application/javascript',
            png: 'image/png',
            xml: 'application/xml'
          }[ext] ?? 'application/octet-stream',
        ...(preview ? { 'x-robots-tag': 'noindex' } : {})
      })
      .end(readFileSync(file));
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.env.STOREFRONT_DIST ?? 'apps/site/dist');
  if (!existsSync(join(root, 'index.html'))) throw Error('Build the storefront first');
  const handler = createHost({
    getRoot: () => root,
    preview: process.env.DEPLOY_ENV !== 'prod',
    apiOrigin: new URL(process.env.CATALOG_PUBLIC_API).origin
  });
  createServer((req, res) => handler(req, res).catch(() => res.writeHead(502).end())).listen(
    Number(process.env.PORT ?? 4321),
    process.env.HOST ?? '127.0.0.1'
  );
}
