## ADDED Requirements

### Requirement: Compare independently verified persisted-receipt runs

The lifecycle verifier SHALL independently validate both version 3 PostgreSQL receipt proofs against the protected plan, catalog and exact Git revision for each execution before comparing their proved obligations. It SHALL retain the full original evidence and its review digest, compare stable execution facts and preserve the existing comparison of other checks.

#### Scenario: An independent verdict follows a successful implementation

- **WHEN** the recorded implementation and the submitted decision revision each prove the same approved receipt obligations with their own generated values and revision-bound snapshots
- **THEN** readiness and archive accept the evidence with the existing ancestry, review, protected-input and warning rules satisfied.

#### Scenario: A persisted receipt or its attribution is wrong

- **WHEN** either report assigns a receipt to another attempt, presents a wrong time, or cannot establish ownership of a snapshot or event
- **THEN** a proved contradiction blocks admission and an incomplete proof reports a gap, retaining both kinds of evidence if both occur.

#### Scenario: Stable observations or scope differ

- **WHEN** executions differ in approved inputs, ordered obligations, stable SQL evidence or literal observations outside the version 3 proof
- **THEN** the verifier refuses admission even when both reports claim a passing exit.

#### Scenario: Target adoption compares separate baseline captures

- **WHEN** independent passing runs for the same proposed baseline each prove their persisted receipts
- **THEN** the target compares those proofs under the same rule and compares the remaining full baseline reports with their existing strict identity.
