# architecture-verification Specification

## Purpose

Give a reviewer reproducible local and CI verdicts for the rules that apply to the code under review.

## Requirements

### Requirement: Reproducible verdicts with explicit coverage
For the same source, approved inputs and pinned tools, the stand-alone check SHALL produce equivalent findings, coverage and exit status locally and in CI without a coding agent, model service or OpenSpec. It SHALL identify the revision, effective policy, required checks, scopes, tool versions, invocations and results. An incomplete required check and a confirmed violation SHALL both produce a failing exit. If both occur, the report SHALL preserve both.

#### Scenario: An analyzer returns success with a mandatory finding
- **WHEN** a supported reporter emits a forbidden dependency and the process exits zero
- **THEN** the CLI records both the raw status and the finding, identifies the rule and source, and exits with a violation.

#### Scenario: A report omits part of its input
- **WHEN** a required adapter omits one in-scope workspace, produces malformed output or returns evidence from a different revision
- **THEN** the CLI identifies the unmet coverage obligation, preserves any valid findings and exits incomplete.

### Requirement: Graph and budget evidence
The Harness SHALL check permitted directions and public entries, aggregate file edges into the declared context graph for cycle detection, and report metric values in their bound module, unit and comparison. Ordinary warnings SHALL remain visible for independent disposition. An exceeded approved hard limit SHALL fail the check.

#### Scenario: A cycle appears only after aggregation
- **WHEN** separate acyclic file pairs produce context edges A to B and B to A
- **THEN** the report shows the context cycle with witness edges and the CLI exits with a violation.

#### Scenario: The same measurement has two approved severities
- **WHEN** a module exceeds a warning budget in one binding and an approved hard budget in another test binding
- **THEN** the first check succeeds with an identified warning for review and the second exits with a violation.

### Requirement: Complete greenfield write coverage
The reference profile SHALL account for all in-scope write-capable code paths and possible targets, identify the acting context and require one data owner per target. A direct foreign write SHALL block CI. An unresolved actor, target, owner or unsupported write path SHALL block CI even when another observed call is valid.

#### Scenario: Ownership moves to Catalog
- **WHEN** Catalog becomes the owner of prices and Checkout still needs to request changes
- **THEN** Catalog's write and Checkout's call to Catalog's approved public operation pass, and a direct write from Checkout fails.

#### Scenario: A helper conceals an unverified write
- **WHEN** a shared helper accepts an unbounded target or another in-scope module opens an unmodeled database access path
- **THEN** verification reports the unresolved site and fails. A finite target set passes only when every possible write is authorized for its actor.

### Requirement: Fresh and compatible public contracts
For the reference profile the backend-owned definition SHALL determine the exported contract and typed client surface. Verification SHALL separately establish artifact freshness, compatibility with the approved public baseline and a representative existing client's typecheck on fresh output.

#### Scenario: Fresh generated types no longer support a caller
- **WHEN** a guaranteed response field is renamed
- **THEN** stale committed artifacts fail freshness, and regeneration exposes the incompatible response against the baseline. A representative caller that still uses the field fails the typecheck on the regenerated types.

#### Scenario: The sample client never reads the field
- **WHEN** a public field is removed and the representative client still compiles
- **THEN** the compatibility check reports the affected operation against the approved contract even with a passing client result.

#### Scenario: One incompatibility has an approved transition
- **WHEN** the maintainer authorizes a particular operation and version change and the baseline comparison finds a second breaking difference
- **THEN** both findings remain visible. Only the approved difference can be closed after verifying its transition evidence and support obligations. A still-supported consumer broken by retirement or an unapproved second break blocks acceptance. Missing required transition evidence is incomplete.

### Requirement: Direct verification of two Git revisions
The installable CLI SHALL accept full base and candidate commit IDs, an optional change ID and JSON output. It SHALL read the committed inputs, identify the accepted baseline and toolchain, and emit the version 1 verification report on stdout. Local and CI runs SHALL produce the same normalized verdict, findings and coverage for the same inputs. Required diagnostic evidence SHALL remain available for failing runs.

#### Scenario: An uncommitted fix and different working directories
- **WHEN** a local working tree contains a fix absent from the candidate commit and CI starts in a fresh checkout of that candidate
- **THEN** both runs report the candidate's violation with identical logical source paths, rule IDs and exit 1. Committing the fix and checking its new revision can produce exit 0.

#### Scenario: A candidate removes part of the accepted policy
- **WHEN** the candidate drops a required checker or source scope without approval, and all checks under the accepted baseline still pass
- **THEN** the CLI records the policy violation and exits 1. If required evidence is also unavailable, it exits 2 and preserves both reasons. A missing accepted base cannot yield success.

#### Scenario: The project requires an unavailable capability
- **WHEN** the policy requires write-ownership evidence and the installed slice supplies only graph and budget checks
- **THEN** the report names the missing capability and exits 2 even if every available adapter succeeds.

### Requirement: TypeScript dependency witnesses
For each resolved in-scope TypeScript edge the report SHALL identify its source path, resolved target path and kind (erased or runtime). The check SHALL enforce layer direction and public entries for both kinds. It SHALL detect cycles on the source context graph and show the witness edges. For each bound module it SHALL list and count distinct imported contexts once each, including contexts used only through types.

#### Scenario: Erased public types in an approved direction
- **WHEN** Orders imports two public types from Warehouse's `public.ts` in an approved direction, the approved compiler erases both imports, and all other required checks pass
- **THEN** the CLI exits 0 and lists Warehouse once in Orders' coupling measurement.

#### Scenario: Two erased public-type dependencies form a source cycle
- **WHEN** Orders and Warehouse each import a public type from the other, both imports are fully erased, and both directions are individually allowed
- **THEN** the source graph reports the blocking Orders → Warehouse → Orders cycle with both resolved witnesses. With complete required evidence the CLI exits 1.

#### Scenario: An alias resolves to a private entry or cannot be resolved
- **WHEN** an in-scope import or re-export uses an alias that resolves to another context's internals
- **THEN** the check identifies the resolved target and the public-entry violation even for type-only use. A required alias or dynamic target whose coverage cannot be established is reported as incomplete.

### Requirement: Direct imports between business modules
In the first TypeScript profile, a business module SHALL directly import from another business module only through its `public.ts`, in an approved direction, for public types whose imports are fully erased. The check SHALL block imports of foreign operations and all imports that load the foreign business module at runtime. It SHALL retain the distinct-context measurement when reporting a violation.

#### Scenario: Direct import of a public operation without a cycle
- **WHEN** Orders directly imports and calls `warehouse.reserve` from Warehouse's public entry in an allowed direction, with no reverse edge
- **THEN** that single cross-business value import is a blocking DEP-01 finding. The CLI exits 1 with complete evidence. If Orders also imports a public type from Warehouse, its measurement still lists Warehouse once.

#### Scenario: An erased import names the provider's operation
- **WHEN** Orders imports Warehouse's value export `reserve` with `import type` and uses `typeof reserve` to derive its dependency signature
- **THEN** the CLI identifies the public value export and blocks the cross-business import even if the entire import disappears from JavaScript. Orders defines its required signature locally. An unresolved required symbol or alias yields incomplete evidence (exit 2).

#### Scenario: A type specifier leaves a runtime load
- **WHEN** Orders imports a public Warehouse type with inline type syntax and the approved compiler settings preserve an empty import that loads Warehouse
- **THEN** the CLI reports the retained runtime edge and exits 1 with complete evidence. Under settings that fully erase the import, the same otherwise clean fixture passes.

### Requirement: Consumer-specific bootstrap
The first TypeScript profile SHALL support plain factories exported through `public.ts` with explicit dependencies defined by the consumer. Its application entry SHALL create each business-module instance once, invoke each consumer's assembly function, and register the resulting handlers. The graph check SHALL enforce the import boundaries of business modules and assembly files using their declared roles.

#### Scenario: Opposite operation calls with an acyclic import graph
- **WHEN** `app/bootstrap/orders.ts` injects Warehouse's reserve operation into Orders' checkout and `app/bootstrap/warehouse.ts` injects Orders' authorization operation into Warehouse's shipment, using public entries and the same instances from the common entry
- **THEN** both handlers can call their injected functions in their respective use cases. With complete, clean evidence the graph check exits 0. The calls through parameters introduce no source edges into the business modules' cycle or coupling calculations.

#### Scenario: Business module imports bootstrap
- **WHEN** a module in Orders imports application bootstrap in an otherwise clean fixture
- **THEN** the CLI identifies the business-to-bootstrap edge and exits 1 with complete evidence.

#### Scenario: Bootstrap imports a private module file
- **WHEN** the Orders assembly file imports Warehouse's private reserve implementation directly instead of its public entry in an otherwise clean fixture
- **THEN** the CLI identifies the resolved private target and exits 1 with complete evidence.

#### Scenario: The common entry creates a module through a private factory
- **WHEN** both consumer assembly files use public entries but the common application entry imports Warehouse's private instance factory
- **THEN** the CLI identifies the private target and exits 1 with complete evidence. The common entry can import the module's public factory and both consumer assembly functions.

#### Scenario: Consumer assembly imports another consumer's assembly
- **WHEN** `app/bootstrap/warehouse.ts` imports `app/bootstrap/orders.ts` in an otherwise clean fixture
- **THEN** the CLI identifies both assembly paths and exits 1 with complete evidence, even when the import graph is acyclic.

### Requirement: Independent evidence of public behavior
The reference fixture SHALL test public behavior independently of the import graph. The Orders test SHALL supply a test function through the real checkout factory. The Warehouse test SHALL exercise its real reserve operation through the public API.

#### Scenario: The registered handlers share the initialized modules
- **WHEN** the common entry initializes the fixture and the registered checkout successfully reserves available items
- **THEN** the fixture observes one creation of each module and the reservation through the public API of the same Warehouse instance created at startup.

#### Scenario: Orders forwards requested items and handles refusal
- **WHEN** a checkout for two distinct line items uses a recording reserve function that returns a refusal
- **THEN** the test verifies the items and quantities passed to that function and the checkout's refusal result. A mutation that drops an item fails the test even when the graph check passes.

#### Scenario: Warehouse refuses an unavailable reservation
- **WHEN** a reservation requests more units than Warehouse has in stock
- **THEN** through the public API the test observes a refusal, no new reservation and unchanged stock.

### Requirement: Measured module budgets in the core slice
The CLI SHALL measure distinct imported contexts and the maximum function cyclomatic complexity in a bound module. It SHALL report the metric definition, scope, unit, value, comparison, threshold and severity, with a witness for an exceeded budget. Only a project-approved hard binding may turn a measured excess into a blocking budget finding.

#### Scenario: Equal and exceeded thresholds
- **WHEN** a module is exactly at a strict greater-than threshold and a committed edit puts it one unit above
- **THEN** the baseline passes. The candidate reports a warning with exit 0 for an ordinary budget, or a violation with exit 1 for an approved hard budget, when all required evidence is complete.

#### Scenario: Measurement coverage and a simultaneous graph violation
- **WHEN** an in-scope file is absent from required measurement coverage while another verified file has a forbidden dependency
- **THEN** the report preserves the proven violation and identifies the missing scope, and the CLI exits 2 even if an analyzer's process exited zero.

### Requirement: Derive reviewable backend evidence without transferring authority

The installed checker SHALL present reproducible backend facts with their source, scope and confidence in resolution. It SHALL distinguish inferred settings, approved intent and actual behavior. A candidate SHALL NOT authorize its own policy or supply the sole evidence of its conformance.

#### Scenario: A new operation is proposed under a known owner

- **WHEN** a project prepares the pre-Apply decision for a command under existing owner and transaction bindings
- **THEN** the plan identifies the intended operation, owner, required access, public guarantees and verification obligations for independent review and maintainer approval
- **AND** the checkpoint requires no implementation paths, SQL sites or observations from the future command.

#### Scenario: The implemented operation is checked against the decision

- **WHEN** the authorized command has been implemented
- **THEN** discovery derives actual entries, source paths, SQL sites, reached objects and observed participants with origins and a diff against the accepted base
- **AND** verification compares those facts to the approved obligations without manual re-entry. A newly observed access or outcome cannot authorize itself.

#### Scenario: Source, registration and execution disagree

- **WHEN** an approved handler remains present but composition selects a different handler and tests still invoke only the original one
- **THEN** the report distinguishes the source declaration, active registration and observed invocation with separate witnesses
- **AND** the verified mismatch remains visible alongside the gap for the unexercised active handler.

### Requirement: Preserve attribution across backend verification runs

For profiles emitting the common evidence contract, each required observation SHALL be attributable to its protected plan, tools, revision and execution. The checker SHALL validate each run independently before comparing stable facts and SHALL retain original evidence and its digests.

#### Scenario: A reviewer validates a different commit

- **WHEN** a reviewed implementation and the subsequent verdict tree produce equivalent verified outcomes with fresh execution identities and database-generated values
- **THEN** the comparison accepts equivalent facts only after validating each tree's scopes, observations and value origins
- **AND** the result retains both original identities and digests for independent inspection.

#### Scenario: A single observation is altered or absent

- **WHEN** separate controls substitute the operation, actor, SQL, transaction participant, generated timestamp or snapshot from another attempt
- **THEN** each established mismatch blocks even if the remaining stable facts and global totals agree
- **AND** a missing required observation, unsupported payload version or ambiguous attribution exits 2 with the affected scope and preserves any proved violation.

### Requirement: Isolate profile selection and preserve installed verification

Introducing another backend adapter SHALL preserve existing TypeScript project settings, historical pins, verdict semantics and required checks. A project SHALL require only the adopted adapter runtimes and their declared dependencies. Both jobs SHALL bind their results to the same approved inputs and candidate before join.

#### Scenario: An existing Node project runs without Python

- **WHEN** an independent checkout reconstructs the accepted 0.4.2 kit and checks the same unchanged project with the new compatible checker
- **THEN** no Python installation or project rewrite is required and the positive example, foreign write, unresolved owner, contract and transaction controls retain their expected coverage and verdicts.

#### Scenario: Mandatory coverage cannot be selected away

- **WHEN** a Python adapter is missing, a required scope is skipped by task selection, or the two CI results name different revisions or policy inputs
- **THEN** the affected result cannot qualify and the report names the missing capability, scope or conflicting binding
- **AND** uncertain application selection falls back to the full required application suite without narrowing architecture verification.
