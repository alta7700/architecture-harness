import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const change = 'move-copy-between-shelves';
const files = globSync([
  'openspec/changes/' + change + '/contract.json',
  'openspec/changes/archive/*-' + change + '/contract.json'
]);
assert.equal(files.length, 1, 'one approved move contract must be available');
const approved = JSON.parse(readFileSync(files[0], 'utf8'));
const operation = approved.operations.moveCopy;

function expand(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(expand);
  if (!value || typeof value !== 'object') return value;
  if ('$ref' in value) {
    const match = /^#\/\$defs\/(\w+)$/.exec(String(value.$ref));
    assert.ok(match && Object.hasOwn(approved.$defs, match[1]));
    return expand(approved.$defs[match[1]]);
  }
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, expand(child)]));
}

function loadPublished() {
  const contract = JSON.parse(readFileSync('contracts/openapi.json', 'utf8'));
  return contract.paths[operation.path]?.[operation.method.toLowerCase()];
}
function verify(published: ReturnType<typeof loadPublished>) {
  assert.ok(published, 'missing move operation');
  assert.equal(published.operationId, 'moveCopy');
  assert.deepEqual(published.parameters, [
    { name: 'copyId', in: 'path', required: true, schema: expand(approved.$defs.Path.properties.copyId) }
  ]);
  assert.deepEqual(published.requestBody, {
    required: true,
    content: { [operation.mediaType]: { schema: expand(operation.body) } }
  });
  assert.deepEqual(Object.keys(published.responses).sort(), Object.keys(operation.responses).sort());
  for (const [status, definition] of Object.entries(operation.responses)) {
    assert.deepEqual(
      published.responses[status].content,
      {
        [operation.mediaType]: { schema: expand(definition) }
      },
      'approved response schema for ' + status
    );
  }
}

test('the published move operation satisfies every approved request and response schema', () => {
  verify(loadPublished());
});

test('removing the conflict outcome or widening its code fails the public contract check', () => {
  const removed = loadPublished();
  verify(removed);
  delete removed.responses['409'];
  assert.throws(() => verify(removed), assert.AssertionError);

  const widened = loadPublished();
  widened.responses['409'].content['application/json'].schema.properties.code.enum.push('UNKNOWN_CONFLICT');
  assert.throws(() => verify(widened), /approved response schema for 409/);
});
