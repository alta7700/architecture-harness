# Architecture verification delta

## ADDED Requirements

### Requirement: Derive reviewable backend evidence without transferring authority

The installed checker SHALL present reproducible backend facts with their source, scope and confidence in resolution. It SHALL distinguish inferred settings, approved intent and actual behavior. A candidate SHALL NOT authorize its own policy or supply the sole evidence of its conformance.

#### Scenario: A new operation is proposed under a known owner

- **WHEN** a project prepares the pre-Apply decision for a command under existing owner and transaction bindings
- **THEN** the plan identifies the intended operation, owner, required access, public guarantees and verification obligations for independent review and maintainer approval
- **AND** the checkpoint requires no implementation paths, SQL sites or observations from the future command.

#### Scenario: The implemented operation is checked against the decision

- **WHEN** the authorized command has been implemented
- **THEN** discovery derives actual entries, source paths, SQL sites, reached objects and observed participants with origins and a diff against the accepted base
- **AND** verification compares those facts to the approved obligations without manual re-entry. A newly observed access or outcome cannot authorize itself.

#### Scenario: Source, registration and execution disagree

- **WHEN** an approved handler remains present but composition selects a different handler and tests still invoke only the original one
- **THEN** the report distinguishes the source declaration, active registration and observed invocation with separate witnesses
- **AND** the verified mismatch remains visible alongside the gap for the unexercised active handler.

### Requirement: Preserve attribution across backend verification runs

For profiles emitting the common evidence contract, each required observation SHALL be attributable to its protected plan, tools, revision and execution. The checker SHALL validate each run independently before comparing stable facts and SHALL retain original evidence and its digests.

#### Scenario: A reviewer validates a different commit

- **WHEN** a reviewed implementation and the subsequent verdict tree produce equivalent verified outcomes with fresh execution identities and database-generated values
- **THEN** the comparison accepts equivalent facts only after validating each tree's scopes, observations and value origins
- **AND** the result retains both original identities and digests for independent inspection.

#### Scenario: A single observation is altered or absent

- **WHEN** separate controls substitute the operation, actor, SQL, transaction participant, generated timestamp or snapshot from another attempt
- **THEN** each established mismatch blocks even if the remaining stable facts and global totals agree
- **AND** a missing required observation, unsupported payload version or ambiguous attribution exits 2 with the affected scope and preserves any proved violation.

### Requirement: Isolate profile selection and preserve installed verification

Introducing another backend adapter SHALL preserve existing TypeScript project settings, historical pins, verdict semantics and required checks. A project SHALL require only the adopted adapter runtimes and their declared dependencies. Both jobs SHALL bind their results to the same approved inputs and candidate before join.

#### Scenario: An existing Node project runs without Python

- **WHEN** an independent checkout reconstructs the accepted 0.4.2 kit and checks the same unchanged project with the new compatible checker
- **THEN** no Python installation or project rewrite is required and the positive example, foreign write, unresolved owner, contract and transaction controls retain their expected coverage and verdicts.

#### Scenario: Mandatory coverage cannot be selected away

- **WHEN** a Python adapter is missing, a required scope is skipped by task selection, or the two CI results name different revisions or policy inputs
- **THEN** the affected result cannot qualify and the report names the missing capability, scope or conflicting binding
- **AND** uncertain application selection falls back to the full required application suite without narrowing architecture verification.
