import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpApp } from '../../../apps/api/src/app/http.ts';
import contract from '../../../contracts/openapi.json' with { type: 'json' };
test('published identifier patterns accept library IDs and reject zero bytes', () => {
  const pattern =
    contract.paths['/v1/copies'].post.requestBody.content['application/json'].schema.properties.bookId
      .pattern;
  const shelfPattern = contract.paths['/v1/shelves/{shelfId}'].get.parameters[0].schema.pattern;
  for (const published of [pattern, shelfPattern]) {
    const identifier = new RegExp(published, 'u');
    for (const valid of ['A-01', 'BK-101', 'CP-00001', '未登録']) assert.ok(identifier.test(valid));
    assert.equal(identifier.test('A\u0000'), false);
  }
});

test('served method/path inventory and failure guarantees match the five public operations', async () => {
  const fail = async (): Promise<never> => {
    throw Error('test operation unavailable');
  };
  const http = createHttpApp({
    catalog: { listBooks: fail },
    storage: { readShelf: fail, listShelves: fail, acceptCopy: fail, moveCopy: fail }
  });
  const expected = [
    'GET /v1/books',
    'GET /v1/shelves',
    'GET /v1/shelves/:shelfId',
    'POST /v1/copies',
    'POST /v1/copies/:copyId/move'
  ];
  const checkInventory = (routes: typeof http.routes) =>
    assert.deepEqual(
      [
        ...new Set(routes.filter((r) => r.path.startsWith('/v1/')).map((r) => r.method + ' ' + r.path))
      ].sort(),
      expected
    );
  checkInventory(http.routes);
  assert.throws(
    () => checkInventory(http.routes.filter((r) => r.path !== '/v1/books')),
    assert.AssertionError
  );
  const checkFailure = (guarantees: Record<string, unknown>) =>
    assert.deepEqual(
      guarantees['500'] &&
        (guarantees['500'] as (typeof contract.paths)['/v1/books']['get']['responses']['500']).content[
          'application/json'
        ].schema.properties.code.enum,
      ['SERVICE_UNAVAILABLE']
    );
  for (const path of ['/v1/books', '/v1/shelves', '/v1/shelves/{shelfId}', '/v1/copies'] as const) {
    const res =
      path === '/v1/copies'
        ? await http.request(path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ bookId: 'BK-101', shelfId: 'A-01' })
          })
        : await http.request(path.replace('{shelfId}', 'A-01'));
    assert.equal(res.status, 500);
    const responses =
      path === '/v1/copies' ? contract.paths[path].post.responses : contract.paths[path].get.responses;
    checkFailure(responses);
    const { 500: removed, ...withoutFailure } = responses;
    assert.ok(removed);
    assert.throws(() => checkFailure(withoutFailure), assert.AssertionError);
    assert.deepEqual(await res.json(), { code: 'SERVICE_UNAVAILABLE' });
  }
});

test('Storage HTTP maps command outcomes and rejects invalid input before dispatch', async () => {
  const results = [
    { accepted: true, copy: { copyId: 'CP-17', bookId: 'B', shelfId: 'S' } },
    { accepted: false, code: 'BOOK_UNKNOWN' },
    { accepted: false, code: 'SHELF_UNKNOWN' },
    { accepted: false, code: 'SHELF_FULL' }
  ] as const;
  let calls = 0;
  const app = createHttpApp({
    catalog: {
      async listBooks() {
        return [];
      }
    },
    storage: {
      async listShelves() {
        return [];
      },
      async readShelf() {
        return undefined;
      },
      async moveCopy() {
        throw Error('Unexpected move');
      },
      async acceptCopy(bookId, shelfId) {
        assert.deepEqual([bookId, shelfId], ['B', 'S']);
        return results[calls++];
      }
    }
  });
  const post = (body: string) =>
    app.request('/v1/copies', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  for (const body of ['{}', '{']) {
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { code: 'INVALID_REQUEST' });
  }
  assert.equal(calls, 0);
  for (const [index, status] of [201, 404, 404, 409].entries()) {
    const response = await post(JSON.stringify({ bookId: 'B', shelfId: 'S' }));
    assert.equal(response.status, status);
    const result = results[index];
    assert.deepEqual(await response.json(), result.accepted ? result.copy : { code: result.code });
  }
  assert.equal(calls, 4);
});
