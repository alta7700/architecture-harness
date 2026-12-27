# greenfield-typescript-profile Specification

## Purpose

Give a maintainer a reusable way to adopt a TypeScript backend and React profile, approve one feature and verify its architecture against the running application.

## Requirements

### Requirement: Adopt a project from workspace evidence

The profile SHALL discover candidate workspaces, present evidence for their roles and record the selected roots, boundaries, write owners, operations, capabilities and tool pins in Git. Its first feature check SHALL require an independently reviewed project revision and an explicit maintainer adoption.

#### Scenario: An uncertain React workspace

- **WHEN** a repository contains two TypeScript workspaces and the detected evidence cannot establish which is the React client
- **THEN** onboarding presents the evidence and asks the maintainer to resolve the client binding. The feature check remains incomplete until all required bindings, pins and adoption are present.

#### Scenario: Onboard the baseline and reuse the profile

- **WHEN** the maintainer adopts the reviewed library baseline, or later approves a change limited to one binding
- **THEN** the report identifies the accepted inputs and applies the selected scope. Unrelated bindings retain their values. A control that renames the library paths and dataset identifiers through reviewed bindings exercises the same adapters.

### Requirement: Run a useful library before introducing transfer

The reference library SHALL distinguish a book description from each physical copy. Its baseline SHALL accept a copy of a known title onto a shelf with room and display persisted shelf contents in a React screen backed by the public API. The baseline SHALL precede the transfer design checkpoint.

#### Scenario: Two copies of one title

- **WHEN** two physical copies of one title are accepted and the user reloads the shelf screen
- **THEN** the API and React screen show the two distinct copy identifiers on their assigned shelves. The baseline exposes intake and shelf viewing. Transfer becomes available only in the subsequent feature revision.

### Requirement: Verify the owner-scoped Unit of Work in the reference profile

The profile SHALL bind UOW-01 to the inventory of applicable production commands, scoped repositories and transaction adapters. The library SHALL exercise the Storage domain decision, application port and real PostgreSQL adapter through intake. Its design and review evidence SHALL trace the actual production path and dependency direction.

#### Scenario: Domain and use case respect inward dependencies

- **WHEN** the production shelf rule is exercised at the last free slot and at full capacity without an HTTP server or database
- **THEN** it accepts the first and refuses the second. The intake use case calls that rule through its production path. A control importing a persistence adapter from the domain fails the boundary check.

#### Scenario: An intake commits or rolls back on the same connection

- **WHEN** an intake succeeds or a fault is injected after the repository inserts the copy and before commit
- **THEN** a fresh connection sees the committed copy on success and the original contents on failure. A control that inserts on a separate autocommit connection fails the rollback test. The unchanged HTTP and browser cases still pass on the conforming implementation.

#### Scenario: Two intakes compete for the last place

- **WHEN** an independent PostgreSQL session is observed waiting on the first intake's lock on the last available shelf place and the first intake commits
- **THEN** the first intake succeeds, the second is refused, and a fresh shelf read contains exactly one additional copy.

#### Scenario: A repository escapes the transaction or its participation is unknown

- **WHEN** a scoped production repository uses an independently acquired connection, or a separately tested unresolved helper obscures its transaction identity
- **THEN** the installed checker reports the command and write site, returning 1 for the proven escape with complete coverage and 2 for the unresolved case. The bound same-transaction implementation passes. The report retains any independently established violation when evidence is also incomplete.

#### Scenario: The connection outlives the transaction

- **WHEN** a faulty adapter commits an insert early and continues on the same connection, or a retained repository writes after its Unit of Work finishes
- **THEN** the trusted check identifies the command and write outside its active transaction (exit 1 for a proven bypass). In the early-commit control a fresh read detects the leaked insert after a later injected failure. In the retained-repository control the conforming adapter prevents the late write and a fresh read confirms the original state.

#### Scenario: Commit outcome reaches the HTTP caller

- **WHEN** an adapter test holds commit acknowledgement pending after the real use case has requested commit
- **THEN** the HTTP request cannot complete successfully while acknowledgement is pending. Releasing a successful acknowledgement permits success. If acknowledgement is lost, the caller receives a technical failure that promises neither success nor rollback, and the adapter discards the connection of uncertain state. A business refusal promising unchanged state rolls back any staged write before returning.

### Requirement: Compose owners over shared infrastructure and serve authoritative directories

The reference SHALL compose each owner once, inject cross-context operations through public factories and share a domain-independent local transaction runner across owner adapters. Its React client SHALL use generated contracts for Catalog and Storage directories and shelf contents. Runtime HTTP and contract generation SHALL use one route registry. The reference SHALL identify data owners and physical dependencies independently of its import graph.

#### Scenario: Another owner uses the transaction runner

- **WHEN** a disposable Catalog command performs a write using its own transaction-bound repository
- **THEN** commit and rollback succeed using the same runner with Storage sources unchanged. The callback has no Storage write capability. An owner import from the shared runner or a driver type in the domain or application fails the dependency control. The common root constructs one instance per module and injects its operations into the consumer.

#### Scenario: Bootstrap serves authoritative book and shelf directories

- **WHEN** the database contains changed book and shelf descriptions and the user reopens the existing client build
- **THEN** the generated client reads `GET /v1/books` and `GET /v1/shelves`, both returning 200 with owner-provided records sorted by ID. The intake options, card, menu and shelf heading reflect the stored data. Empty directories have an empty state and failed queries can be retried without posting intake.

#### Scenario: The destination read after uncertain intake is delayed

- **WHEN** intake returns an unconfirmed outcome and the follow-up shelf read is pending or fails
- **THEN** trying to submit again to that destination sends no second POST until a fresh read succeeds, including after switching shelves. Retrying the read recovers the screen and an intentional new intake can proceed.

#### Scenario: Each read failure matches the published contract

- **WHEN** the registered book list, shelf list or shelf contents query fails
- **THEN** each operation returns its documented 500 with `SERVICE_UNAVAILABLE`. Generate the same four baseline method/path entries without creating database infrastructure. Removing a served route or its failure guarantee fails the corresponding inventory or contract control.

### Requirement: Locate owner behavior, presentation and shared persistence in the reference

The reference server SHALL organize business modules under `src/modules/<owner>/`, placing domain rules, application scenarios and their ports, owner-specific persistence, and existing external adapters in their respective layers. The common `src/app/` SHALL compose resources and register modules through public entries. The reference SHALL provide one reusable server-local `createUnitOfWork` to bind a transaction runner, an owner repository factory and an owner completion rule.

#### Scenario: Find and exercise the shelf rule and its external contract

- **WHEN** a developer follows the library tree and its guide to change a shelf rule or its HTTP representation
- **THEN** the guide resolves to the production Storage domain rule, application use case, owner HTTP presentation and matching tests. Catalog owns its book route and schemas. Storage owns its three routes, schemas and HTTP result mappings. Each module implements the layers and external entries its behavior needs.

#### Scenario: Register the same owner routes online and offline

- **WHEN** the server registers real owner operations and the contract generator repeats registration with inert operations and the PostgreSQL driver blocked
- **THEN** both use the same public registrations, the served method/path inventory and OpenAPI agree on the four operations, and the published statuses, schemas and generated client remain compatible with the comparison revision. A direct app import of a private route and a domain import of presentation each fail the import control.

#### Scenario: Connect an additional repository without another Unit of Work implementation

- **WHEN** Storage and a disposable Catalog writer bind their respective repository factories and completion rules through the production shared factory and one runner
- **THEN** both obtain a typed callback-scoped Unit of Work without implementing their own `run`. A Catalog insert commits on acceptance and rolls back on staged refusal, observed from a fresh connection. Typechecking rejects Storage writer access from that callback. A completion-rule exception after a staged insert rolls it back and a subsequent transaction succeeds.

#### Scenario: Repository access ends before the owner chooses completion

- **WHEN** a callback stages a write, retains its scoped repository and returns, and the owner completion rule attempts a second insert through that repository before commit
- **THEN** the second call is rejected before SQL dispatch. An independent reader sees only the intended committed row, and a subsequent Unit of Work succeeds. A callback failure also revokes the capability before rollback.

### Requirement: Organize and reproduce the reference tests by layer

The reference SHALL retain the existing 23-test comparison run's scenarios and guarantees, provide focused domain, application, PostgreSQL, HTTP contract, React end-to-end and dependency checks, and document their setup and use in CI. Shared test support SHALL isolate test data and resource lifecycle while leaving scenario assertions visible.

#### Scenario: Exercise intake without external services

- **WHEN** a developer runs the domain and application suites with the database and browser unavailable
- **THEN** the real shelf rule and intake command execute with explicit test ports. An unknown title returns before entering the Unit of Work. An unknown or full shelf makes zero insert calls. An accepted intake uses the scoped repository and returns its new copy identifier.

#### Scenario: Locate regressions and repeat a full CI run

- **WHEN** a developer follows the library instructions from a clean checkout and a disposable database
- **THEN** each documented suite can run independently with its listed prerequisites, and the full local and hosted commands include every suite. The evidence maps the prior 23 reported cases to their new tests, including adverse import and transaction controls, FK rejection, route contract drift, uncertain intake across reload and failed reconciliation. Teardown releases resources and isolated fixture data so another invocation can pass.

### Requirement: Migrate each PostgreSQL or SQLite store using versioned changes

A project adopting the profile SHALL bind every PostgreSQL or SQLite store it uses to a versioned migration tool suitable for that engine. Deployment instructions SHALL identify the target and the command to run both before first startup and before starting an updated release against existing data. The reference library SHALL demonstrate the requirement on PostgreSQL.

#### Scenario: Bind tooling to the database selected by the project

- **WHEN** onboarding evaluates a PostgreSQL project, a SQLite project, or a project using both
- **THEN** each applicable store has its own verified engine-compatible binding, migration source, history and reproducible command. The SQLite fixture reopens the target file after the bound command and observes the expected schema change and applied version. A missing tool, an incompatible tool or a command with no observed effect leaves migration verification incomplete.

#### Scenario: Apply a new file to a populated version 1 database

- **WHEN** the comparison library has accepted a physical copy, the fixture has edited its book title and shelf name, and a disposable copy of the new release gains a version 002 migration file and runs the documented production command on that database
- **THEN** the tool recognizes the verified legacy baseline and applies 002 without a dispatch-code edit. The schema effect and a single 002 history entry are observable. Public reads return the edited title and shelf name and the same copy ID and book ID exactly once on the same shelf. These observations hold after a repeat run.

#### Scenario: Bootstrap, reject invalid history and recover from a failed step

- **WHEN** the operator migrates a fresh database and repeats the command
- **THEN** the schema and initial collection are established once. Separate legacy fixtures with an incorrect digest or a missing copy-to-book foreign key and correct digest fail before registering 001 or applying 002. A deliberately failing transactional 002 leaves no partial effect or applied entry and can be retried after correction.

#### Scenario: Check historical integrity before a pending migration after adoption

- **WHEN** the tool has already registered 001 and a pending 002 is present, and separate fixtures alter either the stored legacy digest or the packaged 001 SQL
- **THEN** each migration command fails with the mismatch diagnostic before the 002 effect or its history entry exists.

### Requirement: Check reference source with a configured linter and formatter

The reference library SHALL ship pinned lint and format tooling, project configuration and documented scripts. The library README SHALL tell developers how to check code, check formatting, and explicitly apply formatting from the library directory. Local and hosted verification SHALL check authored backend, frontend, administrative and test code without rewriting it.

#### Scenario: Lint and formatting detect independent defects

- **WHEN** a clean checkout passes both commands and two disposable variants introduce a formatted lint error or a lint-clean formatting defect
- **THEN** each variant fails the relevant check with a nonzero exit and passes the other. The check commands leave source bytes intact. The documented format command repairs the formatting-only variant. CI runs the same two checks and propagates failure.

### Requirement: Preserve placement when moving a copy

The feature SHALL let a user transfer an existing copy to a different shelf with room. It SHALL preserve a unique placement for each copy and enforce the target's capacity. On a full destination the public operation SHALL refuse the transfer and the UI SHALL show the reason.

#### Scenario: A successful move is visible from both shelves

- **WHEN** a user moves one of two copies of the same book to a shelf with room
- **THEN** a fresh read of both shelves shows exactly that copy at the destination, absent from the source. Its sibling and all other placements retain their previous locations.

#### Scenario: A full shelf refuses without losing the copy

- **WHEN** the user attempts the move to a full destination
- **THEN** the UI identifies the capacity refusal, the API reports the agreed refusal outcome, and fresh reads after the request show both shelves in their original state.

#### Scenario: Two moves compete for the last space

- **WHEN** two different source copies concurrently request the destination's final space
- **THEN** one succeeds and one receives the capacity refusal. Fresh reads show one placement per copy, the refused copy on its source shelf and occupancy within capacity.

#### Scenario: Intake and transfer contend for one space

- **WHEN** a move holds the destination's last space in an open transaction and an intake reaches the same destination through an independent database session
- **THEN** the test observes actual contention, releases the first transaction and verifies one success and one capacity refusal. A refused intake creates no copy. Final persisted placements respect capacity. Bypassing the intake serialization fails the control.

### Requirement: Establish the writer and targets independently of imports

The checker SHALL inventory write-capable paths in the adopted scope, resolve the acting context and every possible target against a unique owner, and retain witnesses. A complete check with a foreign write SHALL exit 1. Unknown ownership, unsupported access or incomplete coverage SHALL yield exit 2 and preserve independently confirmed violations.

#### Scenario: A permitted source graph contains a forbidden write

- **WHEN** Storage updates placement through its public operation, or an isolated Catalog implementation directly updates the same dataset through its own handle with a clean import graph
- **THEN** the owner write passes and the foreign write fails with actor, target, owner and source location. The CI job propagates each actual checker exit.

#### Scenario: The target or acting context is uncertain

- **WHEN** an in-scope writer uses an unclassified persistence path, an unbounded target or a target with ambiguous ownership
- **THEN** the report names the missing evidence and exits 2. A separate known foreign write in the same revision remains visible.

#### Scenario: A database-side effect crosses ownership

- **WHEN** an otherwise permitted Storage write fires an unclassified database trigger that modifies Catalog
- **THEN** the checker identifies the affected write site and trigger, reports incomplete OWN-01 evidence and exits 2. The direct Storage table alone cannot establish complete coverage.

### Requirement: Verify public contracts and actual consumers

The profile SHALL derive versioned OpenAPI and each adopted frontend’s client artifacts from backend operation definitions. It SHALL verify registered-operation coverage, artifact freshness, compatibility with accepted guarantees and the real callers of each adopted frontend compiled against fresh output. Public behavior tests SHALL exercise success and refusal against the running application.

#### Scenario: Generated files hide a renamed field

- **WHEN** a candidate renames a guaranteed shelf response field used by the React screen and retains the old schema and types
- **THEN** regeneration exposes stale outputs, compatibility reports the affected operation and the unchanged caller fails against the fresh types. A break in an unused guaranteed field still fails compatibility.

#### Scenario: Missing coverage and a graph-clean behavior defect

- **WHEN** a registered route is missing from contract evidence, or a separately tested mutation removes the copy from its original shelf before returning a refusal
- **THEN** missing route evidence yields exit 2. The mutation can pass static architecture and contract checks, but the public refusal test observes the wrong state and holds conformance.

#### Scenario: A mounted route escapes contract generation

- **WHEN** a route under a known mounted prefix is omitted from the generated inventory, or the mount path cannot be statically determined
- **THEN** the checker identifies the affected route or unresolved registration site and exits 2 even when the remaining routes generate and the React caller compiles.

#### Scenario: The move route loses its refusal contract

- **WHEN** the implemented transfer route keeps its success response but drops the agreed 409 response or widens its guaranteed refusal code
- **THEN** complete evidence of the broken obligation yields exit 1. An unresolved schema reference or missing required comparison yields exit 2 and identifies the unmet evidence.

#### Scenario: An adopted storefront shares a backend contract

- **WHEN** a project binds an Astro storefront, with or without a separate React frontend
- **THEN** the installed checker verifies the full storefront SDK and actual page and browser callers. In a mixed project it also verifies the real React caller against its fresh output. Failure or incomplete coverage in either frontend blocks the combined verdict.

### Requirement: Complete one traceable feature cycle

The library SHALL carry transfer through one OpenSpec change from a reviewed brief and pre-Apply decision to executable evidence, independent conformance review, explicit maintainer acceptance, synchronized model and native archive. The same deterministic checks and revision identities SHALL be usable locally and in CI.

#### Scenario: A stale or late decision holds Apply

- **WHEN** artifacts are ready but a reviewed transfer obligation lacks a timely approval, its capacity or response guarantee changes, or equivalence remains uncertain
- **THEN** the workflow holds Apply or further implementation and identifies the affected obligation. An independently justified editorial correction may retain approval of the same meaning.

#### Scenario: Acceptance and closure can be reconstructed

- **WHEN** the reviewed implementation and evidence match the approved obligations, the maintainer accepts the feature, and the model records the accepted change
- **THEN** the archive identifies the exact reviewed design, approval checkpoint, implementation, checks, conformance, acceptance and model revision. A stale model holds Archive. A native archive that skips the Harness checks cannot obtain a passing workflow verdict.

#### Scenario: The approved toolchain governs local and hosted evidence

- **WHEN** a candidate changes its own scripts, pins or required scope without an approved decision
- **THEN** the local and hosted checks use the accepted runner, detect the policy amendment and compare the same Git inputs. A missing required adapter or unverified tool identity makes the result incomplete.

### Requirement: Start a project from a business brief

The agent SHALL take one user outcome through a reviewed brief, a working initial application, reviewed project bindings, and a separately admitted first feature. It SHALL identify the prerequisites for each check and record each decision against its own project revision.

#### Scenario: An empty repository has no usable project baseline

- **WHEN** a team starts from an idea and an unborn Git branch
- **THEN** the guide supports a pre-code decision on owners, outcomes, risks and obligations; until working evidence and an adoption exist the feature cannot receive a passing project check.

#### Scenario: Present the owner's decision

- **WHEN** the design is ready for approval
- **THEN** one short brief names the change for the user, the decision and data owners, success, refusal, uncertain outcomes, and the versions and revision being approved. A material question is discussed in the brief, a semantic change returns to the owner, and an independent reviewer may dispose of an editorial edit or ordinary warning with reasons.

### Requirement: Verify an adopted consumer independently of the library example

For the supported stack a consumer SHALL install the independently pinned driver and tools, run checks against its own base, head, change and disposable database, retain the raw report and propagate the check status in CI.

#### Scenario: Compare a valid operation with two adverse changes

- **WHEN** a clean clone and CI check the same independently created project revisions
- **THEN** its owner-local write passes with exit 0, a known direct foreign write blocks with exit 1 and an unresolved ownership witness blocks with exit 2. Evidence names the actual operation or write site. Missing setup or receipts cannot produce a clean result.

#### Scenario: Repeat the first feature cycle

- **WHEN** another agent follows only repository instructions
- **THEN** it can reconstruct the initial application, adoption, pre-Apply decision, user-visible success and refusal, independent verdict, acceptance, synchronized model and native archive from retrievable evidence.

### Requirement: Find applicable project tools and rules at startup

The startup instructions SHALL identify the tool choices for the supported stack, the approved dependencies between choices and their verification. They SHALL point to the accepted module-interaction guidance.

#### Scenario: Select a transactional database

- **WHEN** a project selects PostgreSQL or SQLite
- **THEN** each selected store has a versioned migration tool and a verifiable deploy command; the reference tools are identified as examples and further mandatory policy requires a maintainer decision.

### Requirement: Select affected application checks while preserving architectural coverage

For an opted-in project, local and hosted CI SHALL select application tasks from the changed files, the task inputs and their dependencies between explicit Git revisions. The PR SHALL show the revisions, selected tasks, reasons, execution or cache results, and the independent mandatory architecture verdict. A green revision requires both complete application verification and complete architectural coverage.

#### Scenario: An isolated screen edit

- **WHEN** only the shelf button label changes
- **THEN** the client checks and corresponding UI test run or reuse valid deterministic results, the unrelated application PostgreSQL suite is absent from the plan, and the mandatory Harness checks still run with their adopted scope.

#### Scenario: A server contract changes

- **WHEN** the server changes the response of Storage.moveCopy
- **THEN** the plan selects the server contract check, fresh OpenAPI and client type comparison, React type-check and affected caller tests. A stale generated file blocks CI. With fresh files, a caller using the old field also blocks CI.

#### Scenario: Scope cannot be proven

- **WHEN** a shared configuration change has unbounded impact, a changed path is unclassified, or the affected planner cannot determine the comparison range
- **THEN** the summary explains why CI selected the full application suite. If the suite or the independent architecture check cannot be verified on the required revisions, the combined result blocks. An empty plan requires a positive explanation of why the changed files affect no application task.

#### Scenario: A candidate tries to narrow coverage

- **WHEN** a PR changes task inputs, scripts or delivery settings so that a required check would disappear
- **THEN** the accepted policy still governs the current PR, the change to the protected inputs is reported, and a passing Nx result cannot override an architecture exit of 1 or 2.

### Requirement: Verify an adopted React admin route inventory

For a project that adopts React admin routing, the verifier SHALL resolve the approved workspace dependency and mounted router, match the approved page inventory, and require revision-bound browser observations from the served application.

#### Scenario: An operator follows two staff pages

- **WHEN** a mounted router and served application match the accepted prefix, index, pages and links
- **THEN** direct entry, reload, authenticated navigation, active links, Back and Forward pass on the approved routes.

#### Scenario: The declared and observed routes disagree

- **WHEN** the verified implementation serves the wrong page, declares duplicate routes, loses reload, misroutes history, or returns shell HTML for a missing asset contrary to the approved behavior
- **THEN** a complete observation of the contradiction blocks verification.

#### Scenario: Evidence is missing or belongs to another event

- **WHEN** a page lacks a verifiable mounted declaration or its browser evidence is absent or bound to another revision or build
- **THEN** verification reports incomplete coverage and retains any independently established violation.

#### Scenario: An existing workspace has no routing contract

- **WHEN** the accepted policy does not select this routing capability
- **THEN** its existing verification requirements continue to apply.

#### Scenario: An admin artifact is missing or stale in a mixed project

- **WHEN** the public site is verified but the selected admin target, its transferred React artifact or its matching navigation receipt is missing or stale
- **THEN** the join reports incomplete admin verification even if the Astro build passed, and the same admin proof is required for a standalone React project.

#### Scenario: A route fails while another observation is missing

- **WHEN** a complete browser trial proves a contradiction and a separate trial or artifact lacks coverage
- **THEN** the reports preserve both diagnoses, return incomplete status, and expose only bound identifiers and typed reasons in the diagnostics.

#### Scenario: An unknown page returns plain text

- **WHEN** a project declares a plain-text 404 without a heading for its unknown page
- **THEN** the browser SHALL verify the main document at the exact address, the 404 status and the text/plain media type, and expose only a typed observation. Wrong status or media type is a violation, and an unavailable response is incomplete.

#### Scenario: An unknown page returns HTML

- **WHEN** a project declares an HTML unknown page
- **THEN** the existing status, HTML type and unique visible heading SHALL all be checked. Omitting that heading from the HTML contract or specifying a heading on the plain-text contract SHALL invalidate the settings.

#### Scenario: A session guard precedes the finite route tree

- **WHEN** a reachable component returns a presentation-only sign-in screen early and its terminal render contains the one approved finite route inventory, including literal pages with fragment elements, local JSX values and presentational lists
- **THEN** the compiler SHALL verify that inventory through the mounted root, and the browser SHALL verify the sign-in flow, destinations and page identities independently.

#### Scenario: The guarded component supplies the sign-in screen

- **WHEN** the server delivers the built React entry at a cold deep link and the mounted component owns the sign-in screen
- **THEN** the browser SHALL observe the bound heading and form in the early branch and, after sign-in, the terminal page at the original address. Changing only the sign-in heading SHALL fail the signed-out observation. Existing server-rendered sign-in screens remain supported.

#### Scenario: A render branch prevents establishing a single active inventory

- **WHEN** a competing branch, lazy component, unknown renderer or dynamically built route prevents proof of a single reachable inventory
- **THEN** coverage SHALL remain incomplete and retain independently established violations. A complete inventory with an extra or missing literal page SHALL be a violation. An unused router SHALL supply no evidence for the mounted app.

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
