import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const base = process.env.BASELINE_TOOLS
  ? pathToFileURL(process.env.BASELINE_TOOLS + '/')
  : new URL('../../toolchain/', import.meta.url);
const { inspectWriteSites } = await import(new URL('write-sites.mjs', base));
const { compareContracts } = await import(new URL('contracts.mjs', base));
const { routeInventory } = await import(new URL('route-inventory.mjs', base));
const file = 'src/report.ts';
const inspect = async (source) =>
  await inspectWriteSites(
    { [file]: source },
    {
      contexts: {},
      requiredPaths: [file],
      externals: [
        'pg',
        'react-router-dom',
        '@hono/zod-openapi',
        'openapi-fetch',
        'hono/cors',
        'hono/body-limit'
      ],
      transports: {}
    }
  );
const filter = `import {useSearchParams} from 'react-router-dom';
import make from 'openapi-fetch';
const client=make();
const [params]=useSearchParams();
function clone(){return new URLSearchParams(params)}
const from=params.get('from')||'', n=Number(params.get('n'));
client.GET('/example',{params:{query:{from: from || undefined,n:n||undefined}}});`;
const server = `import { OpenAPIHono, z, createRoute } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
type Schema = z.ZodType;
function child(key='') {
  const app = new OpenAPIHono();
  app.use('*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
  app.use('/staff/*', async (c, next) => {
    if (!key || c.req.header('Authorization') !== 'Bearer ' + key)
      return c.json({error:'DENIED'},401);
    await next();
  });
  app.openapi(createRoute({method:'get',path:'/staff/tasks',operationId:'tasks',
    request:{query:z.object({from:z.iso.date().optional(),count:z.coerce.number().int().positive().optional()})},
    responses:{200:{description:'Tasks',content:{'application/json':{schema:z.array(z.string()).min(1).max(8)}}}}
  }), c => c.json(['new'], 200));
  return app;
}
export function registry(origin='', key='') {
  const app = new OpenAPIHono();
  app.use('/v1/*', bodyLimit({maxSize:4000}));
  if (origin) app.use('/v1/*', cors({origin:origin.split(','),allowMethods:['GET'],allowHeaders:['Authorization']}));
  app.route('/v1',child(key));
  return app;
}`;
const inventory = (source = server) =>
  routeInventory(
    { [file]: source },
    { entry: file + '#registry', routerClasses: ['OpenAPIHono'], assets: [] }
  );
test('real mounted registry, authorization, fresh typed client and both CORS settings', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'baseline-http-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const modules = fileURLToPath(new URL('../../../../examples/library/node_modules', import.meta.url));
  symlinkSync(modules, join(dir, 'node_modules'));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(dir, 'server.ts'), server);
  const { registry } = await import(pathToFileURL(join(dir, 'server.ts')));
  const path = '/v1/staff/tasks';
  const site = 'https://example.test';
  const doc = (app) => app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'tasks', version: '1' } });
  const initial = doc(registry());
  for (const origin of ['', site]) {
    const app = registry(origin, 'test');
    const headers = { Origin: site };
    assert.equal((await app.request(path, { headers })).status, 401);
    const ok = await app.request(path + '?from=2026-01-01', {
      headers: { ...headers, Authorization: 'Bearer test' }
    });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), ['new']);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.equal(ok.headers.get('access-control-allow-origin'), origin || null);
    assert.deepEqual(doc(app), initial);
  }
  writeFileSync(join(dir, 'openapi.json'), JSON.stringify(initial));
  const run = (cmd, args) => execFileSync(join(modules, '.bin', cmd), args, { cwd: dir, encoding: 'utf8' });
  run('openapi-typescript', ['openapi.json', '-o', 'types.ts']);
  const src = `import createClient from 'openapi-fetch';
import type {paths} from './types.js';
const client=createClient<paths>();
const {data}=await client.GET('/v1/staff/tasks',{params:{query:{from:'2026-01-01',count:1}}});
data?.map(x=>x.toUpperCase());`;
  writeFileSync(join(dir, 'client.ts'), src);
  const args = [
    '--noEmit',
    '--strict',
    '--target',
    'ES2022',
    '--module',
    'NodeNext',
    '--skipLibCheck',
    'client.ts'
  ];
  run('tsc', args);
  writeFileSync(join(dir, 'client.ts'), src.replace('toUpperCase()', 'toFixed()'));
  assert.throws(() => run('tsc', args));
  const actual = inventory();
  assert.deepEqual(
    actual.routes.map((r) => r.key),
    ['GET ' + path]
  );
  assert.deepEqual(actual.gaps, []);
  assert.deepEqual(compareContracts(initial, initial, {}, actual), { blocking: [], gaps: [] });
});
for (const [name, source] of Object.entries({
  filter,
  server,
  literal: "send({params:{query:{from:'2026-01-01'}}});",
  typed: "const from:string='today'; const fields={query:{from}}; send(fields);"
})) {
  test('data ' + name, async () => assert.deepEqual((await inspect(source)).gaps, []));
}
for (const [name, source] of Object.entries({
  callable: 'send({query:(sql:string)=>sql});',
  optional: 'declare const value:{query?:(sql:string)=>void};send(value);',
  nested: "import type {PoolClient} from 'pg'; declare const c:PoolClient; send({query:{x:c}});",
  array: "import type {PoolClient} from 'pg'; declare const c:PoolClient; send({query:[c]});",
  alias:
    'declare const v:{from?:string}&((sql:string)=>void); const alias:{from?:string}=v;send({query:alias});',
  cast: 'declare const v:any;send({query:v as {from:string}});',
  ambiguous: 'declare const v:any;send({query:v});',
  union: 'declare const v: (()=>void)|{x:string}; send({query:v});',
  forged: server
    .replace(' z,', ' z as original,')
    .replace('function child', 'const z=makeFake();function child'),
  fakeURL: filter.replace('useSearchParams();', 'makeFake();'),
  replaced: filter.replace('const from=', 'params.get=makeFake();const from='),
  spread: 'declare const v:any;send({query:{...v}});',
  mutation: "const q={from:'ok'}; Object.assign(q,{query:()=>1}); send({query:q});",
  sibling: "declare const other:{query():void};send({query:{from:'ok'},other});"
})) {
  test('handle gap ' + name, async () =>
    assert.ok((await inspect(source)).gaps.some((g) => g.reason.includes('Database handle')))
  );
}
test('real SQL remains classified alongside an uncertain handle', async () => {
  const r = await inspect(
    "import type {PoolClient} from 'pg';declare const c:PoolClient; c.query('DELETE FROM public.tasks');send({query:{from:'today'},c});"
  );
  assert.equal(r.writes.length, 1);
  assert.equal(r.gaps.length, 1);
});
for (const value of [
  "if (origin) app.get('/hidden', handle);",
  "if (origin) { app.use('*', bodyLimit({maxSize:3})); app.get('/hidden', handle); }",
  "if (origin) app.use('*',bodyLimit({maxSize:4})); else app.get('/', handler);",
  "app.use('*',auth);",
  'app.use(scope,bodyLimit({maxSize:1}));',
  "app.use('*',c=>c.text('ok'));",
  "app.use('*', async(c,next)=>{app.get('/hidden',handler);await next()});",
  "app.use('*',cors({origin:leak(app)}));",
  "const alias=app;alias.get('/hidden',handler);",
  "if (leak(app)) app.use('*',bodyLimit({maxSize:1}));"
])
  test('unresolved middleware ' + value, () =>
    assert.ok(inventory(server.replace("app.route('/v1'", value + " app.route('/v1'")).gaps.length)
  );
function spec(bounds = {}, second) {
  const paths = {};
  for (const [path, b] of [
    ['/tasks', bounds],
    ['/other', second]
  ])
    if (b !== undefined) {
      const schema = { type: 'array', items: { type: 'string' }, ...b };
      paths[path] = {
        get: {
          operationId: path.slice(1),
          responses: { 200: { description: 'ok', content: { 'application/json': { schema } } } }
        }
      };
    }
  return { openapi: '3.1.0', paths };
}
const compare = (a, b = a, f = {}) =>
  compareContracts(a, b, f, { routes: Object.keys(a.paths).map((p) => ({ key: 'GET ' + p })), gaps: [] });
test('identical array limits including zero, nested items and local references', () => {
  const d = spec({ minItems: 0, maxItems: 40, items: { $ref: '#/components/schemas/Small' } });
  d.components = { schemas: { Small: { type: 'array', maxItems: 8, items: { type: 'string' } } } };
  assert.deepEqual(compare(d), { blocking: [], gaps: [] });
  assert.deepEqual(compare(spec({ maxItems: 0 })), { blocking: [], gaps: [] });
  assert.equal(compareContracts(d, d, {}, { routes: [], gaps: [] }).gaps.length, 1);
});
test('add, remove, widen or narrow bound, including a request and an obligation', () => {
  for (const [a, b] of [
    [{}, { maxItems: 8 }],
    [{ minItems: 0 }, {}],
    [{ maxItems: 9 }, { maxItems: 8 }],
    [{ minItems: 1 }, { minItems: 2 }]
  ]) {
    assert.equal(compare(spec(a), spec(b)).blocking.length, 1);
  }
  const req = (n) => ({
    content: { 'application/json': { schema: { type: 'array', maxItems: n, items: { type: 'string' } } } }
  });
  const a = spec(),
    b = spec();
  a.paths['/tasks'].get.requestBody = req(2);
  b.paths['/tasks'].get.requestBody = req(8);
  assert.equal(compare(a, b).blocking.length, 1);
  const f = {
    operations: {
      tasks: {
        method: 'get',
        path: '/tasks',
        mediaType: 'application/json',
        responses: { 200: { type: 'array', items: { type: 'string' }, maxItems: 8 } }
      }
    }
  };
  assert.equal(compare(spec({ maxItems: 9 }), spec({ maxItems: 9 }), f).blocking.length, 1);
});
test('unknown limits never clear or fabricate a removal', () => {
  for (const bounds of [
    { minItems: -1 },
    { maxItems: 1.2 },
    { maxItems: '8' },
    { maxItems: 2 ** 53 },
    { minItems: 4, maxItems: 3 },
    { type: 'string', minItems: 1 },
    { items: undefined, minItems: 2 },
    { items: { $ref: '#/bad' } },
    { unknown: true }
  ]) {
    const r = compare(spec(bounds), spec());
    assert.ok(r.gaps.length);
    assert.equal(r.blocking.length, 0);
  }
});
test('unrelated gap retains violation', () => {
  const r = compare(spec({ maxItems: 9 }, { minItems: -1 }), spec({ maxItems: 8 }, {}));
  assert.equal(r.blocking.length, 1);
  assert.ok(r.gaps.length);
});
test('a safe-looking query does not certify the surrounding envelope', async () => {
  const header = 'declare const db:{query(s:string):void};declare function send(v: unknown):void;';
  for (const body of [
    "send({query:{from:'ok'}, nested:[db]});",
    "const opaque:any=db; send({query:{from:'ok'}, ...opaque});",
    "const nested: object=db; send({query:{from:'ok'}, nested});",
    "const p={query:{from:'ok'}}; Reflect.set(p, 'query', (s:string)=>1); send(p);",
    "const p={query:{from:'ok'}}; Object.defineProperty(p, 'query', {value:(s:string)=>1}); send(p);"
  ])
    assert.ok((await inspect(header + body)).gaps.length, body);
});
test('middleware return value cannot obscure another router registration', () => {
  const source = server.replace(
    "app.route('/v1'",
    "const alias=app.use('*', async(c,next)=>{c.header('Cache-Control','none'); await next()}); const hidden=alias.get('/hidden',handle); app.route('/v1'"
  );
  assert.ok(inventory(source).gaps.length);
});
test('unsupported items and unresolved path items remain gaps without false removals', () => {
  for (const type of ['', 'unsupported'])
    assert.ok(compare(spec({ maxItems: 8, items: { type } })).gaps.length);
  const r = compareContracts(
    { openapi: '3.1.0', paths: { '/tasks': { $ref: '#/unresolved' } } },
    spec(),
    {},
    { routes: [], gaps: [] }
  );
  assert.ok(r.gaps.length);
  assert.deepEqual(r.blocking, []);
});
test('asserted envelopes, property initializers and interface arrays preserve handle evidence', async () => {
  for (const body of [
    "const p={query:{from:'ok'}} as const; Reflect.set(p,'query',()=>1); send(p);",
    "const p={query:{from:'ok'}} satisfies object; Reflect.set(p,'query',()=>1); send(p);",
    "const obj={nested:[db]}; send({query:{from:'ok'}, nested:obj.nested});",
    "declare const nested:{query(s:string):void}[]; send({query:{from:'ok'},nested});",
    "declare const nested:ReadonlyArray<{query(s:string):void}>; send({query:{from:'ok'},nested});"
  ])
    assert.ok((await inspect('declare const db:{query(s:string):void};' + body)).gaps.length, body);
});
test('stable sibling provenance is required beside an ordinary HTTP filter', async () => {
  const header =
    "import type {PoolClient} from 'pg'; declare const db: PoolClient; declare function send(v: unknown): void;";
  for (const body of [
    "const nested: object = db; const p = {nested}; send({query:{from:'ok'}, nested:p.nested});",
    "let nested: object = {}; nested = db; send({query:{from:'ok'}, nested});",
    "const nested: object = {}; Object.assign(nested, {db}); send({query:{from:'ok'}, nested});",
    "const p: {n:object} = {n:{}}; p.n=db; send({query:{from:'ok'}, nested:p.n});",
    "const {n} = {n:db as object}; send({query:{from:'ok'}, nested:n});"
  ])
    assert.ok(
      (await inspect(header + body)).gaps.some((g) => g.reason.includes('Database handle')),
      body
    );
  assert.deepEqual(
    (await inspect(header + "const nested={from:'ok'}; send({query:{from:'ok'}, nested});")).gaps,
    []
  );
});
