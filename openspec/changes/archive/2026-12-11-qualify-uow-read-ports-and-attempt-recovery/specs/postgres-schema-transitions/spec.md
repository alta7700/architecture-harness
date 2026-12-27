## MODIFIED Requirements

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
