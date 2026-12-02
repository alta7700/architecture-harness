import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { HTTPException } from 'hono/http-exception';
import type { StorageOperations } from './storage/public.ts';
import { createLibrary } from './app.ts';

export function createHttpApp(storage: StorageOperations) {
  const app = createLibrary(storage);
  const dist = relative(process.cwd(), fileURLToPath(new URL('../../web/dist/', import.meta.url)));
  app.get('/', serveStatic({ root: dist, path: 'index.html' }));
  app.get('/assets/*', serveStatic({ root: dist }));
  app.onError((error, c) => {
    if (error instanceof HTTPException && error.status === 400)
      return c.json({ code: 'INVALID_REQUEST' }, 400);
    console.error(error);
    return c.json({ code: 'SERVICE_UNAVAILABLE' }, 500);
  });
  return app;
}
