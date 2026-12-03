# How the build reaches a verdict

The [version 1 report](examples/check-report.json) is a wire example for a small project that requires the Phase 4 graph and budget capabilities. Its repeated-digit Git IDs and digest are illustrative. A real driver obtains commit and tree IDs from Git, the lock blob from the accepted lock and the SHA-256 from the resolved policy bytes. A real report binds each adapter response to those immutable inputs at invocation. Each response retains the digest of the input envelope seen at invocation. In format 1 hash the UTF-8 bytes of the input object serialized with sorted keys, compact JSON separators and no trailing newline. The fields in this identity are strings. Recompute that digest independently when consuming the response. A stale response keeps its original digest. The greenfield profile in the [policy example](examples/policy.json) requires four further checks.

## Reading the envelope

Start with the candidate tree and the approved roots, options and required capabilities. Enumerate expected files or operations independently of what the runner later reports. Include newly added in-scope files and reachable modules outside an entry directory. Each required row identifies a check, rule, scope and expected inventory. Each adapter result identifies the producing version, its input, command, status, reporter, coverage, unresolved items, findings and raw evidence. The two adapters can consume the same underlying graph while having different coverage obligations.

Here `checkout.ts` imports a Catalog internal. Both required scopes are covered. The adapter maps the raw edge to DEP-01 finding G1, with source and target. The budget counts one distinct external context against a strict greater-than-one warning. The combined expected exit is 1. In a real run preserve the native report or its retrievable immutable artifact alongside the normalized records. In this example the evidence sections give just the relevant raw values.

| Independent mutation to that report or its inputs | Expected result |
| --- | --- |
| Import a public Catalog type through its public entry in the permitted direction. Verify that the compiler erases the import and cover the entry in the fresh scan. | 0, complete. |
| Start from that control, add a second permitted external context, and cover its new files. | 0, warning. Two distinct contexts exceed one. Record module, unit, value, threshold and severity. The reviewer must give a reasoned disposition before acceptance. |
| Use the same measurement and an approved hard binding above one. | 1, BUD-01 error. A threshold of exactly two would pass for a measurement of two under the strict `>` comparison. |
| Emit G1 with native JSON exit zero. | 1, report retains the adapter's zero and the finding. |
| Drop the required budget result, leave the graph clean. | 2, missing `module-budgets` for Loans. |
| Provide a prior head's result with identical filenames, or a mismatched policy or lock. | 2, stale input identity. |
| Send invalid JSON, an incompatible envelope, an unexpected tool exit, or a crashed required process. | 2, name the failed adapter and retain its diagnostic. Independently valid results remain usable for diagnosis. |
| Omit the expected Catalog module or a whole expected workspace from coverage while claiming success. | 2, list the omitted scope. An empty findings array cannot establish coverage. |
| Preserve G1 and omit the budget result. | 2, retain both blocking G1 and missing budget evidence. |

The result computed from complete required evidence is 1 if any blocking finding remains and 0 otherwise. Incomplete evidence takes precedence in the exit status. A settlement of an ordinary warning belongs in the conformance record. A required adapter cannot substitute a warning for missing evidence.

## Graph and ownership witnesses

The following cases apply the accepted first-profile business-module rules to the library project. Paths in the graph rows are relative to `apps/api`. A project-approved binding chooses whether each dependency is allowed. Independently of the underlying analyzer's exit convention, the expected Harness exit is 1 for a complete scan with a blocking finding.

| Case | Witness in the candidate | Evidence and expected verdict |
| --- | --- | --- |
| Erased public type | Loans imports two types from `catalog/public.ts` in the permitted direction. Both disappear from JavaScript. | One Catalog dependency. Clean control, 0. |
| Direct public operation | Loans imports Catalog's public `canLend` operation, including an erased import solely for `typeof canLend`. | DEP-01, exit 1. The original Phase 3 public-import control gave 0. |
| Injected public operation | The Loans bootstrap passes Catalog's public `canLend` function to the Loans factory. | The business-module call adds no source import. With complete clean evidence the graph exits 0. A separate public test exercises refusal. |
| Direction | `catalog/domain/price.ts → catalog/adapter/store.ts` | The domain layer can depend only on domain. Record both endpoints and DEP-01, exit 1. |
| Internal import | `loans/application/checkout.ts → catalog/domain/price.ts` | The permitted context direction still requires the public entry. DEP-01, exit 1. |
| Context cycle | Retain the erased public-type import. A separate Catalog file imports a public Loans type from `loans/public.ts`. Neither entry leads back to the importing file. | The file graph is acyclic. Its two witnessed context edges form Loans → Catalog → Loans. Report the cycle and the disallowed reverse direction, exit 1. |
| Coupling | Loans imports public types from Catalog twice and, after approved scoped onboarding and a permitted edge, from Reservations once. All three imports disappear from JavaScript. | Count two distinct external contexts. An approved warning above one produces exit 0 with BUD-01. The same approved hard standard produces 1. |
| Unresolved edge | A computed import in a required module has no finite set of resolved paths. | Identify the module and unresolved expression. Partial graph coverage yields 2. |

For the write cases an approved change reassigns `prices` from Loans to Catalog. Catalog owns `titles`, Loans owns `receipts`. CI enumerates the project entry points, follows imports, finds all sites that acquire or accept a write handle, identifies the logical actor through wrapper calls and resolves all possible targets. The database role can be shared. Coverage assumes the profile can classify every persistence dependency and obtain a closed inventory for the supported source language.

| Call or mutation | Actor and targets | Expected CI evidence |
| --- | --- | --- |
| Catalog's registered store updates prices | Catalog → {prices} | One owner matches. Clean, 0. |
| Loans calls the injected Catalog.changePrice operation, which validates its command and writes through Catalog's store | Catalog performs the write to {prices} | The consumer crosses an approved public operation. The underlying owner write passes, 0. |
| Loans' store still updates prices directly after the move | Loans → {prices} | A known foreign write produces OWN-01, exit 1. Reassigning ownership requires this failing control and the passing new-owner control. |
| Catalog uses a shared helper for prices or titles | Catalog → {prices, titles} | Resolve both argument values and their owners. Both are Catalog's, 0. |
| The same helper can also reach receipts | Catalog → {prices, receipts} | Retain the receipts witness and call chain. One foreign destination makes the result 1. |
| A generic public proxy forwards an unconstrained destination | Actor known, target set open | The public export establishes no bounded write operation. Identify the unresolved site, exit 2. |
| Prices has zero or two owners, or a shared helper's acting context cannot be derived | Dataset or actor lacks a unique binding | Record the affected dataset or call site and candidate bindings, exit 2. |
| A newly reachable module opens an unmodeled driver or passes its handle to unclassified code | Coverage lacks the new path | Identify the entry, module and unresolved capability, exit 2. A known foreign write elsewhere still appears in the report. |

The accepted PostgreSQL adapter combines source-level write witnesses with the database catalog. A known foreign write blocks verification. An unclassified writer, unresolved target or missing effect leaves it incomplete. UOW-01 separately checks transaction participation for each bound command, including success, forced rollback and calls through a retained repository. [Ownership controls](../../profiles/greenfield/test/ownership-review/) · [Transaction controls](../../profiles/greenfield/test/transactions-review/participation.test.mjs)

The [Research graph probe](../research/phase-1/findings/A05.md) records the historical native import results with dependency-cruiser 18.9.0. The [Phase 4 decision](../adr/0003-core-check-adoption.md) and [package verification](../../openspec/changes/archive/2026-12-01-implement-core-check-loop/verification.md) identify the adopted graph verdicts. Its native exits for clean, direction, internal import and cycle are 0, 1, 1 and 2. The [budget probe](../research/phase-1/findings/A06.md) demonstrates why JSON output needs inspection even when the tool exits zero.

## Trace a public guarantee

In version 1, Loans' backend route for `GET /receipt` declares a successful response with a required string `receiptId`. Render the route registry to a fresh OpenAPI document in an isolated directory. Generate typed paths into the same directory. Check both against committed outputs, compare the fresh public schema with the approved version, and compile an existing React transport caller against the freshly generated paths. Record the route, response selector, authoritative baseline, generator and compiler versions and each command result.

| Candidate relative to the accepted v1 API | Freshness | Compatibility and callers | Expected decision |
| --- | --- | --- | --- |
| Unchanged guarantee and up-to-date output | Clean | Baseline comparison and existing caller pass | 0. |
| Rename `receiptId` to `reference` but leave the generated artifacts unchanged | Both generated outputs differ | The v1 comparison finds the removed guarantee. Old types can still satisfy the caller. Compiling it against fresh types reports TS2339. | 1. Regenerating fixes freshness only. |
| Remove a guaranteed field from a status operation unused by the checkout caller | Fresh after regeneration | The checkout caller compiles. The baseline comparison still reports the second affected operation. | 1. |
| Publish v2 with `reference`, keep v1 for its supported callers | Verify fresh artifacts for both versions | Record the approved operation/version transition and show the existing v1 caller and new v2 caller both work. | 0 when all other checks are complete and clean. |
| Retire v1 while a supported consumer still reads `receiptId` | Fresh | The maintainer's transition record requires evidence of migration or end of support. A known still-supported consumer violates that obligation. | 1. Missing required transition evidence instead gives 2. |
| Approved retirement of v1, plus the unapproved status break | Fresh | Preserve both baseline differences. Close only the named retirement after verifying its consumer evidence. | 1 for the remaining status break. A new accepted baseline follows acceptance and sync. |

The [A11 probe and pinned commands](../research/phase-1/findings/A11.md) exercise one Hono/Zod route, openapi-typescript 7.10.1 and TypeScript 5.9.3. They reproduce freshness and caller results for the rename. An OpenAPI diff by itself establishes only a document difference. This probe cannot establish the continued behavior of unexercised consumers, a migration or retirement. In the accepted library the contract adapter checks the registered routes, generated artifacts, approved guarantees and actual React caller. Dropping the move's 409 response or widening its refusal codes each returned 1. The independent reviewer assesses transitions that require evidence about supported consumers. [Installed contract controls](../../profiles/greenfield/test/contracts-review/public.test.mjs) An unresolved schema reference leaves the affected comparison incomplete.
