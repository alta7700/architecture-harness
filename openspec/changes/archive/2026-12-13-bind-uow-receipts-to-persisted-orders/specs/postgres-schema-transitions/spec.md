## ADDED Requirements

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
