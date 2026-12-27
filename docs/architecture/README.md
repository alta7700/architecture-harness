# Harness architecture

A maintainer approves the owner, operation and public guarantees for a feature. A reviewer needs to trace that decision to specific code and evidence. The architecture connects the two through Git revisions, a deterministic check report and a separate human conformance verdict. The [Constitution](../constitution/README.md) defines the rules and who can change them.

## Who calls whom

| Component | Owns | Dependency boundary |
| --- | --- | --- |
| CLI driver | Resolve Git objects, verify pins, stage read-only inputs, invoke adapters and emit the JSON report. | Calls core and profile adapters. Supplies Git, filesystem and process access. |
| Core | Resolve approved rule bindings, inventory expected checks independently of adapter output, compare evidence and decide a check or gate. | Consumes versioned values. Its interfaces have no knowledge of a particular analyzer, OpenSpec directory, coding agent or CI provider. |
| TypeScript reference profile | Recognize workspace evidence, map TS modules and public entries, enumerate write-capable paths, derive contracts and invoke pinned tools. | Implements the core's input/result contracts. Project-specific owners and allowed operations come from reviewed project bindings. |
| Python lending profile | Link Python source, registered and exercised endpoints, contract variants, PostgreSQL effects and command outcomes. | Installed separately. The Node driver evaluates required coverage against externally approved inputs. |
| OpenSpec integration | Map one functional change, its design, decisions and architecture delta to a change ID and transition request. | Calls the same driver and core. Native OpenSpec owns artifact preparation, spec sync and archival. |
| Project and reviewers | Own domain bindings, policy amendments, approval, warning dispositions and conformance. | Supply Git records. The implementing agent may propose or run a check. Only the maintainer adopts policy or accepts a feature. |

The accepted greenfield profile (`greenfield-typescript@0.1.0`) ships as two npm archives from Harness producer `7cf05a2`. The driver supplies the CLI, core and graph/budget analysis. The separate toolchain supplies PostgreSQL ownership and transaction probes and HTTP contract checks. A project pins both archives and their inputs because the candidate under review can edit its own package and scripts. [Phase 5 acceptance](../adr/0005-greenfield-profile-acceptance.md) · [Library distribution pins](../../examples/library/.architecture/runner.json)

During onboarding the driver identifies the backend and frontend workspaces at a committed revision. The project records its module boundaries, data owners, public operations, transactional commands and migration tools. Each PostgreSQL or SQLite store has a versioned migration binding. Independent review and maintainer adoption establish the baseline for feature verification. [Profile guide](../../profiles/greenfield/README.md)

## Python lending service

The [opt-in profile](../../openspec/specs/greenfield-python-profile/spec.md) starts with a reviewed business outcome. The example uses Python 3.14, FastAPI and Pydantic at the boundary. Explicit composition passes narrow ports to application handlers. Lending decides eligibility and availability. One asyncpg unit of work commits a loan, attempt and outbox row together. The active-loans query returns typed projections and uses one snapshot for the reader's count and page. The [second command](../../examples/python-library-history/return-proposal.md) preserves the original issue time and binds retries to the reader, operation and key.

| Stage | Input and evidence | Authority |
| --- | --- | --- |
| Plan | Intended operation, owner, allowed accesses, public outcomes and failure cases | Independent review and explicit approval precede application code. |
| Discover | Source and imports, actual dispatch, OpenAPI and executed requests in each configuration | Discovery proposes bindings and reports missing facts. Discovery alone exits 2. |
| Verify | Protected migration history, possible SQL effects including dormant alternatives, observed sessions, server records, blocking order and fresh reads | Compare with the selected external decision. A proved violation exits 1 with full coverage. Missing evidence exits 2 and retains known violations. |
| Join | Separate architecture and application reports with the same project revisions, policy and installed pin | Verify coverage and original report identities before accepting the pair. A successful Git push supplies no job verdict. |

The [local Git CI rehearsal](../../profiles/python/integrated/README.md) runs receive before local in separate checkouts on one macOS arm64 host. The [qualification decision](../adr/0007-python-lending-qualification.md) defines the single-host clock assumption, the exact grant and the limits of the [Node compatibility comparison](../../profiles/python/node-qualification/README.md). The accepted project archive has its own integrity check.

## Routed React admin

Harness 0.4.0 can qualify a separately mounted React admin in a standalone workspace or alongside an Astro storefront. The driver resolves the application's HTML entry, React root and mounted router against the accepted inventory. The application worker builds the admin and observes its served bytes, deep links, session, navigation history and failure responses in Chromium. A separate verifier ties the observations to the Git event, project settings and transferred build. Each project chooses its route inventory and adopts the rule through its protected settings. [Project adoption guide](../../profiles/greenfield/navigation/README.md) · [Canonical requirement](../../openspec/specs/greenfield-typescript-profile/spec.md#requirement-verify-an-adopted-react-admin-route-inventory)

Harness 0.4.1 follows a reachable sign-in guard, fragment elements and presentational lists to the mounted routes. Ambiguous inventories yield incomplete coverage. A project can bind its unknown page as a plain-text 404 or declare an HTML document and its visible heading. The browser independently verifies the selected representation and sign-in flow against the transferred build. [Qualification](../../openspec/changes/archive/2026-12-14-qualify-guarded-react-navigation/implementation-review.md)

## Public Astro storefront

A project can adopt `greenfield-astro@0.1.0` for a prerendered public site with a Hono/OpenAPI backend and PostgreSQL. The storefront can be the sole frontend or share the backend with a separately built React application. In the reference, Catalog owns product data. At build time the site reads one public catalog edition through its generated SDK. A browser filter requests the edition embedded in the page, so an open tab retains its view when a new edition is published. Catalog and product pages serve indexable HTML before JavaScript runs. [Canonical storefront requirements](../../openspec/specs/astro-storefront/spec.md) · [Adoption guide](../../profiles/greenfield/astro/README.md)

The project adopts the driver and analyzer archives at version 0.2.0 from producer `102092d`. The installed checker derives OpenAPI from the mounted routes, regenerates the entire Hey API Fetch SDK, verifies its committed bytes and traces real storefront callers to the generated operations. Each bound frontend compiles against its fresh output. The same check retains database ownership and Unit of Work coverage. A separate application job exercises the served site. CI verifies the downloaded site digest and joins the two reports on the Git revisions and adopted policy. [Release pins](../../profiles/greenfield/astro/release.json) · [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/4dc8c2942db3686234246985af0890a8032898a0/openspec/changes/add-astro-storefront/acceptance.md)

## PostgreSQL schema transitions

Harness 0.3.0 lets a TypeScript or Astro project add owned tables and public operations in a single PostgreSQL database. The accepted project revision supplies the checker, existing bindings and an approved transition for one feature. Both CI entry points compare the Git migration inventory with those inputs before running candidate SQL or tasks. Each job observes the catalog and ordered migration journal on its own database. A clean install and a populated upgrade must reach the approved schema and preserve the expected data. [Canonical requirements](../../openspec/specs/postgres-schema-transitions/spec.md) · [Adoption guide and release pins](../../profiles/greenfield/transitions/README.md)

UOW-01 keeps a command's transaction local to its owner by default. When an approved command needs several owners to commit together in one database, it calls each participant through its public operation in the same transaction. Each writer owns the tables it changes. The checker verifies the effects visible to an independent reader after commit and rollback, the protection of mutable preconditions, expiry of the scoped operations and recovery by attempt ID after a lost commit reply. [Constitution](../../openspec/specs/project-constitution/spec.md#requirement-application-commands-own-a-local-unit-of-work) · [Interaction guide](module-interactions.md)

Harness 0.3.2 lets a separate owner participate through a read-only public port. In the order example, Catalog locks price and stop rows on the command's PostgreSQL session. The checker observes the public call, the row locks in both update orders, and two readers holding compatible locks. A command can also bind a single-row `INSERT … ON CONFLICT DO NOTHING` followed by a separate `SELECT FOR UPDATE` on the same unique attempt key. The checker verifies the live schema, the zero-row claim on retry, the locked row's terminal state and the public replay result. A lost success reply recovers the original receipt. A stale price closes the attempt, and a retry returns `ATTEMPT_CLOSED` while the order table stays empty. [Accepted UOW-01 bindings](../../profiles/greenfield/transitions/postgres-schema.md#scoped-readers-and-attempt-recovery) · [Verification scenarios](../../openspec/specs/postgres-schema-transitions/spec.md#requirement-prove-each-participant-and-mutable-precondition)

Harness 0.3.3 adds an optional binding for database-generated order receipts. A number or creation time from a solo run can differ when another order commits. The checker follows each invocation's attempt key through its saved order reference on an independent read-only connection. It compares the public number and time with that order, verifies how PostgreSQL generated them, and checks the stored status and amount against the approved business expectations. Both allocation orders must pass. Retrying either key must return its original receipt and preserve all orders and related rows. The CI join reconstructs these checks from the Git-bound plan and recorded observations. Projects with literal expectations keep their existing comparison. [Canonical UOW-01 scenarios](../../openspec/specs/postgres-schema-transitions/spec.md#requirement-bind-a-generated-receipt-to-its-persisted-attempt) · [Receipt binding and distribution](../../profiles/greenfield/transitions/postgres-schema.md#database-assigned-order-numbers-and-times)

In Harness 0.3.4 the attempt can identify the order through a composite PostgreSQL foreign key. The attempt reference must map to the independently unique order number at the same position in one active constraint. For MATCH SIMPLE, the other referencing columns must be required. MATCH FULL enforces all-or-none nullness for the completed attempt. The live checker and replay use the same schema evidence. [Qualification and installation](../../profiles/greenfield/transitions/postgres-schema.md#composite-order-references-in-034)

Harness 0.3.5 verifies each persisted receipt against its own attempt, saved order and Git revision before comparing separate runs at readiness, archive and target adoption. This permits database-generated values to vary across executions. Stable SQL, unchanged business facts and unrelated observations still have to match. The independent verdict continues to bind the full committed report. [Verification and installation](../../profiles/greenfield/transitions/postgres-schema.md#review-readiness-in-035)

Harness 0.4.2 can justify a probe's single-column PostgreSQL UPDATE privilege when a version 2 command locks an immutable parent. Each command proves the grant is necessary, observes a real wait in both arrival orders and verifies the parent through an independent read-only session. The lifecycle gates replay literal shared proofs on their respective Git revisions and compare the attributed statements, participants, results and state. A missing side produces incomplete verification while an independently established violation remains visible. [Project bindings and checks](../../profiles/greenfield/transitions/shared-review.md) · [Qualified distribution](https://github.com/alta7700/architecture-harness/blob/9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4/profiles/greenfield/transitions/shared-review-release.json)

For a schema transition the application job runs the entire adopted Nx inventory without cache. A separate job joins the application and architecture reports against the exact Git revisions and approved transition. After feature acceptance and archive, the checker pinned at the prior base verifies the target-side adoption decision before updating the project baseline. Each consumer adopts the release and its bindings separately. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/37c4b0e6805055861755773d8cbbab34da11c59c/openspec/changes/verify-postgres-schema-transitions/acceptance.md)

## Remote TypeScript baseline

Harness 0.4.3 runs the TypeScript profile on a Docker daemon reached over SSH. The driver starts each check with private state. Contract and transaction workers can share one verified dependency image or one sanitized preparation failure for identical manifests, lockfile, recipe, base image and daemon. Each worker produces its own observations. The npm install has a separate deadline inside the build budget.

Doctor transfers a sample and verifies the bytes as the worker user. Each worker stages the committed snapshot and trusted modules separately in disposable volumes and validates their contents before execution. The worker runs without network access, with read-only inputs and bounded scratch space. Only transaction workers see the isolated database socket. A changed daemon, missing evidence or unconfirmed cleanup yields exit 2. Run labels identify resources that require operator attention.

The TypeScript adapter distinguishes a proven HTTP filter or imported request schema from a possible database capability. It checks siblings and original values through aliases. Unresolved transfers remain incomplete. The route inventory recognizes supported Hono middleware, including conditional CORS, and checks mounted operations against the generated document. The contract check compares array bounds recursively. A proven change blocks with exit 1. An independent evidence gap retains the finding and makes the overall exit 2.

After project adoption, the operator reconstructs both packages from the reviewed producer and checks the same revision in separate application and architecture jobs. Inspect the planned operations, callers, task set and transaction outcomes as well as the joined receipts. [Installation and replay](../../profiles/greenfield/transitions/remote-baseline.md) · [Decision and limits](../adr/0008-remote-typescript-baseline.md)

## One check on a laptop and in CI

CI takes the base from the accepted target branch and the head from the submitted revision. Local reproduction uses the same full Git IDs. For the library, the change ID identifies the reviewed shelf transfer.

```sh
architecture-harness onboard --revision "$project_sha" --format json
architecture-harness gate apply --base "$accepted_sha" --head "$checkpoint_sha" --change move-copy-between-shelves --format json
architecture-harness check --base "$accepted_sha" --head "$implementation_sha" --change move-copy-between-shelves --format json
architecture-harness gate accept-readiness --base "$accepted_sha" --head "$review_sha" --change move-copy-between-shelves --format json
architecture-harness gate archive --base "$accepted_sha" --head "$archive_sha" --change move-copy-between-shelves --format json
```

1. On either machine, the driver reads the approved policy at the base and compares it with the candidate inputs at the head. It verifies the tool and profile pins against the approved lock, then sends approved policy deltas and the candidate's source inventory to the core. Local uncommitted edits are outside those two commits.
2. The core asks for all applicable capabilities. Each adapter receives its required scope and returns coverage, findings and raw tool evidence. The core matches reports to the inventory. For instance, a forbidden dependency in a JSON report still blocks when its tool exits zero.
3. The driver writes a single versioned report to stdout, diagnostics to stderr, and exits 0 (complete, no blocking findings), 1 (complete, confirmed violation), or 2 (incomplete). Exit 2 retains any confirmed findings. Ordering by rule, scope and location makes local and CI results comparable. Run again if the accepted base moves.
4. The optional change ID selects scoped decisions and exceptions. An omitted ID grants no change-specific approval. When a required decision cannot be resolved the result is incomplete. A successful mechanical check leaves semantic conformance and warning disposition to the reviewer.

For an adopted greenfield project, `gate apply` checks the approved obligations before implementation. `gate accept-readiness` resolves the implementation, mechanical evidence, independent verdict and warning dispositions. `gate archive` additionally checks the maintainer's acceptance, the linked model commit and its reviewed values. After native OpenSpec archive it compares the relocated obligations with the canonical requirements. Each gate reports the result. The caller performs the transition. [Library replay with exact revisions](../../profiles/greenfield/library-replay.md)

For a feature involving several owners, the designing agent recommends an interaction and local commit boundaries. The brief explains when a response is due, when an intermediate state is tolerable and how the owners recover a partially completed operation. These questions bind the business promise to an observable outcome before implementation. [Accepted interaction guidance](module-interactions.md)

## Worked records

- [Choosing an interaction between modules](module-interactions.md) follows a checkout through reservation, order commit and recovery, and contrasts it with payment delivery and two-phase commit.

- [Policy adoption and upgrade](policy.md) shows who owns each binding and what a version change does to it.
- [Verification](verification.md) derives the build verdicts for graph, write and contract cases.
- [Feature lifecycle](lifecycle.md) follows a decision through an implementation correction, acceptance and model sync. Its disposable Git exercise produces explicit commit IDs for local and CI examples.

Harness uses its own graph and budget binding at `ae3e46f` for repository conformance. The reference library adopts the greenfield bindings for Catalog and Storage. Its runnable baseline is `a617fd9b` and its accepted transfer is `72a246a` in the standalone library history. [Harness adoption](../adr/0003-core-check-adoption.md) · [Library model](../../examples/library/architecture/model.json)

## Starting a separate project

From an empty repository the agent commits a short business brief. A working initial application supplies real workspace, contract, ownership and transaction evidence. The owner accepts the application and separately adopts reviewed project settings. The first feature has its own versioned obligations, independent verdict and model update. The consumer CI verifies the approved base and candidate head and publishes the outcome on that exact head. Ordinary project decisions remain under Manual Approval.

The workshop demonstrated a change to an existing operation in the TypeScript/Hono, React and PostgreSQL profile. A separate festival scaffold demonstrated workspace discovery with one domain owner. The scoped readiness exercise was accepted at `f21d506` because those outcomes and their failure cases could be reproduced from independent Git history. [Start a project](../../profiles/greenfield/start/README.md) · [Replay the workshop and its controls](../../examples/workshop-history/README.md) · [Acceptance decision](https://github.com/alta7700/architecture-harness/blob/75f22d3a1545fae6c92db1f4959672b8e13ad4d6/openspec/changes/prepare-greenfield-first-run/acceptance.md)

## Application CI and release authorization

A consumer adopts its task inventory, verifier pins and delivery mode through protected settings. Nx selects application checks for the exact revision pair. A change to a public operation also checks the generated contract and its callers. The installed architecture checker determines data ownership, transaction and policy conformance independently. Both verdicts must pass. [Greenfield profile](../../openspec/specs/greenfield-typescript-profile/spec.md)

In simple mode the owner promotes a healthy dev artifact with its entire feature set. In release mode shared dev can hold unfinished work while a release branch assembled from healthy prod proves the selected features on test. The composition verifier checks each original approval and the combined source tree because individually accepted features can conflict. The production grant binds the complete selection to a healthy build and its baseline. The controller records the served digest and verifies recovery after an unknown outcome. [Delivery specification](../../openspec/specs/project-delivery/spec.md) · [Project setup and release guide](../../profiles/greenfield/delivery/README.md)
