# PostgreSQL schema transitions delta

## ADDED Requirements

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
