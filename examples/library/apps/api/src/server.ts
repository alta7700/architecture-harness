import { assembleStorage } from './bootstrap/storage.ts';
import { serve } from '@hono/node-server';
import { connectDatabase } from './database.ts';
import { createHttpApp } from './http.ts';

const pool = connectDatabase();
const app = createHttpApp(assembleStorage(pool));
const hostname = '127.0.0.1';
const server = serve({ fetch: app.fetch, hostname, port: Number(process.env.PORT ?? 4317) }, (info) => {
  console.log(`Library available at http://${hostname}:${info.port}/`);
});
function stop() {
  server.close(() => void pool.end());
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
