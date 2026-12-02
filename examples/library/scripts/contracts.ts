import { assembleStorage } from '../apps/api/src/bootstrap/storage.ts';
import { writeFile, readFile } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';
import { createLibrary } from '../apps/api/src/app.ts';
import { connectDatabase } from '../apps/api/src/database.ts';

const pool = connectDatabase();
try {
  const schema = createLibrary(assembleStorage(pool)).getOpenAPI31Document({
    openapi: '3.1.0',
    info: { title: 'Library', version: '1.0.0' }
  });
  const document = JSON.stringify(schema, null, 2) + '\n';
  const types =
    '// Generated from the backend registry by npm run contracts.\n' + astToString(await openapiTS(document));
  for (const [file, content] of [
    ['contracts/openapi.json', document],
    ['apps/web/src/api.generated.ts', types]
  ]) {
    const target = new URL('../' + file, import.meta.url);
    if (process.argv.includes('--check')) {
      if ((await readFile(target, 'utf8')) !== content) throw Error('Stale generated file: ' + file);
    } else await writeFile(target, content);
  }
} finally {
  await pool.end();
}
