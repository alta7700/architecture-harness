#!/bin/sh
set -eu
tools=$(cd "${1:?pass the npm install prefix}" && pwd)
generator="$tools/node_modules/.bin/openapi-typescript"
compiler="$tools/node_modules/.bin/tsc"
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
cd "$fixture"
ln -s "$tools/node_modules" node_modules

cat > backend.mjs <<'BACKEND'
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const field = "receiptId";
const receipt = z.object({ [field]: z.string() });
const app = new OpenAPIHono();
app.openapi(createRoute({
  method: "get",
  path: "/receipt",
  responses: { 200: { description: "Receipt", content: {
    "application/json": { schema: receipt },
  } } },
}), c => c.json(receipt.parse({ [field]: "r1" })));
const response = await app.request("/receipt");
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { [field]: "r1" });
const spec = app.getOpenAPI31Document({
  openapi: "3.1.0", info: { title: "Receipts", version: "1" },
});
writeFileSync("api.json", JSON.stringify(spec, null, 2));
BACKEND
cat > client.ts <<'CLIENT'
import createClient from "openapi-fetch";
import type { paths } from "./api";
export async function readReceipt() {
  const { data } = await createClient<paths>().GET("/receipt");
  return data?.receiptId;
}
CLIENT

check_caller() {
  "$compiler" --strict --noEmit --target es2022 --moduleResolution bundler --module esnext client.ts
}

node backend.mjs
cp api.json approved-api.json
"$generator" api.json -o api.d.ts
"$generator" api.json -o api.d.ts --check
check_caller
echo "clean: generation, freshness and existing caller passed"

sed 's/const field = "receiptId"/const field = "reference"/' backend.mjs > revised.mjs
node revised.mjs
if cmp -s approved-api.json api.json; then exit 1; else result=$?; fi
test "$result" = 1
echo "stale OpenAPI snapshot: comparison exit $result"
if "$generator" api.json -o api.d.ts --check; then exit 1; else result=$?; fi
test "$result" = 1
echo "stale generated types: checker exit $result"
check_caller
echo "existing caller against stale types: passed"

"$generator" api.json -o api.d.ts
"$generator" api.json -o api.d.ts --check
if check_caller > diagnostics.txt 2>&1; then exit 1; else result=$?; fi
grep -F "Property 'receiptId' does not exist" diagnostics.txt
echo "fresh incompatible types: compiler exit $result"
