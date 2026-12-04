#!/usr/bin/env bash
# Rehearse a transfer to a separate disposable PostgreSQL container on a new runner.
set -euo pipefail
handoff=$1
receipt=$2
pg_container=$3
kit=$(cd "$(dirname "$0")" && pwd)
scratch=$(mktemp -d)
backend="workshop-backend-${RANDOM}-$$"
image=node:24.18.0-bookworm@sha256:5711a0d445a1af54af9589066c646df387d1831a608226f4cd694fc59e745059
cleanup() {
  docker rm -f "$backend" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT
python3 - "$handoff" <<'PY'
import hashlib, json, os, pathlib, re, sys
handoff = pathlib.Path(sys.argv[1])
auth = json.loads((handoff / 'authorization.json').read_text())
source, digest = os.environ['SOURCE'], os.environ['DIGEST']
assert re.fullmatch('[a-f0-9]{40}', source) and re.fullmatch('[a-f0-9]{64}', digest)
assert auth['source'] == source and auth['sha256'] == digest
assert auth['productionAuthorized'] is True and auth['environment'] == 'test'
assert hashlib.sha256((handoff / 'release.tar').read_bytes()).hexdigest() == digest
PY
python3 "$kit/unpack-workshop.py" "$handoff/release.tar" "$scratch/release"
# The production service binds to loopback. Its network namespace contains the rehearsal DB and the probe.
sandbox=(--rm --read-only --user 1000:1000 --cap-drop=ALL --security-opt=no-new-privileges
  --tmpfs /tmp:rw,nosuid,nodev --network "container:$pg_container")
runner=(docker run "${sandbox[@]}" -v "$scratch/release:/release:ro" -w /release
  -e DATABASE_URL=postgresql://postgres:fixture@127.0.0.1:5432/workshop_prod_test)
"${runner[@]}" "$image" node scripts/migrate.mjs
"${runner[@]}" -d --name "$backend" -e PORT=4391 "$image" node service.cjs >/dev/null
docker run "${sandbox[@]}" -i -v "$kit:/probe:ro" "$image" node --input-type=module - > "$scratch/observed.json" <<'JS'
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { observeWorkshop } from '/probe/workshop-runtime.mjs';
const address='http://127.0.0.1:4391';
for (let i=0;i<100;i++) {
  if ((await fetch(address+'/devices').catch(()=>null))?.status===200) break;
  await delay(50);
}
const result=await observeWorkshop(address);
assert.equal(result.duplicateDeviceStatus,409);
assert.equal(result.queueInfoStatus,404);
assert.deepEqual(result.features,['report-device-conflict']);
console.log(JSON.stringify(result));
JS
device=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["deviceId"])' "$scratch/observed.json")
[[ "$device" =~ ^release-[a-f0-9-]{36}$ ]]
stored=$(docker exec "$pg_container" psql -X -U postgres -d workshop_prod_test -tAc "SELECT status FROM equipment.devices WHERE device_id = '$device'")
test "$stored" = active
python3 - "$scratch" "$receipt" <<'PY'
import functools, http.server, json, os, pathlib, sys, threading, urllib.request
scratch, receipt = map(pathlib.Path, sys.argv[1:])
observed = json.loads((scratch / 'observed.json').read_text())
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=scratch / 'release')
with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    address = f'http://127.0.0.1:{server.server_port}'
    assert b'<main id="desk">' in urllib.request.urlopen(address + '/desk/index.html', timeout=5).read()
    contract = json.load(urllib.request.urlopen(address + '/openapi.json', timeout=5))
    assert '409' in contract['paths']['/devices']['post']['responses'] and '/queue-info' not in contract['paths']
    server.shutdown()
result = dict(source=os.environ['SOURCE'], sha256=os.environ['DIGEST'], testedEnvironment='test',
              observedEnvironment='rehearsal-prod', deskStatus=200, servedOpenApiStatus=200,
              persistedDatabaseStatus='active', **observed)
receipt.write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps(result))
PY
