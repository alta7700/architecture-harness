# Design

## Context

The accepted [Phase 4 branch](https://github.com/alta7700/architecture-harness/tree/707326460e2beebe409b4461c6a6045e62845d03) runs one TypeScript CLI against two commits. Its driver recognizes `check`, its policy loader selects a graph/budget profile, and nested workspace manifests are currently reported as unsupported. Its Orders/Warehouse tests demonstrate injected dependencies. The [Phase 3 receipt exercise](https://github.com/alta7700/architecture-harness/blob/707326460e2beebe409b4461c6a6045e62845d03/docs/architecture/lifecycle.md) demonstrates why native OpenSpec readiness alone cannot establish approval or conformance.

The maintainer selected a library. Intake and shelf viewing are the starting application. Transfer is the one feature under review. Refusing a full destination must leave the physical copy on its original shelf.

## Goals / Non-Goals

Deliver a reusable profile and a runnable public example under `examples/library`, with synthetic titles and shelf capacities. A developer can start the backend, React client and a disposable PostgreSQL database locally. CI runs the same workflow on committed revisions. The comparative benchmark, lending, returns, production deployment and existing-project migration belong to later work.

## Decisions

### Starting application and feature boundary

| Part | Owner and public surface |
| --- | --- |
| Catalog | Owns book descriptions. Offers a lookup of a known title. Multiple physical copies can refer to the same book. Seed a small collection of titles for the example. |
| Storage | Owns shelves, capacities, copies and each copy's current shelf. Intake calls an injected Catalog lookup and stores a physical copy. A shelf query returns its contents. Transfer adds one placement-changing operation to Storage. |
| Application and client | A consumer-specific bootstrap injects Catalog's public lookup into Storage. The HTTP entry registers handlers from module factories. The React shelf screen uses the generated client and exposes the transfer action when the feature ships. |

Proposed baseline operations are `POST /v1/copies` and `GET /v1/shelves/{shelfId}`. The shelf response includes `shelfId`, `capacity` and copies with stable `copyId` and `bookId`. For transfer, propose `POST /v1/copies/{copyId}/move` with `destinationShelfId`. For an existing copy and two distinct existing shelves, success returns 200 with `copyId` and the resulting `shelfId`. A full destination returns 409 with `code: SHELF_FULL`. React renders the outcome and reloads authoritative shelf contents. Identifiers, HTTP shapes and the persistence design are proposals for review. The owner's full-shelf invariant already stands.

Use one Storage transaction for the capacity decision and the copy placement update. Store one shelf reference per copy. Serialize writers competing for the same destination, including intake, and check its occupancy inside the transaction. Acquire shared resources in a consistent order. The race control starts two distinct moves against the last slot with aligned requests and inspects persisted state after both finish. Another control mutates the refusal path to lose the original placement. A separate Transfers context or an event-driven handoff would introduce an additional consistency boundary around data Storage already owns.

### Onboarding and runner adoption

An onboarding skill or guided CLI step inspects committed manifests, TypeScript configs, production roots, React entry points, persistence access and HTTP registrations. It presents evidence, ambiguity and proposed owners in a short brief. The maintainer confirms unresolved bindings. A targeted update diffs its specific scope and preserves unrelated choices. Library identifiers, roots and dataset names belong to project configuration. A renamed-binding control exercises that separation.

Extend the existing driver, core report and TypeScript profile. The project selects its profile version. Keep framework knowledge, resolver options and adapters in the profile. For the library, bind both the TS backend and React workspace, each compiler configuration, runtime composition, the shared persistence capability and the generated-output paths. Enumerate production files from each approved root. Keep an existing Phase 4 project runnable with its original report contract, pins and required capabilities.

Keep two histories distinct. This phase's Harness PR targets `core/graph-budget-cli` and uses its adopted Phase 4 runner for repository conformance. Package and test the new runner as a candidate, with separately pinned greenfield tools and project dependencies. Use a separate profile/toolchain manifest and lock so the pilot can run without changing the adopted Harness lock. Any necessary amendment of protected Harness inputs goes through a separate scoped decision on its exact diff before activation. Approval of this proposal grants no such amendment.

The library onboarding candidate in its own retained Git history contains its baseline source, selected bindings and immutable locator for the new runner artifact, including package digest, producer revision and toolchain lock. A reviewer verifies the installed package against that pin. The maintainer adopts that library revision in a decision-only commit. The runner installed for a subsequent library check comes from the accepted package locator. A library Git commit identifies library source and policy. It cannot serve as the source tree from which to build the Harness itself. Until library adoption, the feature check returns 2.

### Ownership and public evidence

Use PostgreSQL with one application role for the example. Inventory reachable database handles from the approved production roots. For the first supported adapter, recognize a closed set of parameterized operations on named tables, transaction calls and classified wrappers. Resolve the writer's logical business context, wrapper arguments and finite target sets from source. Check each target against the adopted owner map. Trace to the executing owner across injected public operations. A caller that obtains a raw write handle retains its own actor identity. Verify the fixture database schema and inventory of write-capable paths, including any database-side behavior on which target classification depends. Unclassified driver access, open-ended SQL, unknown actors/targets or a missing persistence module yields incomplete evidence. Do not execute user-supplied SQL to infer that a path is safe.

The positive control writes placement through Storage. A graph-clean Catalog mutation writes placement directly using the same database role. A second mutation hides the target behind an unresolved helper. Exercise exits 0, 1 and 2, including both mutations in the same revision. Exercise ownership reassignment separately in a disposable policy control with a passing new writer and a failing former writer. The library transfer changes placement, with Storage retaining ownership throughout.

Use the Hono/Zod route-definition approach investigated in [Research A11](https://github.com/alta7700/architecture-harness/blob/707326460e2beebe409b4461c6a6045e62845d03/docs/research/phase-1/findings/A11.md). Derive OpenAPI from the backend registry and types from that output. Compile the actual React caller against regenerated types. Independently enumerate registered production routes and check each operation, status and referenced schema. Detect stale schema or types, compare accepted public guarantees even for fields the sample client does not read, and fail closed on unsupported schema constructs. Run the definitive behavioral test against the public HTTP operation and committed database state. Test the screen's interaction with the running API. Handwritten duplicate transport types would remove the link to the backend guarantee.

The trusted driver resolves Git inputs, tools, parsers and expected scope. Isolate candidate-code execution for route rendering, app tests and client builds from the checker and its authoritative reports. Use disposable storage, read-only source inputs, no repository credentials, and only the disposable application database where required. Restrict generation to the accepted toolchain and separate writable outputs. An absent worker result or mismatched digest yields 2. Compare normalized local and hosted evidence on the same pair and retain reports on failure.

### One library OpenSpec change

Create one library change, `move-copy-between-shelves`, after baseline intake and viewing work. The outer Harness change delivers the profile. These two change IDs have different owners, scope and evidence.

1. Record the transfer brief, design, executable acceptance cases and alternative. Bind selectors and versions for the Storage owner, move operation, successful and refused outcomes, referenced schemas and preservation of both shelf contents. Obtain independent design review and real maintainer approval before the first transfer implementation. Hold Apply for late or materially stale approval.
2. Run the accepted runner against the actual baseline and implementation commits. Independently review their diff, the graph, writes, contracts, React caller, behavior and ordinary warnings. A closed warning carries a reason. A change to meaning or doubtful equivalence returns to the maintainer. A justified editorial change can be settled by an independent reviewer.
3. Present the implementation for the maintainer's acceptance. Sync the accepted transfer operation, guarantees and decision history into the project model, record an immutable model locator, then permit native OpenSpec archive. Verify the canonical result and receipts still resolve after relocation. Replay histories for negative tests use explicitly synthetic decisions. Preserve the actual pilot approvals and acceptance separately in retrievable Git objects.

Expose the apply, accept-readiness and archive conditions through the same driver to local OpenSpec guidance and to CI. Native OpenSpec performs the transitions. The Harness reports a satisfied, adverse or incomplete condition with exits 0, 1 or 2. The baseline intake/view build has no move endpoint or transfer handler. The selected scenario in this proposal authorizes planning. The later library transfer decision binds its actual reviewed artifacts.

## Risks / Trade-offs

- A graph-clean writer can bypass its data owner. Compare an inventory derived from production code with classified write sites and test a direct foreign write using the shared application role.
- A generated schema and a fresh client can both describe an incorrect implementation. Query both shelves through the public API after success, refusal and contention. Keep the dropped-placement mutation as a negative control.
- Greenfield installation can accidentally make the project trust its candidate runner. Verify the independent runner pin, project adoption and exact base/head IDs in a fresh consumer and in hosted CI. An unavailable or incompatible profile produces incomplete verification.
