# Baseline observations before Apply

## Independent Harness replay

A detached local clone at kit `1df40a3866d66108b397069d35350339a2fe2495` used Node 24.18.0, npm 11.16.0 and the unmodified installer with a prepared cache. Producer `3d5f59fa27e9fe187edb179f1b20211323046a28` rebuilt both archives matching `profiles/greenfield/transitions/shared-review-release.json`. Installed driver digest was `44cfc88304a0c57f88802653b7d14048ac2d24c9c645cfce2f6906e1d54c15ff`.

Run from a full Harness checkout. Save the neutral example below as `$trial/probe.mjs` before invoking it. Use a preselected authorized SSH Docker context and the cached probe image.

```sh
trial=$(mktemp -d)
git clone --no-local --no-checkout . "$trial/original"
git -C "$trial/original" checkout -q --detach 1df40a3866d66108b397069d35350339a2fe2495
npm_config_offline=true node "$trial/original/profiles/greenfield/start/setup.mjs" install-shared-review "$trial/kit"
tools="$trial/kit/node_modules/architecture-harness-greenfield-tools"
node "$trial/probe.mjs" "$tools" > "$trial/initial.json"
shasum -a 256 "$trial/initial.json"
docker --context "${DOCKER_CONTEXT:?select the approved SSH context}" run --rm --pull=never \
  --network=none --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --user=65534:65534 --mount "type=bind,src=$tools/contract-worker.mjs,dst=/profile-worker.mjs,readonly" \
  --entrypoint /bin/true alpine:3.21
```

Docker Engine 29.10.2 on Linux amd64 returned 125 with `bind source path does not exist` for the installed file on the client. The neutral example returned the following observations, report SHA-256 `ae3a308a8ccead4ef415b6968eb43be8d4864e08a6546b606be9fb3af2927ba6`.

| Case | Installed 0.4.2 result |
| --- | --- |
| filter / query / callable | no gaps / unresolved handle / unresolved handle |
| plain / middleware / conditional | one GET each, no gap / unsupported use / unsupported conditional registration |
| unbounded / sameBound / changedBound / sameMin | clean / unsupported maxItems / unsupported maxItems / unsupported minItems |

The unbound `auth` identifier isolates router syntax. A positive qualification must supply a real, analyzable middleware body. A separate virtual TypeScript probe returned `any` for an imported `z.object` expression. A rule accepting every unknown `query` value would lose the callable control.

```js
// Node 24. Pass the installed architecture-harness-greenfield-tools directory as argv[2].
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const load = name => import(pathToFileURL(resolve(process.argv[2], name + '.mjs')));
const { inspectWriteSites } = await load('write-sites');
const { routeInventory } = await load('route-inventory');
const { compareContracts } = await load('contracts');
const file = 'src/http.ts';
const binding = {contexts:{},requiredPaths:[file],externals:[],transports:{}};
const checks = {};
for (const [key, value] of Object.entries({
  filter: 'filter: {from:"2026-01-01"}',
  query: 'query: {from:"2026-01-01"}',
  callable: 'query: (sql:string) => sql',
})) {
  const src = 'declare function send(input:unknown):void; send({params:{'+value+'}});';
  checks[key] = (await inspectWriteSites({[file]:src},binding)).gaps;
}
for (const [key, line] of Object.entries({
  plain: '', middleware: 'app.use("*", auth);', conditional: 'if (enabled) app.use("*", auth);',
})) {
  const src = `export function factory() {
  const app = new OpenAPIHono();
  ${line}
  app.openapi(createRoute({method:"get",path:"/health",operationId:"health"}),ok);
  return app;
}`;
  checks[key] = routeInventory({[file]:src},{entry:file+'#factory',routerClasses:['OpenAPIHono'],assets:[]});
}
function spec(bounds) {
  const schema = {type:'array',items:{type:'string'},...bounds};
  const get = {operationId:'health',responses:{200:{description:'OK',content:{'application/json':{schema}}}}};
  return {openapi:'3.1.0',paths:{'/health':{get}}};
}
for (const [key,a,b] of [
  ['unbounded',{},{}], ['sameBound',{maxItems:8},{maxItems:8}],
  ['changedBound',{maxItems:9},{maxItems:8}], ['sameMin',{minItems:1},{minItems:1}],
]) checks[key] = compareContracts(spec(a),spec(b),{},checks.plain);
console.log(JSON.stringify(checks,null,2));
```

## Second neutral probe

The following input models scalar URL filters separately from the literal probe. Run this snippet from the same directory as `probe.mjs` with the same argument. The virtual program exposed `{ from: any; n: any; }` for the first query and `any` for the second. Both sites yielded the unresolved handle gap. A typed PostgreSQL client nested under a query value and an optional callable query each produced the same diagnostic. The latter two must remain incomplete.

```js
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const load = name => import(pathToFileURL(resolve(process.argv[2], name + '.mjs')));
const { programFor } = await load('typescript-project');
const { inspectWriteSites } = await load('write-sites');
const file = 'src/http.ts';
const binding = { contexts:{}, requiredPaths:[file], transports:{},
  externals:['pg','react-router-dom','@hono/zod-openapi','openapi-fetch'] };
for (const source of [
  "import {useSearchParams} from 'react-router-dom'; import make from 'openapi-fetch'; const client=make(); const [params]=useSearchParams(); const from=params.get('from')||'', n=Number(params.get('n')); client.GET('/example',{params:{query:{from: from || undefined,n:n||undefined}}});",
  "import {z,createRoute} from '@hono/zod-openapi'; createRoute({method:'get',path:'/example',request:{query:z.object({from:z.iso.date().optional(),count:z.coerce.number().int().positive().optional()})}});",
  "import type { PoolClient } from 'pg'; declare const client: PoolClient; send({params:{query:{x:client}}});",
  "declare const value: {query?: (sql:string)=>void}; send(value);",
  "declare const value: {from?:string} & ((sql:string)=>void); const alias:{from?:string}=value; send({query:alias});",
  "import type { PoolClient } from 'pg'; declare const client: PoolClient; send({query:[client]});"
]) {
  const files = { [file]:source }, program = programFor(files), checker = program.getTypeChecker();
  function walk(node) {
    if (node.name?.getText() === 'query') console.log(checker.typeToString(checker.getTypeAtLocation(node)));
    node.forEachChild(walk);
  }
  walk(program.getSourceFile('/project/' + file));
  console.log((await inspectWriteSites(files,binding)).gaps);
}
```

The final two controls above produced `{ from?: string; }` and `{}` for the alias and the array respectively. Both retained the gap in 0.4.2. A non-callable surface type alone would be insufficient evidence to clear them.

## Consumer observations pending installed replay

The consumer reported baseline and join exit 2 with unchanged source, successful application checks and matching database preparation. A slow npm request failed after the outer 300 second timeout in a separate build experiment. Limiting sockets to four completed that experiment. The Harness reproduction above did not repeat the network delay. A separate volume experiment regenerated contract and types, compiled the caller and exercised four commands in three modes. These results guide qualification. They do not establish an installed baseline or authorize new pins.
