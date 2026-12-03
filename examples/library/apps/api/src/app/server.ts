import { assembleLibrary } from './bootstrap/library.ts';
import { serve } from '@hono/node-server';
import { connectDatabase } from '../infrastructure/postgres/pool.ts';
import { createHttpApp } from './http.ts';

const pool = connectDatabase();
const app = createHttpApp(assembleLibrary(pool));
const hostname = '127.0.0.1';
const server = serve({ fetch: app.fetch, hostname, port: Number(process.env.PORT ?? 4317) }, (info) => {
  console.log(`Library available at http://${hostname}:${info.port}/`);
});
function stop() {
  server.close(() => void pool.end());
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
