# Stage 3 · Python discovery

[Authorization](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/approval.md) · [Tasks](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/tasks.md) · [Verification](../evidence/discovery.md)

The opt-in driver extends the [installed stage 2 pair](../README.md). Commands without an explicit profile go to its original driver. Install from a trusted full Harness clone on macOS arm64 with Bash, Git, Node 24.18.0, npm 11.16.0, OpenSpec 2.2.0, sandbox-exec and the [reference binaries](../../../examples/python-library/tools.sha256) first on PATH. The [installer](../install-discovery.mjs) copies the workers from the Harness commit, records file hashes, installs the [analyzer wheels](analyzers.txt) and rebuilds the consumer with its [separate npm lock](package-lock.json). Cold caches require npm and PyPI access. The checkout, installer, dependency installation and runner-selected Git base are trusted.

## Clean replay

Select the authorized remote SSH engine in DOCKER_CONTEXT and supply its independently expected SSH URI in DOCKER_ENDPOINT. Keep the same exported environment for every step. The [Node comparison](../compatibility.md) also requires Buildx, BSD tar and SSH multiplexing with loopback forwarding. The [replay](../replay-discovery) creates a full temporary clone, verifies the kit and exercises the live controls and checks the historical Node inputs. Add --node-matrix for the optional full historical and candidate comparison. Add --retry-order instead to rerun only the historical command-dispatch test with its original timeout. It prints the review directory. Keep local logs private.

```bash
export PATH="/opt/homebrew/bin:$PATH"
export DOCKER_CONTEXT DOCKER_ENDPOINT
profiles/python/replay-discovery
```

## Read-only onboarding

For a single report, run from the Harness root. Use a new destination. The project can have an independent Git history. The [independent control](../controls/independent.mjs) constructs an empty root and a counter service with GET /sales, no example decisions and no reference Git objects.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH"
work=$(mktemp -d /private/tmp/ah3.XXXXXXXX)
export CHECKER="$work/checker"
node profiles/python/install.mjs "$CHECKER"
node profiles/python/install-discovery.mjs "$CHECKER"
git clone -q -b dev "$CHECKER/python/first-loan.bundle" "$work/project"
runner="$PWD/profiles/python/with-discovery-db"
compare="$PWD/profiles/python/controls/reference.mjs"
cd "$work/project"
cli="$CHECKER/discovery/cli.mjs"
head=$(git rev-parse HEAD)
status=0
node "$cli" onboard --profile greenfield-python@1 --revision "$head" --format json > "$work/inventory.json" || status=$?
test "$status" = 2
```

This mode derives packages, public entries, imports, budgets and registrations. It runs the app factory in a separate process without network access or lifespan startup. The supported layout has one regular Python package under src/, business contexts under modules/, a public.py per context and app/bootstrap/server.py exposing create_app(). Use a project commit to identify the first materialized files. An empty tree, unknown roots, extra workspaces, unresolved factories and unqualified observations remain incomplete. The counter test exercises this layout and the installed FastAPI runtime. Other application stacks and installations remain unqualified.

## First-loan HTTP comparison

Continue in the temporary standalone checkout. The [runner](../with-discovery-db) verifies the selected SSH endpoint, starts a pinned PostgreSQL 18 image with private loopback forwarding and temporary storage, and checks cleanup by run label. The Python parent creates a fresh database per snapshot and variant. It executes only the pinned migration and seed. The fixture hashes come from the Harness installation. A project needs no reference commit to compute them. Changing the reference lock, package name, migration or seed leaves the live trial unqualified. Never supply production credentials.

```bash
status=0
"$runner" node "$cli" onboard --profile greenfield-python@1 \
  --base dce6db45d26f9a5002d1888c6011805fdf2b3a87 --head "$head" \
  --format json > "$work/reference.json" || status=$?
test "$status" = 2
node "$compare" "$CHECKER" "$work/reference.json"
node -e 'const r=require(process.argv[1]); console.log(r.verdict,r.evidence.backend.diff)' "$work/reference.json"
```

Use check with the same base and head flags for a candidate. The core reads committed blobs and reduces the v1 report. Inspect evidence.backend.plan, base, head, links, dispatch and contracts. The proposed bindings and diff exclude variable receipt values. Raw observations retain them and the report includes their digests. Candidate changes to protected settings cannot authorize themselves. A base decision must bind an earlier settings revision and identify different reviewers and maintainers. The single-revision onboarding path never grants adoption. Both commands keep readiness incomplete. Full verification, adoption and lifecycle checks remain later work.

## Boundaries and measurements

- Grimp includes type imports. The AST supplies symbols, aliases, relative targets, re-export sites, literal routes and wiring calls. A direct top-level TYPE_CHECKING guard may use an unmodified typing alias. Unverified guards count as runtime. Cross-context imports require a public entry, verified type guard and approved direction. Bootstrap may use public factories. Sibling composition imports block. Qualified and named member uses follow the underlying re-export. A public module alias grants no direct access to imported adapters. Module and context cycles retain witness chains.
- Domain and application exclude framework dependencies. The first-loan worker identifies the nested application handler returned by its factory. It compares this site with the registered endpoint closure and with code objects reached during a serial request. Container, session and transaction access in presentation remains visible even through dictionary keys and local assignments. Unresolved callable lookups require more evidence. Simple assignments are tracked conservatively within the supported factory layout. Dynamic aliasing and shadowing outside this subset need separate review. Dynamic dispatch, wildcard imports, incomplete Grimp coverage and ambiguous registrations can leave gaps. Arbitrary reflection, monkey patching, custom loaders, decorated callables and background tasks have no general proof.
- Ruff C901 runs with isolated settings and inline suppression disabled. Zero requests every function measurement, including nested functions. It sets no project threshold. Each measurement must match the AST by path, line and name. A scope's maximum is independent of the number of distinct imported business contexts. Each target counts once across aliases and symbols.
- Warnings remain visible for independent, reasoned disposition tied to the report digest. A blocking limit requires the exact decision ID and budget digest. The [control](../controls/graph.mjs) exercises synthetic inputs to the installed reducer. It creates no adopted settings or independent verdict.

## Exposure and compatibility

The fixed rehearsal uses LIBRARY_PREVIEW values 0 and 1. For each, compare FastAPI route contexts, generated schema, the live /openapi.json response, HTTP calls and dispatch traces. An unknown operation cannot add itself to the trusted probe list. Hidden writes retain their owner and invocation obligation. Missing calls remain incomplete. The [sandboxed server](server.py) receives a disposable borrower login. The trusted parent runs the HTTP client. Use public synthetic inputs only. These diagnostics do not provide adversarial isolation or transaction attribution.

The [consumer pin](consumer.json) records the reference FastAPI export and digests of 16 Hey API output files. The installed [generator](client.mjs) uses the existing greenfield SDK helper with Hey API 0.99.0. It rebuilds the pinned caller for live HTTP, regenerates each distinct supported candidate schema in isolation and compiles the [real call](caller.ts) under strict TypeScript 5.9.3. Candidate output never executes. Compare installed and regenerated SDK files, required fields, operation shape, actual responses and compiler diagnostics separately. Check both wire responses against the reference and exported flat receipt properties. Integers outside JavaScript’s safe range and leap seconds are unresolved. Calendar dates, explicit offsets, scalar types and required fields are checked separately from SDK use. The supported evolution controls vary scalar receipt properties only. Unknown shapes and external references cannot reach the generator. [Controls](../controls/contracts.mjs) cover configuration-only routes, a hidden write, stale output, a lost unused field and a broken caller.
