import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { TestContext } from 'node:test';
import { serve } from '@hono/node-server';
import type { createHttpApp } from '../../apps/api/src/app/http.ts';

export async function serveTestApp(t: TestContext, app: ReturnType<typeof createHttpApp>) {
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        // Chromium may have speculative HTTP/1 connections open at test teardown.
        if ('closeAllConnections' in server) server.closeAllConnections();
      })
  );
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return 'http://127.0.0.1:' + address.port;
}
