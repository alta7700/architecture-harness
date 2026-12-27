# Design

## Context

See the [proposal](proposal.md) and [0.4.2 reproduction](evidence/reproduction.md). The driver runs contracts and transactions in separate Node processes. Each rebuilds the same dependencies and assumes that Docker can mount paths on the client. The virtual TypeScript program also lacks some external declarations. Each of these boundaries needs its own positive evidence.

## Goals / Non-Goals

**Goals**

Reproduce an unchanged baseline with the normal pinned CLI and join, first on a neutral consumer and then through a separate consumer operator. Preserve the distinction between a demonstrated violation (1) and missing evidence (2). Keep identical evidence independent of engine names, temporary paths and build reuse.

**Non-Goals**

No new deploy target, hosted CI claim, project exception, blanket middleware support, general TypeScript soundness claim or compatibility policy change. No new business owner, shared transaction design or change to the application's authorization logic. No automatic trust in a proposed kit.

## Decisions

### D1. Build once per exact input in a check

Keep the allowlisted manifest paths, required lock, digest-pinned Node base and `npm ci --include=dev --ignore-scripts --no-audit --no-fund`. Use four sockets, one retry, bounded fetch and backoff (initial target 45 seconds per request and 1–5 seconds backoff). Enforce a separate **total** npm deadline of 210 seconds in the trusted recipe. Per-request timeouts alone cannot bound the queue. End the npm process group, print a distinct sanitized deadline marker and return failure. Leave room inside the 300 second Docker limit for image preparation and reporting. Keep the 570 second worker envelope, with a shorter internal cutoff to allow cleanup. A slow daemon or pull can still reach an outer limit. Report that stage honestly.

Capture bounded build output with plain progress and a machine-readable immutable image ID. Retain the npm error code, build stage and exit/timeout cause even when noise follows. Only expose selected safe fields, excluding registry URLs, credentials, SSH configuration, database addresses and arbitrary child output. An unavailable image yields incomplete evidence for each dependent check.

The trusted parent creates a private, fresh directory per check, inaccessible to project code. Only pinned workers exchange a small result there. Key an entry by the selected daemon identity, base digest, full recipe and sorted path/byte pairs with unambiguous lengths or canonical encoding. Publish atomically. Recheck a successful immutable image ID against that engine. Cache a sanitized failure for identical inputs too. A malformed entry or disappeared image yields a gap. Never share results across checks or reuse generated contracts, SQL observations or verdicts. Clean up in the parent. A module-level map would miss the second process. A persistent cache could let a previous failure suppress a fresh check.

### D2. Verify what the daemon can actually read

Carry the selected `DOCKER_CONTEXT` through the driver's child environment along with necessary Docker configuration and SSH agent access for the host CLI only. Explicit context takes precedence over `DOCKER_HOST`. Retain host-only selection when no context is set. Resolve and verify the selected daemon, fail closed on missing or changed identity and never retry on another daemon. No global context changes. Do not pass host control variables or sockets into project containers.

Use one portable transport for the contract and both transaction worker variants. Use the same transport in `doctor` for a small random read witness, including verification and cleanup. A version check cannot establish reachability of source bytes.

1. Prepare a manifest from the exact selected Git snapshot and approved dependency bytes in the driver before lossy text conversion. Validate round trips for text and reject invalid UTF-8. Preserve binary assets byte for byte. Compute a separate manifest from the pinned installed worker files. Include contract worker and storefront SDK, single-owner worker, shared worker and terminal evidence as applicable. Reject unsafe paths, duplicates, collisions, links, special files and out-of-budget input. Exclude local checkout extras and dependency trees.
2. Transfer framed data by stdin to fresh, separately named and labeled volumes using a fixed helper in a trusted digest-pinned image. The helper only writes data, never runs project commands. Use restricted execution, no network and minimal mount access. Set readable file and traversable directory modes. Verify exact sets of paths, kinds, modes, sizes and SHA-256 digests by reading back on the daemon using a trusted reader under the worker identity. Reject missing, extra, altered or partial contents before executing the candidate.
3. Mount the verified inputs read-only, with volume copy-up disabled. Keep trusted modules and candidate files separate. Preserve relative worker imports. Copy working files into bounded tmpfs. Keep the read-only root, user 65534, no network, dropped capabilities, no new privileges and existing CPU, memory and process limits. Only transaction workers get the existing separate PostgreSQL socket mount. Keep the independent observer and all success, forced rollback, late failure and shared checks.
4. Reuse verified, immutable inputs within a worker when identical. Track exact run-owned resources before launching helpers. On failure, timeout or success remove containers before volumes, including partially prepared resources. Parent cleanup covers a terminated child. Only remove resources from this run with matching ownership. Cleanup failures produce a named gap and retain earlier diagnostics. Never retry by using a client bind or lowering isolation. A disconnected daemon may need operator cleanup by exact run identifier.

An SSH copy to a fixed remote directory would require a second trust relationship and leave mutable shared state. Disposable volumes cost extra round trips but keep the daemon responsible for staging and isolation. Qualify SSH on the authorized host only. Preserve local-engine semantics via the same portable workflow and CLI simulation without launching a local daemon.

### D3. Preserve database attribution

In `write-sites.mjs` separate handle escape detection from SQL call attribution. Inspect nested properties, unions, intersections, aliases, optional values and index types with recursion guards. For a property called `query`, discharge this particular suspicion only with proof that its value is ordinary non-callable data. Continue traversal under that property and through siblings. A typed or literal HTTP filter can qualify. A callable constituent, unresolved value, opaque cast or unprovable spread cannot establish that exemption. Never use a path, field name or broad `any` exemption to skip an object.

For the server request shape, resolve the unshadowed named `z` import from `@hono/zod-openapi` and the real `createRoute` request context. Recognize a closed `z.object` expression over known scalar chains including optional ISO dates and coerced positive integers. Require the actual import binding and static arguments, exclude reassignments, replacements, unclassified calls and hidden handles. A lookalike or unresolved constructor stays a gap. The virtual program alone can type both real constructors and unsafe unknowns as `any`. Full external type loading for every snapshot would introduce a separate dependency resolution boundary.

For client filters the virtual checker can infer `{ from: any, n: any }`. Follow immutable local initializers through the actual syntax, including the first binding of a real `useSearchParams` import from `react-router-dom`, its literal-key `get`, an unshadowed numeric conversion and literal or undefined fallbacks. Verify those scalar origins and exclude replacements, unclassified writes or escapes before the call. A type annotation alone is insufficient. Inspect original values before structural narrowing, including a callable assigned to a filter-shaped alias. Traverse array elements even if `noLib` reports `{}`. Keep a gap on opaque sources, unsafe reassignment or unresolved nesting. These rules qualify the two [neutral filter forms](evidence/reproduction.md#second-neutral-probe) without a blanket exception for a client package.

Keep direct, computed and extracted query handling, writer attribution and every ownership check. An unresolved handle escape stays incomplete, and a known foreign write retains its finding even alongside a gap.

### D4. Prove middleware registration preserves the inventory

Follow the same returned router symbol and mounted prefixes in `route-inventory.mjs`. Allow literal scope strings and a narrow set of `use` calls. Resolve the real `bodyLimit` and `cors` imports from `hono/body-limit` and `hono/cors` with finite option forms, including splitting a primitive origin setting and literal method/header lists. Allow proven inline or statically resolved local callbacks for setting cache headers and a guarded 401 refusal with delegation on success. Check the callback body and referenced bindings. An unresolved `auth` identifier in the syntax probe is not a positive example.

Accept a simple conditional only when its condition is a side-effect-free setting and **every** branch consists solely of supported middleware or is absent. Reject route registration in conditions, callbacks, options or mixed branches, router escape or alias mutation, dynamic paths, terminal catch-alls, unknown factories and opaque side effects. Keep unsupported sites visible with exit 2. Compare the resulting operation inventory bidirectionally with the generated document and retain real caller compilation. Middleware recognition proves inventory shape only. An application test must separately establish the observable refusal and successful route.

### D5. Compare array limits as contract data

Normalize `minItems` and `maxItems` at each supported array node in contracts, approved obligations and local references. Require nonnegative safe integers, ordered when both present, with supported item schemas. Retain explicit zero. Reject wrong types, contradictory bounds, missing evidence, unsupported keywords and unresolved references with a location and exit 2. Preserve strict equality on accepted fields. A complete bound addition, removal or change, including a wider response or narrower request, yields 1 with operation and affected guarantee. Identical bounded schemas must still undergo inventory, regeneration, freshness and caller checks. Ignoring the keywords would erase approved obligations.

Parse and compare independently identifiable operations separately. A malformed limit on another operation cannot erase a complete bound violation. Keep both findings with overall exit 2. Do not infer removal from a failed parse or compare unresolvable operation identities.

## Risks / Trade-offs

- Slow networks can exceed the budget even after tuning. Keep the error actionable and retry only in a fresh invocation. Test forced failures without depending on live registry delays.
- SSH staging adds latency and consumes daemon storage. Measure the installed path with cold and reused inputs, inspect cleanup and stop on incomplete evidence.
- Conservative static recognition may reject other legitimate code. Retain an actionable site and add new forms only with positive and adverse fixtures.
- A successful isolated probe can hide integration failures. Require separate installed baseline and join reports with exact revisions and pins. Distinguish the neutral qualification from the consumer's verification.

## Migration Plan

1. After independent review and maintainer approval, commit the executable producer. Keep package version stamping in the existing isolated packaging step. Add `pack-remote-baseline NEW_DIRECTORY PRODUCER_SHA` and `install-remote-baseline NEW_DIRECTORY` to `profiles/greenfield/start/setup.mjs`. Build twice from clean Git inputs and commit the 0.4.3 archive hashes and producer in `profiles/greenfield/transitions/remote-baseline-release.json` in a subsequent kit revision. Verify both tools and driver through a clean install and `install-project NEW_DIRECTORY PROJECT_DIR ACCEPTED_SHA`. Keep historical manifests and installers intact.
2. Supply the local kit and producer SHAs, archive digests, installed fingerprints and commands to the consumer operator. The operator proposes the runner, shrinkwrap, toolchain binding and kit/wrapper references for independent project review. Use separate directories, leave approved policy and application behavior intact and require the project's own adoption decision before trusting the new pair. A project wrapper hard-coded to `install-shared-review` still selects 0.4.2.
3. On the adopted project revision run doctor, reconstruct with `install-project`, then run the ordinary baseline with equal base and head. Compare raw contract generation, client freshness and compilation, every expected transaction command and mode, matching database setup and executed application tasks against the plan independently of the exit status. Missing worker evidence must block the originating check. Require the existing join to verify required receipts and exact revision bindings. Join does not independently replay every single-owner outcome or reconstruct every contract field. Report failures back to Harness and repeat with a newly reviewed pin for any changed producer. Roll back by selecting the previous approved kit and matching protected inputs together. Keep the known incomplete result visible on 0.4.2.
4. Retain sanitized evidence and independent review of the exact implementation diff. No project edits by the Harness operator, automatic acceptance, publication or release.

## Separate delivery work

Track `qualify-postgres-delivery-verifier` after the baseline handoff. The current `delivery-verify.yml` deliberately exits 2 in verified mode after join. Preserve this guard here. A separate proposal must qualify the verifier against the accepted PostgreSQL kit, workflow identity, exact Git inputs, schema and migration receipts, application and architecture join and artifact provenance. Include missing, stale and mismatched evidence controls before changing the template. A green baseline alone cannot authorize promotion.
