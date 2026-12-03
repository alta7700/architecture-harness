import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { compareContracts } from '../../toolchain/contracts.mjs';
import { checkPublicApi } from '../../toolchain/public-api.mjs';
import { contractWorker, dependencyImage, materialize, scratch } from '../../toolchain/container.mjs';

const root = new URL('../../../../examples/library/', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const binding = JSON.parse(readFileSync(new URL('../library-profile/contracts.json', import.meta.url)));
const baseline = JSON.parse(read(binding.schema));
const manifests = Object.fromEntries(
  ['package.json', 'apps/api/package.json', 'apps/web/package.json', 'package-lock.json'].map((p) => [
    p,
    read(p)
  ])
);
const registry = binding.registry.split('#')[0],
  routes = 'apps/api/src/modules/storage/presentation/http/routes.ts';
function fixture() {
  const sources = {};
  for (const dir of ['apps/api/src', 'apps/web/src'])
    for (const name of readdirSync(new URL(dir + '/', root), { recursive: true }).sort())
      if (/\.tsx?$/.test(name)) sources[dir + '/' + name] = read(dir + '/' + name);
  const files = {
    ...sources,
    ...manifests,
    [binding.schema]: read(binding.schema),
    [binding.clientConfig]: read(binding.clientConfig)
  };
  return { files, sources, manifests, binding, baseline, feature: {} };
}
function replace(f, file, from, to) {
  assert.equal(f.sources[file].split(from).length, 2);
  f.sources[file] = f.files[file] = f.sources[file].replace(from, to);
}
function refresh(f) {
  const image = dependencyImage(manifests);
  scratch('greenfield-control-', (dir) => {
    materialize(dir, f.files);
    const doc = contractWorker(image, dir, { mode: 'render', binding });
    f.files[binding.schema] = JSON.stringify(doc, null, 2) + '\n';
    const { types } = contractWorker(image, dir, { mode: 'types', binding, document: doc });
    f.files[binding.clientTypes] = f.sources[binding.clientTypes] = types;
  });
}
function verify(f, exit) {
  const result = checkPublicApi(f);
  assert.equal(result.exit, exit, JSON.stringify([result.blocking, result.gaps]));
  return result;
}
test('a registered operation omitted by the renderer and an unknown mount prefix both leave gaps', () => {
  let f = fixture();
  replace(
    f,
    registry,
    '  return api;',
    "  api.get('/missing-from-document', c => c.text('registered'));\n  return api;"
  );
  assert.match(JSON.stringify(verify(f, 2).gaps), /missing-from-document/);
  f = fixture();
  replace(
    f,
    registry,
    "api.route('/', createStorageRoutes",
    "api.route(process.env.MOUNT ?? '/', createStorageRoutes"
  );
  assert.match(JSON.stringify(verify(f, 2).gaps), /prefix/);
});
test('removing an unused guarantee survives fresh client compilation and still fails compatibility', () => {
  const f = fixture();
  replace(f, routes, 'copy.extend({ shelfId: id })', 'z.object({ copyId: id, shelfId: id })');
  refresh(f);
  const result = verify(f, 1);
  assert.equal(result.observed.compiler.exit, 0);
  assert.match(JSON.stringify(result.blocking), /public response guarantee/);
});
test('renaming a used field catches both stale artifacts and the actual React caller', () => {
  const f = fixture();
  replace(f, routes, 'copy.extend({ shelfId: id })', 'copy.extend({ placedShelfId: id })');
  const result = verify(f, 1);
  assert.notEqual(result.observed.compiler.exit, 0);
  assert.match(JSON.stringify(result.blocking), /Stale generated/);
});
test('a literal mounted addition preserves all accepted operations', () => {
  const f = fixture(),
    file = 'apps/api/src/app/extra.ts';
  f.files[file] = f.sources[file] = `import { createRoute, z } from '@hono/zod-openapi';
import { createRouter, json } from '../infrastructure/http/contract.ts';
const status = createRoute({ method:'get', path:'/status', operationId:'status', responses:{200:json(z.object({ok:z.boolean()}),'Status')} });
export function extra() { const app=createRouter(); app.openapi(status,c=>c.json({ok:true},200)); return app; }`;
  replace(
    f,
    registry,
    'import { OpenAPIHono }',
    "import { extra } from './extra.ts';\nimport { OpenAPIHono }"
  );
  replace(f, registry, '  return api;', "  api.route('/quality',extra());\n  return api;");
  refresh(f);
  assert.ok(verify(f, 0).observed.inventory.routes.some((r) => r.key === 'GET /quality/status'));
});
test('retain the exact reviewed refusal and all its reachable response definitions', () => {
  // The standalone decision at 07bb04dc89c79ead89bcc2c87236d5dd4bb62c57 is an input fixture.
  const bytes = readFileSync(new URL('./approved-contract.json', import.meta.url));
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    'f74944c5d9cee0ec79e7f540f44d090b004ba2b909ddf294a987ec03b7aa203b'
  );
  const feature = JSON.parse(bytes),
    operation = feature.operations.moveCopy;
  const doc = structuredClone(baseline),
    path = operation.path;
  const ref = (x) => JSON.parse(JSON.stringify(x).replaceAll('#/$defs/', '#/components/schemas/'));
  const media = (schema) => ({ content: { 'application/json': { schema: ref(schema) } } });
  Object.assign(doc.components.schemas, ref(feature.$defs));
  doc.paths[path] = {
    post: {
      operationId: 'moveCopy',
      parameters: [
        { name: 'copyId', in: 'path', required: true, schema: ref(feature.$defs.Path.properties.copyId) }
      ],
      requestBody: { required: true, ...media(operation.body) },
      responses: Object.fromEntries(Object.entries(operation.responses).map(([s, v]) => [s, media(v)]))
    }
  };
  const inventory = {
    gaps: [],
    routes: Object.entries(doc.paths).flatMap(([p, methods]) =>
      Object.keys(methods).map((m) => ({ key: m.toUpperCase() + ' ' + p, location: p }))
    )
  };
  const compare = (d) => compareContracts(d, baseline, feature, inventory);
  assert.deepEqual(compare(doc), { gaps: [], blocking: [] });
  const dropped = structuredClone(doc);
  delete dropped.paths[path].post.responses['409'];
  assert.match(JSON.stringify(compare(dropped).blocking), /409/);
  const wider = structuredClone(doc);
  wider.components.schemas.Conflict.properties.code.enum.push('OTHER');
  assert.match(JSON.stringify(compare(wider).blocking), /409/);
  doc.components.schemas.Conflict.properties.code = { $ref: '#/components/schemas/Absent' };
  assert.match(JSON.stringify(compare(doc).gaps), /Unresolved reference/);
});
