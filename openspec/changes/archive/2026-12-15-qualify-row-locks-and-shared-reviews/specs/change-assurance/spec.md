## ADDED Requirements

### Requirement: Compare independently attributed literal shared transaction runs

For a protected shared command whose execution emits version 2 identities, the lifecycle verifier SHALL replay each capture against its own approved inputs, Git commit and tree, verify the expected execution and nested identities, and compare the resulting facts while preserving literal business values and original evidence digests.

#### Scenario: An independent verdict follows a successful run with a read-only participant

- **WHEN** two complete runs use distinct Git revisions and establish the same literal results, states, SQL operations, participants, execution order and outcomes
- **THEN** readiness and archive accept the pair when their other obligations hold. A baseline replay under target adoption uses the same proof with its own stricter full-baseline comparison.

#### Scenario: A comparable execution fact changes

- **WHEN** an independently attributable statement, participating operation, literal public result or resulting state differs from its reviewed obligation, or complete observations are reordered
- **THEN** the difference blocks admission even if the remaining report and both reported success statuses match.

#### Scenario: Evidence loses its provenance or coverage

- **WHEN** a required run, SQL event or paired side is missing, duplicated or attributed to a different revision or execution
- **THEN** comparison reports incomplete verification, retains independent proved violations, and cannot admit the change. Unrelated commands and evidence sections continue to participate in comparison.

#### Scenario: The project has multiple proof formats

- **WHEN** the same project runs a legacy command without execution identities, a version 2 shared command and a generated-receipt command
- **THEN** each uses its applicable comparison. Literal SQL, result and state values stay exact for version 2, generated fields retain their persisted-row proofs for version 3, and legacy evidence retains its existing strict comparison.

## MODIFIED Requirements

### Requirement: Compare independently verified persisted-receipt runs

The lifecycle verifier SHALL independently validate both version 3 PostgreSQL receipt proofs against the protected plan, catalog and exact Git revision for each execution before comparing their proved obligations. It SHALL retain the full original evidence and its review digest, compare stable execution facts and preserve the existing comparison of other checks.

#### Scenario: An independent verdict follows a successful implementation

- **WHEN** the recorded implementation and the submitted decision revision each prove the same approved receipt obligations with their own generated values and revision-bound snapshots
- **THEN** readiness and archive accept the evidence with the existing ancestry, review, protected-input and warning rules satisfied.

#### Scenario: A persisted receipt or its attribution is wrong

- **WHEN** either report assigns a receipt to another attempt, presents a wrong time, or cannot establish ownership of a snapshot or event
- **THEN** a proved contradiction blocks admission and an incomplete proof reports a gap, retaining both kinds of evidence if both occur.

#### Scenario: Stable observations or scope differ

- **WHEN** executions differ in approved inputs, ordered obligations, stable SQL evidence, literal business observations or fields outside an independently verified version 2 or version 3 execution proof
- **THEN** the verifier refuses admission even when both reports claim a passing exit.

#### Scenario: Target adoption compares separate baseline captures

- **WHEN** independent passing runs for the same proposed baseline each prove their persisted receipts
- **THEN** the target compares those proofs under the same rule and compares the remaining full baseline reports with their existing strict identity.
