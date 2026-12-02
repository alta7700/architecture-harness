import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import type { HttpOperations } from './routes.ts';
import { createLibrary } from './routes.ts';

export function createHttpApp(operations: HttpOperations) {
  const app = createLibrary(operations);
  const dist = relative(process.cwd(), fileURLToPath(new URL('../../../web/dist/', import.meta.url)));
  app.get('/', serveStatic({ root: dist, path: 'index.html' }));
  app.get('/assets/*', serveStatic({ root: dist }));
  return app;
}
