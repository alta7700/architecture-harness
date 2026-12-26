# Design

## Context

[Proposal](proposal.md) · [Python profile](specs/greenfield-python-profile/spec.md) · [Verification](specs/architecture-verification/spec.md) · [PostgreSQL](specs/postgres-schema-transitions/spec.md) · [Milestones](tasks.md)

**Proposed for review.** At the stated Git base the installed 0.4.2 checker uses TypeScript project discovery, Hono contract export, JavaScript call sites and `pg` transaction observations. In `profiles/greenfield/toolchain/`, `write-sites.mjs`, `shared-transaction-worker.mjs` and `postgres-migrations.mjs` embody different assumptions about the application language, driver and migrator. Pointing these workers at Python would leave mandatory paths unobserved.

## Goals / Non-Goals

Qualify one Python server from an empty repository. Make a lending decision testable with plain objects, then prove it survives a real database race and a lost reply. Derive verifiable facts once and let a maintainer review a small decision with links to evidence.

Keep the CLI on Node and the first Python release on one PostgreSQL database with owner-local commands. No ORM, mixed-backend requirement, new delivery system, general two-version comparator, production identity service, message relay or migration of an existing product. Go and Rust can later supply their own extractors and runtime witnesses. Neither is certified by this change.

## Decisions

### 1. Begin with a service that can lend a book

From an empty Git repository, start on `dev` with `prod` as release reference under the existing simple mode. Gather the brief, alternatives, failure promises and versioned obligations. Independently review and seek the owner's decision before writing the reference application. An empty tree has no database or operation inventory. Do not invent bindings to make it pass.

Build the following HTTP path, its isolated tests and its real database tests first. Run it before generalizing the checker. Commit that runnable baseline separately from adoption. A successful application test still leaves Harness readiness incomplete until the installed profile can inspect it and its settings are independently reviewed and adopted.

| Operation | Proposed observable promise |
| --- | --- |
| `POST /loans` with copy ID and idempotency key | The authenticated eligible reader borrows an available copy. Return 201 with the durable receipt after commit. Missing identity yields 401, ineligibility 403, missing copy 404 and unavailable copy 409. Refusals leave no changes. |
| Same authenticated reader, operation and key | Identical input recovers the original success even after a restart or loss of borrowing eligibility. Changed input after success yields 409 without a receipt. A refusal or confirmed rollback leaves the key reusable. |
| Uncertain outcome | While HTTP remains available, an unresolved database commit yields 503 with `unconfirmed`. If the HTTP reply itself is lost after confirmed commit, the client receives no status. Retry with the same key in either case. |
| `GET /loans` | Return 200 with only the authenticated reader's active loans and their total from one snapshot. Display available titles. Missing authentication yields 401 without rows or a total. |
| Later `POST /loans/{loanId}/return` | The borrower receives 200 and the durable return receipt after commit. Missing authentication yields 401. With an unused key, a foreign or missing loan yields the same 404. A different key for one's closed loan yields 409. Failures expose no receipt. |

Use synthetic identities verified at the boundary. A caller-supplied reader field cannot select the actor. Store the immutable issuance receipt separately from mutable loan status. Pre-provision a nullable return time, operation-scoped attempts and a generic outbox in the initial schema so return measures the cost of a new command under existing ownership and UoW decisions.

### 2. Keep the decision visible

Use Python 3.14 with `src/` layout, uv and `uv.lock`, FastAPI with Pydantic at the boundary, dataclasses and value objects inside, narrow `Protocol` ports, explicit factories, asyncpg and parameterized SQL. One driver limits the call paths that need proof. An ORM would add implicit writes and separate flush semantics. Pin the Python patch, dependencies, checker workers, database image and external binaries with their origins and hashes. Use strict mypy on source and tests, Ruff lint and format, and pytest with pytest-asyncio against disposable PostgreSQL 18.

- `src/library/modules/lending/domain/` decides eligibility and availability from domain values. Pure tests exercise the production decision without HTTP, database or checker imports. Application handlers coordinate ports, time and outcomes. Test them with fakes and a real domain decision.
- Each module owns its `application/` ports, `infrastructure/` mappings and SQL, `presentation/` routes and error translations where needed, and a public entry. Only shared infrastructure creates the pool and implements the callback UoW. The application supplies the completion policy. Presentation receives a callable, with no container, session or transaction methods.
- `app/bootstrap/` composes each consumer from public entries. No business module imports bootstrap or another owner's runtime implementation. Allow only approved public type dependencies under verified type-only guards. Include them in cycle detection. Keep composition files independent.
- Lending owns permissions to borrow, copies, loans, attempts and events. Catalog owns descriptions. Following `docs/architecture/module-interactions.md`, inject Catalog's public batch query for display after the Lending snapshot closes. A stale title or unavailable label is tolerable. Retry the read on refresh. Neither side writes, so compensation is unnecessary. A common transaction would hold resources for a cosmetic guarantee. Never rely on this query to authorize a loan.

An independent reviewer traces a changed eligibility rule from a pure test to the actual handler. A repository that makes the entire decision behind a passing HTTP test fails conformance. Static import checks alone cannot settle this question.

### 3. Prove a single outcome

For each command use one READ COMMITTED transaction. Authenticate first. Claim the key scoped by reader and operation with a unique insert using `ON CONFLICT DO NOTHING` targeted at that key. On a confirmed zero-row conflict, read the matching record with a separate locking statement. Verify the reader, operation and request fingerprint, including the copy or loan ID, before returning any receipt. A mismatch yields 409 without looking up the new target. Replay the original success before rechecking mutable conditions.

For a new claim, lock the permission row for share, then the copy for update. Read the active loan in a subsequent statement after obtaining the copy lock. Evaluate the domain decision on the protected facts. Serialize every active-loan change on that copy and enforce at most one active loan with a partial unique index. Persist the loan, completed attempt and one keyed outbox event together. A refusal rolls back the claim. A return locks the same copy, rechecks borrower and active loan, and uses the same completion protocol.

For return, scope the loan lookup to the borrower. A different reader using the borrower's key has a separate attempt scope. Two concurrent identical returns with the same key yield 200 twice with the same receipt. Different keys on that loan yield one 200 and one 409 after the lock holder commits. In either order assert one closure, one successful return attempt and one return event. Keep the issuance receipt intact. Refusals discard the losing claim.

Revoke all scoped operations at callback settlement before evaluating completion. Infrastructure owns commit, rollback and connection release on success, refusal, exception or cancellation. Discard unusable connections. Inject failures after each staged effect and before completion. Observe durable rows independently. A recorded event promises persistence only.

#### Recovery trials

An empty read on a fresh connection while the first transaction can still commit proves no final outcome. Serialize every retry on the same [unique key](https://www.postgresql.org/docs/18/index-unique-checks.html). While contended, wait or return an unconfirmed 503 on a bounded wait with HTTP available. A missing row after a reported conflict is also unresolved. Never infer rollback from absence or start another business effect while the outcome is unknown.

Use a test-only barrier between the driver and PostgreSQL. Hold the original COMMIT request after the attempt and effects have been staged. Simulate loss of the driver's confirmation while retaining the upstream transaction. Observe the initial 503, an empty independent read and a same-key retry blocked by the original session. Then resolve that session in two independent trials.

1. Forward the delayed commit. Verify the retry returns 201 and the original issuance receipt. No second loan, claim or event commits.
2. End the session with a confirmed rollback. Verify that the retry can acquire the key and reevaluates current rights and availability. With the original conditions intact it returns 201 and commits the sole loan, successful attempt and issuance event. No staged effect of the aborted transaction survives.

Also drop only the database acknowledgement after a successful commit with HTTP still open. Verify 503, restart and recover the original receipt even if borrowing rights have changed. Separately drop the HTTP response before any response bytes reach the client after the service confirms commit. Observe transport loss and recover the same receipt on retry. Keep these faults local to the reference tests.

Use external barriers and PostgreSQL [blocking relationships](https://www.postgresql.org/docs/18/functions-info.html) to prove actual overlap for both acquisition orders. Correlate distinct sessions, transaction identities, exact statement, parameters, intended row and blocker. Exercise two readers, duplicate keys and permission revocation against issuance. Check the winner, loser, untouched rows and one event. Concurrent scheduling or a wait on an unrelated row proves nothing.

### 4. Extract facts and prove coverage

Extend the existing profile selector, policy resolution, driver and installed workers. A locked Python worker emits a versioned evidence payload inside the existing v1 report. The trusted runner supplies base and head commit/tree, change, accepted policy, scopes, tool digests and execution identity. Preserve signed-off inputs separately from candidate observations. Reject unknown versions and incomplete inventories.

The common payload links a required obligation to zero or more source witnesses, registrations, executions and independently verified outcomes. Each link carries its origin and a stable operation identity. Execution-local IDs stay scoped to a run. Compare the protected obligation set to those links before reducing verdicts. Exit 0 requires complete coverage without blocking findings. Exit 1 indicates a proved violation with complete coverage. Exit 2 names missing evidence and retains any violation. Keep Python AST nodes and driver details in adapter evidence so future adapters can reuse the same verdict fixtures.

| Question | Derive with provenance | Maintainer decision |
| --- | --- | --- |
| What can run? | Packages, roots, imports, bootstrap registrations, route variants, executed calls, source spans and tool versions | Intended contexts, public entry points, enabled configurations and supported consumer promises |
| Who can change a fact? | SQL forms, reached objects, observed owner path, schema, locks, transaction participation and proposed mapping | Authoritative ownership, permitted directions, atomic outcome, mutable prerequisites and recovery |
| What counts as success? | Per-attempt HTTP, rows, outbox, diagnostics and differences from the accepted base | Business examples, refusal semantics, validity of changes, exceptions and hard limits |

Generate a proposed diff with sources and unresolved items. A human need not copy SQL, paths, observed IDs, repository methods or route lists into another inventory. Retain generated protected bindings as reviewed inputs. Never infer authorization or expected business outcomes from passing candidate behavior.

Use Grimp plus Python AST resolution for imports, re-exports, aliases, literal registrations and infrastructure access. Compare registered handlers to actual execution. Count distinct target contexts independently of Ruff C901 per function. Ordinary budget warnings require reasoned independent disposition. Only approved hard limits block. Unknown mandatory edges, runtime dispatch or unsupported transactions leave coverage incomplete.

For each approved settings variant capture three inventories independently. Inspect registered FastAPI routes after composition, regenerate the published OpenAPI schema and drive actual HTTP requests. Classify intentionally hidden and configuration-only operations explicitly. [Schema exclusion](https://fastapi.tiangolo.com/advanced/path-operation-advanced-configuration/) never removes an executable write from coverage. Compare supported contract shapes to the baseline, regenerate a small pinned Hey API TypeScript consumer in isolation and typecheck real calls. Block unsupported contract shapes as incomplete.

### 5. Separate PostgreSQL proof from Python discovery

The adapter resolves operation → owner repository → source span → possible statements. Support parameterized inline literals and pinned module-owned `.sql` files. Prefer files for long queries. Permit finite choices among complete templates or closed literal fragments with bound values. Enumerate every combination including unexecuted branches. Reject interpolated external values. Unknown identifiers, dynamic loaders or unbounded dispatch are incomplete.

The common verifier resolves each parsed statement on the actual migrated catalog under the bound role and search path. Include reads, locking, write CTEs and both upsert paths. Traverse reachable write effects of triggers, functions and cascades or report an unresolved edge. First release positively qualifies direct DML, finite alternatives, a writing CTE and upserts. Opaque procedural effects may fail closed. Every known foreign effect remains a finding.

Run the worker with disposable credentials and isolated network access. Correlate instrumented asyncpg dispatches with independent PostgreSQL session and statement records, including aborted work. Observe final state separately through an independent read-only snapshot of all scoped tables, keys and relationships. Require a unique mapping to the source site, operation, scoped task, attempt when applicable, session and transaction. A second connection or unaccounted SQL cannot disappear behind a clean final snapshot. Qualify this correlation early with a bypass control. If attribution fails, stop qualification with exit 2.

For the first trial let the runner own an isolated database instance and collect server statement logs outside the application account. Match observed backend session lifetimes, ordered statement executions, bound fixture values and transaction boundaries against driver dispatches. Test two indistinguishable SQL texts issued from different sites on a reused pool connection. Reject ambiguous matches, dropped events and unexpected sessions. Limit captures to synthetic data. Exclude setup, migration and observer traffic by independently known sessions.

For query ports return typed DTOs directly. A single read needs no write UoW. Run page and count on one REPEATABLE READ READ ONLY snapshot. Scope both to the authenticated reader before pagination. Seed two readers with distinct active loans and unequal totals, interleave their rows and check all pages for each reader. Remove the reader filter from only the page and then only the count in independent controls. Each must fail. Assert that all reads, including unauthenticated attempts, preserve loans, attempts and outbox rows.

Check prepared [parameter and result metadata](https://magicstack.github.io/asyncpg/current/api/index.html) plus executed mappings for nulls, field identity, distinct same-type values, cardinality and timestamp boundaries. Compare the active-loan SQL projection with the domain predicate on the same fixtures, including immediately before and after return.

### 6. Qualify migrations, runs and adoption

Use [Dbmate](https://github.com/amacneil/dbmate) transactional up migrations. Run `dbmate migrate --strict` before first start and before starting updated code on a provisioned database. Verify the complete ordered version, path and byte digest manifest against the accepted base and authorized additions before either CI job executes candidate work. Capture actual migration order and results with the trusted runner. A journal of versions cannot establish original bytes or execution order. Compare clean install, populated upgrade, repeat and a failed pending migration on separate disposable databases. Preserve seeds and prior history on failure.

Keep raw evidence and hashes per tree and execution. Validate each run against the protected plan before comparing facts. Repeat identical seeded scenarios twice before testing a changed implementation. Bind generated values to their creation and later uses per actor and attempt. Compare business clocks literally and validate database-generated times against each run's own rows. Restrict comparisons to lending, refusal, conflict, recovery and return. Record statement and transaction counts for 1 and 20 loans, observed lock waits and external calls inside transactions. Deny real external traffic and use controlled responders. Flag growth for review without inventing timing thresholds.

Adopt the baseline through independent review and an explicit project decision. For return, APR-01 requires independent review and maintainer approval before Apply of the versioned operation, owner, permitted data access, public outcomes and verification obligations derived from intent. Include any required change to protected probe permissions. The checkpoint contains no return implementation and requires no future source paths, SQL sites or executions.

After Apply, extract the actual route, source paths, SQL, participants and execution evidence. Check them against the approved obligations. Candidate facts cannot expand permissions or redefine expected results. Hold material changes or uncertain equivalence for independent review and renewed maintainer approval before further implementation or acceptance.

Count one duplicate per distinct fact the author must copy from a reliable source into a second hand-maintained location. For example, copying a handler's SQL path into project policy counts. Defining a new refusal guarantee once, supplying example inputs and reviewing a generated diff do not. Report each category with its source and destination, including any unresolved fact. Require zero mandatory re-entry of derivable facts. Preserve separate implementation, evidence and verdict commits, acceptance, model sync and archive.

## Risks / Trade-offs

- Python permits open-ended execution → publish a supported subset and name the first unresolved edge. Preserve proved violations even with incomplete evidence.
- Runtime traces can miss a branch or lose attribution → reconcile static possibilities, controlled runs and database records. Keep secrets and personal data out of fixtures and reports.
- A new adapter can change old verdicts → replay pinned Node examples, ownership controls, transaction and receipt proofs, contract checks and join without Python installed. Preserve 0.4.2 pins and report semantics.
- A changed checker can mask a regression → verify the installed kit on a clean independent checkout locally and in CI. Affected task selection never narrows mandatory architecture checks. Use full application checks when selection is uncertain.

## Migration Plan

Ship a separately pinned opt-in profile only after independent qualification. Keep accepted Node settings and historical producer reconstruction intact. No automatic profile switch. A failed candidate leaves the accepted kit and project policy in force. Revert an unadopted trial by discarding its disposable database and checkout. A project with committed data needs its own reviewed recovery or forward migration. A checker rollback never authorizes a data rollback.
