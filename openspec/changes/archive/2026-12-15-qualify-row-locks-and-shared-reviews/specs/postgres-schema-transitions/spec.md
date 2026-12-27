## ADDED Requirements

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
