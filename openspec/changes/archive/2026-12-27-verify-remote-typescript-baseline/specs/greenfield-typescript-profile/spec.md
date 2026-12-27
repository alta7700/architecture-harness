# Spec Delta

## ADDED Requirements

### Requirement: Bound and attribute dependency preparation

Within one installed check the profile SHALL prepare dependencies once for each exact combination of approved manifest paths and bytes, lockfile, build recipe, base image and engine. It SHALL preserve lock verification, disable application lifecycle scripts, bound network concurrency and retries and end dependency installation before its outer execution deadline.

#### Scenario: Two independent checks need identical dependencies

- **WHEN** contract and transaction verification run in separate processes against identical inputs in one invocation
- **THEN** they use the same verified immutable dependency image after a single build and independently produce their own evidence. Changed inputs or a new invocation cannot inherit that decision.

#### Scenario: The registry stalls or reports a failure

- **WHEN** npm returns a network error or exceeds its total budget before completing installation
- **THEN** each dependent check reports incomplete evidence with exit 2, the failed stage and available safe cause or deadline. The second process does not repeat the failed build. No credentials or raw registry configuration appear in the report.

#### Scenario: The dependency identity cannot be proved

- **WHEN** a required lock is missing or inconsistent, a shared result is invalid or its claimed image cannot be verified on the selected daemon
- **THEN** the affected checks yield exit 2 and no candidate executes from unverified dependencies.

### Requirement: Execute against exact inputs on the selected Docker engine

Doctor and installed workers SHALL honor the explicit Docker context before a host override, support an SSH daemon without shared client paths and reject unavailable or changed daemon identity. They SHALL verify the complete input set as readable by the worker, separate trusted files from the candidate and preserve execution isolation and cleanup.

#### Scenario: A remote engine has no checkout

- **WHEN** an explicit SSH context selects a daemon with no client paths and a different host override is present
- **THEN** doctor proves actual byte readability, and contract, single-owner and shared workers each read their verified inputs on the selected engine. Input mounts and root remain read-only, writes use bounded scratch space, project processes run unprivileged without network or host controls and only transaction workers receive the isolated database socket.

#### Scenario: A staged input differs or the selected engine is unavailable

- **WHEN** the context cannot be resolved, the daemon changes, input decoding loses bytes, or a staged snapshot or trusted module has a missing, extra, malformed, linked, unreadable or altered entry
- **THEN** the affected operation reports the failed stage and exits 2 before executing candidate code. It cannot switch engines, substitute a host bind or disable isolation. Doctor fails when its read witness is incomplete.

#### Scenario: Staging or a worker terminates early

- **WHEN** a run succeeds, fails midway, times out or loses a worker process
- **THEN** cleanup removes only that run's temporary containers and volumes. Unconfirmed cleanup yields exit 2 with enough information to identify the remaining resources and preserves previous findings.

### Requirement: Distinguish HTTP query data from database capabilities

The profile SHALL accept a demonstrably non-callable HTTP query payload or a statically established request schema while still inspecting nested values, direct SQL calls, aliases and transfers to unresolved implementations.

#### Scenario: The same field describes a request and its schema

- **WHEN** a typed client sends nested optional date and numeric filters under `params.query` from literals or identifiable URL search parameters and the server defines the corresponding scalar query object through the supported imported schema builder
- **THEN** neither site produces a database handle gap and real SQL sites in the same scope retain their ownership evidence.

#### Scenario: Data contains a possible database capability

- **WHEN** an unresolved callee receives a callable or ambiguous query property, a callable hidden by a narrower alias, a nested client including one in an array, a union containing a client or a schema lookalike with unresolved provenance
- **THEN** the checker reports incomplete coverage with the site and exit 2. A separately proven foreign write remains visible and fails with exit 1 when evidence is otherwise complete.

### Requirement: Preserve route coverage through supported Hono middleware

The profile SHALL account for statically scoped body limits, optional CORS, cache headers and authorization guards without counting them as business operations. It SHALL require a complete mounted route inventory and agreement with the generated document.

#### Scenario: Conditional CORS leaves the same endpoints

- **WHEN** a router mounts a child with literal paths, an origin setting enables or disables supported CORS and the other supported middleware run on their declared paths
- **THEN** both configurations establish the same operation inventory, generated contract and compiled callers. Separate application checks demonstrate authorized success and the guarded refusal.

#### Scenario: An apparent middleware can change route coverage

- **WHEN** a conditional registers an endpoint, a callback or option mutates or leaks the router, a scope or callback is unresolved, an unconditional terminal handler shadows routes or a registered operation is absent from the document
- **THEN** verification reports the unresolved or mismatched site with exit 2 even if the remaining operations compile.

### Requirement: Enforce OpenAPI array cardinality in accepted guarantees

The profile SHALL compare explicit `minItems` and `maxItems` recursively in supported array schemas against the accepted baseline and applicable approved obligations. It SHALL preserve the existing exact comparison of guaranteed fields.

#### Scenario: Equal bounded schemas remain comparable

- **WHEN** accepted and rendered arrays have identical supported minimum or maximum limits, including explicit zero, nested arrays and local references
- **THEN** the comparison succeeds for those fields while freshness, registration and caller checks still run.

#### Scenario: An accepted bound changes

- **WHEN** a complete candidate adds, removes or changes a bound on an accepted request or response, including raising a response maximum from 8 to 9 or lowering its minimum
- **THEN** the broken guarantee blocks with exit 1 and identifies the operation and affected request or response.

#### Scenario: Cardinality cannot be checked

- **WHEN** a bound occurs on a non-array, is negative, fractional or unsafe, the minimum exceeds the maximum, the item schema is unsupported or a reference is unresolved
- **THEN** the report identifies the evidence gap and exits 2 even on self-comparison.

#### Scenario: Another operation is incomplete

- **WHEN** a response maximum increases from 8 to 9 on one identified operation and a different operation contains an invalid minimum
- **THEN** the report preserves the proven change and the separate coverage gap with overall exit 2. A parse failure alone cannot prove removal.

### Requirement: Reconstruct an adopted remote baseline independently

The kit SHALL support independent installation of its paired driver and tools from pinned Git inputs, preserve earlier installations and require normal project adoption and matching application and architecture evidence.

#### Scenario: A clean operator repeats an unchanged baseline

- **WHEN** an independent operator reconstructs both matching archives from the selected producer and installs the approved pair for an unchanged synthetic consumer on the selected SSH engine
- **THEN** both archive hashes and installed fingerprints match, doctor and the installed baseline exit 0, the contract and caller are fresh, all required transaction outcomes are observed and join exits 0 for the exact application and architecture revision.

#### Scenario: The evidence or pin is mismatched

- **WHEN** a producer or archive hash is substituted, the worker fails to produce a required observation, a required application or schema receipt is missing at join or the joined reports refer to different revisions
- **THEN** the installer rejects the substituted pair, the originating check blocks incomplete worker evidence and join blocks missing receipts or mismatched revisions, respectively. A baseline cannot authorize delivery or overwrite an earlier adopted installation.
