# postgres-schema-transitions Specification

## Purpose

Let a project introduce owned PostgreSQL tables in a reviewed feature and establish that its code, architecture checks and application CI all used the intended schema.

## Requirements

### Requirement: Verify the migration inputs before execution

The installed profile SHALL verify the complete migration inventory and approved inputs for the submitted Git revisions before any job executes a candidate migration or task.

#### Scenario: The candidate introduces an unlisted migration

- **WHEN** ordinary application code matches the baseline and the candidate adds an auto-discoverable migration creating an unbound table
- **THEN** both entry points block before SQL or application tasks run, name the extra path and leave the sentinel table absent. Checking against the old database cannot produce a complete result.

#### Scenario: The approved transition is altered

- **WHEN** a candidate modifies one approved SQL byte, adds a second unlisted file, reorders versions, replaces a file with a link, changes the selector or supplies its own authority
- **THEN** each independent control blocks before executing the candidate inputs. An untouched, authorized input set starts the requested verification.

### Requirement: Bind a feature to a reviewed prospective schema

The Harness SHALL apply one independently reviewed, maintainer-authorized transition to its selected change and accepted base while preserving verifiability of the original application.

#### Scenario: The old baseline and the new feature coexist

- **WHEN** the trusted base records future bindings for two new modules, public operations and tables and the candidate implements them
- **THEN** baseline and Apply use the live baseline and validate the authorization. Candidate checks require the complete new bindings, sources, owners, participants and probes. A missing root or reuse under another change blocks.

#### Scenario: A previous guarantee changes

- **WHEN** the proposed transition changes an old migration, data owner, budget, checker, lock, existing observer or guaranteed API response, or narrows required tasks
- **THEN** that edit falls outside the additive authorization. An independently useful, already complete module may instead follow ordinary reviewed project adoption.

### Requirement: Establish migration and schema equivalence on real databases

Each applicable verifier SHALL compare its observed schema and migration history against the authorized state and preserve the evidence from clean installation, upgrade and transaction probes.

#### Scenario: Install, upgrade and retry

- **WHEN** the trusted migrator installs the candidate from scratch and upgrades a populated baseline, then repeats both paths
- **THEN** both reach the same approved history and schema, original rows survive, and the repeats preserve data and version counts. A separately failed upgrade preserves the preceding data, catalog and history.

#### Scenario: The live schema is different

- **WHEN** an independent connection observes an unexpected column, constraint, index, policy or missing migration, or a UoW probe uses the old business schema
- **THEN** the report identifies the database path and difference. Unsupported or incomplete observations block with driver exit 2 even when another job reports the expected schema.

#### Scenario: A new foreign key affects an old probe

- **WHEN** the transition introduces an incoming FK to a table used by an existing fixture
- **THEN** a reviewed, explicitly enumerated reset and verified minimum grants permit all prior command observations. An existing grant that gains effective privileges on the new table without approval, a broad grant, a changed observer or a fixture that cannot reproduce the original seed blocks.

### Requirement: Prove each participant and mutable precondition

For a bound local multi-owner command the installed checker SHALL identify each participating public port, its read or write role, and its effects on the shared active transaction. It SHALL prove each mutable precondition and verify recovery of the original committed attempt before any new business effect.

#### Scenario: The caller needs an immediate atomic answer

- **WHEN** Registry calls Access to complete an enrollment on one store
- **THEN** independent reads show the branch-specific effects on all affected tables after success, refusal, faults after each participant and before commit. Retained operations fail before SQL dispatch both inside the completion rule and after transaction end. After a lost commit reply a retry with the same attempt identity recovers the committed result exactly once.

#### Scenario: A write or precondition escapes verification

- **WHEN** separate controls use another connection, commit a participant early, issue a direct foreign write, change the agreed isolation, omit a participant or only declare a lock
- **THEN** complete proof of a violation yields driver exit 1. Missing evidence yields exit 2 and retains any confirmed findings. Two-session observations establish the real precondition in both conflict orders for the passing case.

#### Scenario: Catalog reads through its transaction-scoped public port

- **WHEN** a shared command locks prices and stop flags through Catalog and writes through its bound writers in one READ COMMITTED transaction
- **THEN** the installed checker attributes each required read to Catalog's public operation and repository, observes it on the callback's backend and transaction, verifies both lock orders and their respective business outcomes, and observes compatible concurrent shared readers. The reader needs no write witness. All writer, fault, expiry and ownership checks still apply to their declared roles.

#### Scenario: Evidence for a scoped read is false or incomplete

- **WHEN** a reader writes, reads on a different session, uses a port after expiry, or the test cannot establish which public call locked the required row and blocked the expected contender
- **THEN** an observed contract violation blocks; an unresolved observation leaves verification incomplete. The join checks both orders for every declared precondition, including the returned business result and durable branch state.

#### Scenario: A committed claim is retried after its acknowledgement is lost

- **WHEN** the approved single-row claim conflicts on the same unique attempt key, inserts zero rows and is followed by the separate bound SELECT FOR UPDATE
- **THEN** the checker verifies the exact statement, parameters, catalog, absence of other effects and ordered database observations. The lookup locks and returns one matching row on the same session and transaction. The command returns the bound replay response for that row. A successful order returns its original receipt and the independent post-state shows one application of the original effects. A fresh insertion remains a write. Lookup-first recovery continues to qualify under its original contract.

#### Scenario: An initial refusal and its replay have different public responses

- **WHEN** a stale price yields PRICE_CHANGED and the command commits a closed attempt, then the same caller repeats the attempt
- **THEN** the replay returns ATTEMPT_CLOSED, leaves the identical closed row and creates no order. A replay returning the initial PRICE_CHANGED response fails verification even if persisted state matches. The worker and join check both responses against their separately bound expectations.

#### Scenario: A claim cannot establish the previous outcome

- **WHEN** a retry changes data before lookup, looks up a different identity, or lacks proof of the conflict key, zero row count, side-effect-free execution or transaction identity
- **THEN** confirmed violations block and missing proof is incomplete. An asserted summary alone cannot turn either result into a pass. A confirmed finding survives incomplete evidence elsewhere.

#### Scenario: Concurrent submissions use the same attempt key

- **WHEN** a second claim waits on a still-uncommitted first claim in another transaction
- **THEN** if the first commits, the second observes zero inserted rows and recovers the bound outcome for the saved success or closed refusal, without repeating business effects. If the first rolls back, the second acquires the claim as a fresh insertion. Independent database reads show one durable attempt and the effects of the winning outcome.

### Requirement: Carry the accepted state through both CI jobs and archive

The Harness SHALL bind independent application and architecture evidence to the exact transition and revisions through conformance, acceptance, archive and separate baseline adoption.

#### Scenario: A complete feature is archived and adopted

- **WHEN** the project submits a reviewed transition, runs the full adopted application inventory without cache and completes approval and archive on the same base
- **THEN** the join and independent replay establish the effective inputs, real schema observations, participant coverage and artifact identity. Before promotion the checker pinned at B verifies target-side authorization independently of D and runs the next baseline without a selected change.

#### Scenario: Evidence or authority comes from another revision

- **WHEN** a report belongs to a different head, tree, transition or policy, a task is missing, the target branch moved, or D supplies the only checker or decision willing to approve its own new origin
- **THEN** the join or adoption fails and identifies the mismatched input. A consumed transition cannot be replayed. A mixed finding and missing observation both remain visible.

### Requirement: Bind a generated receipt to its persisted attempt

For an opted-in shared command the installed checker and CI join SHALL verify each receipt and its expected state against independently observed rows identified by that invocation's attempt key. They SHALL preserve exact business expectations, cardinality, committed identity and replay continuity across the required schedules.

#### Scenario: Two compatible readers receive different database-assigned orders

- **WHEN** two distinct attempts hold compatible locks, create orders and obtain database-assigned numbers and times in either allocation order
- **THEN** each receipt matches the number, creation time, status and amount of the order linked to its own attempt. There are exactly two distinct orders and the expected related rows. The order of rows in an observer result does not affect the association.

#### Scenario: Allocation order and row membership need independent evidence

- **WHEN** a trial claims both allocation orders or reports all persisted orders and related rows
- **THEN** the checker requires a distinct cross-client witness of the bound allocation for each order and a complete independently observed table inventory. Two recordings of the same order or only a filtered projection give incomplete evidence. A surplus row visible in the complete inventory is a violation.

#### Scenario: The receipt belongs to a different attempt or contains the wrong value

- **WHEN** a complete trial swaps receipts, alters the public creation time, or changes the persisted and returned amount together away from its approved value
- **THEN** the checker records a violation for the affected expectation even when the row counts and the set of allocated numbers are correct.

#### Scenario: A fixed value replaces a database-generated field

- **WHEN** a column has an approved generator but a confirmed execution supplies a fixed creation time or order number, or replaces the generated value before commit
- **THEN** the checker records a violation even if the public receipt matches the stored row. If it cannot establish which generator or write produced the field, verification is incomplete.

#### Scenario: A retry returns the original order once

- **WHEN** a successful attempt is retried after a lost reply or after a second, different order has also committed
- **THEN** the returned receipt has the original number, time, status and amount for that key. The attempt-to-order association, persisted values at their approved precision, related rows and total order count remain stable. An extra order or a changed stored time fails even when the latest response matches the changed row.

#### Scenario: The first claimant rolls back or commits a refusal

- **WHEN** an earlier claimant rolls back or an attempt commits a closed business refusal
- **THEN** a rolled-back allocation may leave an unused number; only the winner contributes a durable order. The closed attempt creates no order and preserves its separately specified initial and replay results.

#### Scenario: The independent observations cannot establish the expected row

- **WHEN** the installed verifier or CI join lacks a required field, distinct source observation, lossless persisted value, or matching execution and stage identity
- **THEN** it reports incomplete evidence and retains independently established violations. Complete observations proving an absent required order, a broken association or duplicate rows record a violation. A previously passing summary cannot substitute for the underlying facts.

#### Scenario: A project uses literal expectations

- **WHEN** a project uses the existing receipt and state bindings without opting in
- **THEN** the checker retains its exact literal comparisons and the adopted verifier can replay its historical evidence.

### Requirement: Positional foreign-key evidence for a persisted receipt

UOW-01 SHALL qualify a non-null saved attempt reference through a validated, enforced and active PostgreSQL foreign key when that referencing column maps to the globally unique order number at the same ordinal on the bound target relation. The proof SHALL establish that the database checks the reference for a successful attempt, including the null semantics of companion columns. Both live inspection and replay SHALL use this rule.

#### Scenario: An order carries a channel

- **WHEN** a composite foreign key maps the number and a required channel to the bound order and its channel, and the number is individually unique
- **THEN** the checker qualifies the relationship in either declared column order using the existing receipt binding and independently verifies generated fields and retries.

#### Scenario: A companion can suppress the database check

- **WHEN** a MATCH SIMPLE reference contains a companion whose non-nullness lacks validated and enforced evidence
- **THEN** the relationship supplies insufficient evidence even if the current samples happen to join.

#### Scenario: MATCH FULL binds the non-null number

- **WHEN** an active MATCH FULL constraint pairs the saved non-null reference with the unique order number
- **THEN** nullable companion declarations are compatible with qualification because PostgreSQL requires all referencing components to be present in that row.

#### Scenario: A different relationship cannot prove provenance

- **WHEN** the available constraints lack an active matching pair on the bound relations, or only the tuple is unique
- **THEN** the checker reports incomplete evidence and prevents admission.

### Requirement: Qualify a probe grant for an observed parent row lock

For a project binding an eligible version 2 shared command to a single existing parent by its non-null single-column primary key, the installed verifier SHALL support a blocking `SELECT … FOR UPDATE` and qualify the exact column UPDATE privilege for the probe role on that key. The locking read SHALL remain a read in ownership analysis. The grant SHALL require independent evidence of both its necessity and serialization on the bound row.

#### Scenario: Concurrent revision commands serialize on an unchanged parent

- **WHEN** two invocations with distinct request keys address the same parent and each issues the bound lock from its approved repository inside its active transaction
- **THEN** the verifier checks both orders of arrival, the exact holder and waiter at the bound dispatches, release and observed completion, the expected per-invocation results, the appended revision count and the unchanged parent. Both commands prove their own serialization against the same minimum UPDATE grant. Independent full-row observations cover the parent separately from the declared write targets. A changed non-key field or a missing parent violates immutability, while an unavailable observation leaves a gap.

#### Scenario: The probe needs one additional effective privilege

- **WHEN** the disposable probe can read the row, the lock fails with insufficient privilege under the otherwise complete fixture ACL, and restoring exactly the approved key-column UPDATE lets the same locking read acquire the row
- **THEN** the verifier may credit that one grant when the bound contention checks pass. An observed existing business mutation continues to justify its own minimum grants separately.

#### Scenario: A different grant or statement is presented

- **WHEN** a project claims the lock as evidence for another column, a whole-table grant, an observer role, a redundant grant, an ordinary SELECT or a statement with write effects
- **THEN** the claim cannot qualify the added grant. A read cannot satisfy a required business write witness. An actual unauthorized write remains visible to ownership verification.

#### Scenario: The expected lock cannot be established

- **WHEN** a wait is absent or observed only on another row, dispatch, statement, participant, session, transaction, direction or Git revision
- **THEN** the command cannot pass. Missing evidence yields incomplete status, and a separately verified contradiction remains in the report. The independent join verifies the evidence against the approved bindings and event. An unsupported proof version with the lock entry fails validation.

### Requirement: Prove immutable versioned SQL migrations

The versioned SQL migration profile SHALL bind each authorized migration to its version, path, content digest and execution order. It SHALL preserve previously accepted files and prove the observed history and schema independently for both verification jobs.

#### Scenario: An old version keeps its number

- **WHEN** a candidate edits an already applied migration, changes its path, reuses a version or inserts a predecessor
- **THEN** each job rejects the change before any candidate migration or task runs, even if the recorded version set appears correct.

#### Scenario: The same command upgrades a populated database

- **WHEN** an authorized second migration runs on a fresh database and on a first-version database containing a successful loan
- **THEN** both runs establish the intended execution order and same target schema while the upgrade preserves the loan, receipt and event
- **AND** reruns leave data and history unchanged and a separately failing transactional second migration preserves the first version.

#### Scenario: Execution history cannot be proved

- **WHEN** a worker supplies only a sorted version list or the transaction probe used a different schema
- **THEN** verification remains incomplete and identifies the missing execution or database binding.

### Requirement: Cover possible PostgreSQL effects independently of exercised paths

For the common SQL evidence contract the checker SHALL associate each supported statement with its operation and acting owner and resolve all possible write effects on the authorized live schema. External values SHALL be bound as parameters. A proved direct or indirect foreign write SHALL block. An unresolved actor, target, owner or effect SHALL make verification incomplete.

#### Scenario: Only the safe alternative ran

- **WHEN** finite inline or file-based alternatives include a write to another owner's table in an unexecuted branch
- **THEN** the report shows the acting owner, source and offending target and exits 1 with otherwise complete evidence
- **AND** the equivalent finite set containing only authorized effects succeeds.

#### Scenario: A statement has more than one possible effect

- **WHEN** a write occurs inside a data-modifying common table expression or an upsert has distinct insert and update effects
- **THEN** verification accounts for all effects, including an unexecuted conflict path, and flags any unauthorized write.

#### Scenario: The database performs additional work

- **WHEN** a reachable trigger, cascade or function can write another object
- **THEN** verification follows the effective write chain and checks ownership or reports the first unsupported edge and exits 2
- **AND** a clean final snapshot cannot close this gap.

#### Scenario: SQL construction escapes inspection

- **WHEN** one control interpolates an external value and another accepts an unbounded identifier or opaque query source
- **THEN** unsafe interpolation is a violation and unresolved statement coverage is incomplete. Both reasons survive if combined.

### Requirement: Establish transaction participation for the common SQL evidence contract

For each bound command the checker SHALL reconcile attributed statement execution with independent PostgreSQL observations and fresh database state. It SHALL verify transaction scope, isolation, expiry, completion and recovery for every required branch, including rolled-back work.

#### Scenario: A repository escapes the command

- **WHEN** separate controls open a second connection for an effect, commit early, change isolation or dispatch through a retained port after callback settlement
- **THEN** an established violation exits 1 with otherwise complete evidence even if the expected rows eventually appear
- **AND** incomplete session, task or transaction attribution exits 2.

#### Scenario: A fault follows a write that disappears

- **WHEN** an injected failure rolls back a write that reached PostgreSQL
- **THEN** the execution record still attributes it to the correct operation, actor, site and transaction while an independent read confirms no committed effect
- **AND** candidate logs alone cannot establish participation or rollback.

#### Scenario: A database acknowledgement is lost after commit

- **WHEN** the database commits but the command cannot confirm success
- **THEN** an independent retry must resolve the durable attempt before another business effect and verify the receipt against that attempt's own stored values
- **AND** a second effect, an invented rollback or a substituted receipt blocks verification.

#### Scenario: The attempt is invisible while its transaction can still commit

- **WHEN** a reference issuance is unconfirmed, a fresh read sees no attempt and the same-key retry encounters the original transaction
- **THEN** verification requires evidence that the retry is serialized against that exact attempt before any new business effect
- **AND** a late commit leads to recovery of the original result, with a single committed outcome and its associated event. Inferring rollback from the empty read fails verification.

#### Scenario: The pending attempt rolls back

- **WHEN** a reference issuance remains invisible on a fresh read and rolls back while the same-key retry waits
- **THEN** verification proves the original transaction ended without durable effects and the retry can acquire the same key, recheck the prerequisites and commit once when they still hold
- **AND** a stranded key or duplicate effect fails verification. Missing evidence of contention, final outcome or effect attribution exits 2.

#### Scenario: The application confirmed commit before HTTP transport loss

- **WHEN** only the reference HTTP response is dropped after the application received commit confirmation
- **THEN** verification records the confirmed transaction and absent client response separately and checks that replay recovers exactly the persisted result with no duplicate effect.

### Requirement: Establish real contention over each mutable prerequisite

For a command using the common SQL evidence contract the checker SHALL establish contention on each required protected fact in both acquisition orders. Evidence SHALL identify the participating sessions, blocker, operation, affected row and final effects.

#### Scenario: A permission changes during issuance

- **WHEN** revocation owns the relevant row first and commits, then in a separate trial issuance protects the permission first
- **THEN** the first issuance must observe revocation and refuse, while the second trial permits the already protected issuance before revocation
- **AND** both trials prove the corresponding wait and verify durable state.

#### Scenario: The purported race was sequential

- **WHEN** a control schedules two requests without proving overlap, observes an unrelated wait, or omits one acquisition order
- **THEN** verification reports the missing contention evidence and exits 2 even if there is only one winner
- **AND** two confirmed winners for the last copy are a violation.
