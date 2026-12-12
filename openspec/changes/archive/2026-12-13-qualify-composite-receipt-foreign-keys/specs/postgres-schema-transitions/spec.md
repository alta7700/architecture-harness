## ADDED Requirements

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
