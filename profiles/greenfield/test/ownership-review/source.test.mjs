import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTool } from '../tools.mjs';
const { inspectWriteSites } = await loadTool('write-sites');

const file = 'src/modules/storage/repository.ts';
const binding = {
  contexts: { Storage: 'src/modules/storage' },
  requiredPaths: [file],
  transports: {},
  externals: ['pg']
};
const sqlType = "import type { PoolClient } from 'pg';\n";

async function analyze(source) {
  return inspectWriteSites({ [file]: sqlType + source }, binding);
}

test('a local alias keeps the owner and the SQL target', async () => {
  const result = await analyze(`export function rename(client: PoolClient, label: string) {
  const db = client;
  return db.query('UPDATE storage.bins SET label = $1 WHERE id = $2', [label, 11]);
}`);
  assert.deepEqual(result.gaps, []);
  assert.deepEqual(
    result.writes.map(({ actor, table }) => [actor, table]),
    [['Storage', 'storage.bins']]
  );
});

test('an extracted query operation leaves a located coverage gap', async () => {
  const result = await analyze(`export function prepare(client: PoolClient) {
  const query = client.query;
  return query;
}`);
  assert.ok(result.gaps.some((gap) => gap.location === file + ':3'));
});

test('passing a session to a callback requires evidence for its implementation', async () => {
  const result = await analyze(`type Observe = (client: PoolClient) => void;
export function notify(client: PoolClient, observe: Observe) {
  observe(client);
}`);
  assert.ok(result.gaps.some((gap) => gap.location === file + ':4'));
});

test('passing a session inside a request to a callback also requires coverage', async () => {
  const result = await analyze(`type Observe = (request: { session: PoolClient }) => void;
export function notify(client: PoolClient, observe: Observe) {
  const request = { session: client };
  observe(request);
}`);
  assert.ok(
    result.gaps.some((gap) => gap.location?.startsWith(file + ':')),
    'the opaque callback receives a session but its effects have no coverage'
  );
});
