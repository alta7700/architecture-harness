# Qualification log

## Before the change

With Node 24.18.0, npm 11.16.0 and the unmodified installation described in [reproduction](reproduction.md), `BASELINE_TOOLS="$OLD_CHECKER/node_modules/architecture-harness-greenfield-tools" node --test profiles/greenfield/test/remote-baseline/http.test.mjs` initially passed 26 of 34 controls. The eight failing controls were the mounted inventory, four data cases and three cardinality comparisons. The real HTTP requests, generation and TypeScript caller (including rejection of the broken caller) ran before the inventory failure. The harness rejected three ordinary middleware registrations and the conditional registration. This is separate from the remote bind failure with exit 125.

The stock `transitions/rehearse.mjs --prepare-only` produced a disposable PostgreSQL history with the 0.4.2 checker. The preflight verified PostgreSQL 18.3, the selected SSH endpoint and the Linux x86_64 engine 29.10.2 by daemon identity. The remote container filesystem reported 128 GiB available. The client had about 1.4 GiB available after installation, so temporary projects run sequentially. Alternate engines are simulated only.

## Reviewed pair

The [operator guide](../../../../../profiles/greenfield/transitions/remote-baseline.md) gives the clean checkout, setup, schema, application, baseline, join and audit commands. The [manifest](../../../../../profiles/greenfield/transitions/remote-baseline-release.json) records the exact archive hashes. Both clean production runs were byte-identical. The [initial code review](producer-review.md) and [second review](producer-rereview.md) explain why the intermediate kits are superseded. Their findings led to corrections in image and container identity, SQL observations, narrowed capabilities, router aliases and schema completeness.

| Step | Evidence |
| --- | --- |
| Producer | `8b95d4e068ac73272737ed573022c292e1dc857b` |
| Kit | `89f7ba68827f23e7316791347d8fd962befd40e4`, only the manifest changed after the producer |
| Installation | Two new directories via `install-remote-baseline` and `install-project`, identical runner, toolchain and driver shrinkwrap |
| Mixed identity | The final producer and driver paired with the previous tools archive in a synthetic Git commit failed `install-project` with exit 2 before creating a checker |
| Historical identity | 0.4.2 reconstructed with its original pair. The existing installer and historical manifest remain available |
| Preflight | 7/7 checks passed, including remote byte readback via the selected SSH daemon |
| Independent verification | [Final reviewer report](implementation-review.md) with archive and installed fingerprints, raw receipt hashes, exact revisions and review limits |

## Installed controls

Use the operator guide's `H` and `HARNESS_CHECKER`, local dependencies from `npm ci --ignore-scripts` in the kit and example, and a dedicated local test administrator. Docker commands inherit the operator's approved SSH context. CLI doubles use a synthetic executable and never contact other engines.

```sh
export HARNESS_GREENFIELD_TOOLS="$HARNESS_CHECKER/node_modules/architecture-harness-greenfield-tools"
export BASELINE_TOOLS="$HARNESS_GREENFIELD_TOOLS"
export BASELINE_DRIVER="$HARNESS_CHECKER/node_modules/architecture-harness/dist/driver/greenfield.js"
export OWN01_REVIEW_ADMIN_URL="$HARNESS_POSTGRES_URL"
export HARNESS_ARTIFACTS="$WORK/controls"
node --test "$H"/test/remote-baseline/*.test.mjs "$H"/test/ownership-review/*.test.mjs
node --test --test-name-pattern='real shared enrollment' "$H/test/transactions-review/shared.test.mjs"
node --test --test-name-pattern='accepted library renders|renaming a used field' "$H/test/contracts-review/public.test.mjs"
```

With the final pair, `npm test` rebuilt the driver and passed 67/67. The separate `npm run verify:package` regression passed on the root package (SHA-256 `4a1e6058aacbd350531457e841ac06df4ac3e1ddcc79e6184e9660a0ad6b3aa4`). The root package test uses its own manifest. The two versioned consumer archives are identified in the pair manifest above.

The two physical contract controls passed. Rendering and compilation on the four-operation historical library returned 0. Renaming a used response field returned 1 and identified a changed public guarantee, stale OpenAPI, stale client and a TypeScript caller error against fresh types.

The combined installed controls passed 64/64. They cover real Hono requests with CORS enabled and disabled, 401 and success, generated types, a broken caller, array limits and missing evidence, and ownership checks against PostgreSQL. The simulated engine cases cover build budgets, reuse of success and failure across processes, invalid bytes, read-only staging, detached identity, daemon changes, worker loss and cleanup errors. The context-selection double originally hit its one-second process startup timeout under load. It now uses the same ten-second identity budget as the production CLI. The Docker and worker limits did not increase.

The first shared qualification exceeded the test's 250-second limit. After verifying the daemon and exact run label, the operator cleaned up one container and three volumes. The corrected transport limits redundant SSH operations and the shared observer reads projections in one statement snapshot. On the final pair the original shared test passed all 16 modes in 200.2 seconds, including both contention orders, fault points, retry and expiry. The last three completed shared test labels each had zero containers and zero volumes on a separate check. This additional run is separate from the independent single-owner replay.

## Storefront transport check

An additional check used `node "$H/astro/prepare.mjs" "$WORK/astro" astro` in a new directory. The first dependency build failed with the specific npm `EIDLETIMEOUT` diagnostic before the outer Docker timeout. A fresh invocation with identical inputs passed. No retry setting or lock changed. The installed contract worker rendered eight paths, generated 16 SDK files and compiled 22 files with exit 0. All bound pages appeared in compiler coverage and cleanup reported no gaps. This exercises the worker transport and compilation only.

To repeat after preparing that fixture, run the following from the kit root with the approved context and installed tools.

```sh
(
  cd "$WORK/astro"
  node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const tools = process.env.HARNESS_GREENFIELD_TOOLS;
const { contractWorker, dependencyImage, contractInputs } = await import(tools + '/container.mjs');
const { DockerRun } = await import(tools + '/remote-docker.mjs');
const paths = ['package.json', 'package-lock.json', 'apps/api/package.json', 'apps/site/package.json'];
const manifests = Object.fromEntries(paths.map(p => [p, readFileSync(p, 'utf8')]));
const binding = JSON.parse(readFileSync('.architecture/contracts.json'));
const files = { ...manifests };
for (const d of readdirSync('apps', { recursive: true, withFileTypes: true })) {
  if (!d.isFile()) continue;
  const p = d.parentPath + '/' + d.name;
  files[p] = { base64: readFileSync(p).toString('base64') };
}
const run = new DockerRun(), gaps = [];
try {
  const image = dependencyImage(manifests, run);
  const mounts = contractInputs(run, files);
  const invoke = request => contractWorker(image, undefined, request, { run, mounts });
  const document = invoke({ mode: 'render', binding });
  const { generated } = invoke({ mode: 'storefront-sdk', binding, document });
  const result = invoke({ mode: 'storefront-compile', binding, generated });
  console.log(Object.keys(document.paths).length, Object.keys(generated).length, result.exit, result.covered.length);
  assert.equal(result.exit, 0);
  for (const p of binding.storefront.pages) assert.ok(result.covered.includes(p), p);
} finally {
  run.cleanup(gaps);
  assert.deepEqual(gaps, []);
}
JS
)
```

## Equal-revision rehearsal

The first application attempt lacked the pinned Chromium headless shell and reported 12/13. That result did not qualify. After installing the example's Playwright shell, the final pair produced the following results on `5a7809a056793c64da8f0272815d00df14326ef6`.

| Check | Result |
| --- | --- |
| Two isolated PostgreSQL preparations | Byte-identical, receipt SHA-256 `68f0ec91796993074541ec86fe8ab52a2e05e5703d4012bba76c542d4210a7e6` |
| Application | Full uncached Nx, 13/13, exit 0 including PostgreSQL and browser |
| Architecture | Exit 0, no gaps or blockers, web function complexity warning BUD-01 preserved |
| Public operations | Five mounted operations matched the document. OpenAPI `4aca44db7cdf9c0cceb095ac97dd144a58192381818547213b50d5a7d63d11cb` and generated client `78ba9ac4d5dbfcdcd784d3c22ffbf6df4b2a4fca75736837060d7d912189772c` matched Git, compiler exit 0 |
| Storage.acceptCopy and Storage.moveCopy | Each observed one commit (0 → 1), one forced rollback (0 → 0) and one late-use check (0 → 0, both attempts refused) |
| Join | Exit 0, identical bytes on independent replay |
| [Independent checks of the inputs](../../../../../profiles/greenfield/test/remote-baseline/audit.mjs) | Rejected a different revision, missing application task, missing application database, missing architecture schema and changed tools pin |

The work uses a single remote Docker daemon with ordinary layer caching and pre-existing local npm caches. The forced timeout and changed-engine controls are simulations. The qualification does not cover every possible registry delay, hosted CI, delivery or a general TypeScript provenance proof. The verified delivery template still refuses to promote after join. Track its PostgreSQL verifier separately under `qualify-postgres-delivery-verifier`.

## Separate consumer verification

The consumer operator reported a green equal-revision baseline with the independently approved binding to interim kit `96ac33f`. The two PostgreSQL preparations agreed. All eight application tasks ran uncached. The operator checked all eight HTTP operations, generated artifacts and compilation, all twelve outcomes for four commands and a matching join. Application, architecture and join returned 0. A complexity warning remained. That binding predates the last two D3 fixes and cannot qualify `89f7ba6`.

On the final kit the operator independently installed the pair, checked the fingerprints, verified the remote snapshot and inspected the committed application. The operator reproduced the two earlier database capability misses and confirmed both now fail, alongside hidden route and array limit controls. Separate review of the proposed protected inputs passed. The project owner approved the exact binding to the final pair. The earlier baseline cannot be carried forward to this revision. All private material stays with the operator.

The operator then ran the normal baseline on the newly adopted revision with kit `89f7ba68827f23e7316791347d8fd962befd40e4`. The installed pair matched the direct installation. Independent PostgreSQL preparations agreed byte for byte. Application, architecture and join exited **0 / 0 / 0**. All eight tasks passed uncached, eight API operations matched, the regenerated document and types matched Git, and the compiler exited 0. Twenty SQL sites included five writes. Each of four commands had exactly one success (0 → 1), injected rollback (0 → 0) and refused late-use case (0 → 0). The server complexity warning remains visible. No check, threshold or exception changed.

The Harness operator read the original results independently, checked all fourteen file hashes, compared Git, policy origin, installation, planned tasks, operations, SQL outcomes and transaction boundaries, and reproduced the same join with a separate installation. Both cross-revision combinations of successful reports failed. The consumer's CLI join with the older application report exited 2. This evidence is limited to a local baseline on the approved inputs. Project-specific identifiers, routes and raw evidence remain in the private project.

## Submission

`openspec validate verify-remote-typescript-baseline --strict` and `openspec validate --all --strict` passed (14/14). The proposal, design and delta are unchanged from `24d4552`. Only documentation, review evidence and task status follow the reviewed kit. The change awaits maintainer acceptance before synchronization or archive. No publication or deployment was performed.
