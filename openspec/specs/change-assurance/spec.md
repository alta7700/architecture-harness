# change-assurance Specification

## Purpose

Carry an independently reviewed feature decision and its versioned evidence through one OpenSpec change into the accepted project model.

## Requirements

### Requirement: Pre-Apply decision bound to feature obligations
The integration SHALL use one change for the functional spec, architectural delta and tasks. Manual Approval SHALL require independent design review and the maintainer's explicit decision on the affected data ownership, operation boundary and public guarantees across their defining artifacts and referenced definitions. A stakeholder brief SHALL identify alternatives, consequences and known questions.

#### Scenario: An artifact-ready change has no approval
- **WHEN** OpenSpec reports its prerequisites ready and the decision for the reviewed obligations is missing or belongs to a prior revision with a material edit
- **THEN** the Harness workflow holds Apply and reports the missing decision or changed obligation.

#### Scenario: Approval appears after implementation
- **WHEN** the decision was first recorded after the implementation, or the pre-Apply checkpoint already contains feature implementation
- **THEN** the submitted change lacks the required sequence and is held. When retained evidence of ordering cannot be verified after a history rewrite, the result is incomplete.

#### Scenario: The feature gains a new promise
- **WHEN** the functional or implementation delta adds a public guarantee outside all originally approved selectors
- **THEN** the prior decision covers its original scope and the expanded feature is held for independent review and maintainer approval before further implementation or acceptance.

#### Scenario: A second checkpoint follows authorized work
- **WHEN** an independently reviewed extension is approved after implementation of the first obligation has begun
- **THEN** the second checkpoint can retain work covered by the first decision. The reviewer verifies the new obligation was unimplemented through that checkpoint and its implementation descends from it. If the earlier code already implements the extension, the late decision cannot qualify that submission.

#### Scenario: A referenced response definition changes
- **WHEN** an edit to a referenced definition permits a response previously excluded, even though its referring operation is unchanged
- **THEN** the workflow identifies the affected obligation and holds Apply for independent review and renewed maintainer approval. Doubt about equivalent outcomes follows the same path.

#### Scenario: An unrelated or editorial diff
- **WHEN** a separate endpoint changes outside the approved obligations, or the wording inside them changes without altering the permitted outcomes
- **THEN** the unrelated edit preserves approval, while the wording edit needs an independent review of the exact diff and recorded equivalence before that approval can be used.

### Requirement: Conformance, acceptance and model sync
The workflow SHALL bind independent implementation review to the actual code diff, mechanical evidence and approved obligations, record the maintainer's acceptance, and require the affected architecture model and decision history to agree with the accepted delta before Archive. It SHALL preserve a navigable link from the archived change to the resulting model.

#### Scenario: The build passes despite a copied domain rule
- **WHEN** a reviewer locates a duplicate eligibility decision that violates the approved owner boundary
- **THEN** acceptance is held and the review records the obligation, both locations and the required correction or design decision. A corrected implementation receives fresh evidence and a new verdict.

#### Scenario: Archive would preserve a stale model
- **WHEN** the feature is accepted but the model still lists the former owner
- **THEN** the workflow withholds archive until the model records the approved owner and rationale. The completed archive must resolve the model, approval and verdict at their archived locations.

### Requirement: Recommend an interaction across business owners
For a feature crossing business owners, the designing agent SHALL recommend an interaction, identify each transaction owner and explain recovery from partial success using the business requirements.

#### Scenario: An immediate decision is needed
- **WHEN** checkout needs a stock decision before it can create an order and holding stock briefly is acceptable
- **THEN** the brief recommends awaiting the injected Warehouse operation, states when each owner commits, and explains how to release the specific reservation if order creation definitively fails.

#### Scenario: Recovery precedes the first reserve commit
- **WHEN** a checkout restarts, the first reserve request can still arrive, and Warehouse has no recorded outcome for its attempt ID yet
- **THEN** the proposal keeps checkout pending and recovers the stock decision under that same identity. A delayed or repeated request converges on one decision. On completion, an active reservation belongs to its order and a definitively failed checkout holds no stock.

#### Scenario: The caller loses the order commit acknowledgement
- **WHEN** Warehouse confirmed a reservation and the order commit response is lost
- **THEN** the proposed recovery resolves the original attempt at Orders. A committed order keeps its reservation. An unresolved attempt keeps its hold pending resolution. A definitive failure releases only its reservation and retries an interrupted release safely.

#### Scenario: A payment can precede its downstream order update
- **WHEN** Payments can confirm capture while Orders still shows the previous state
- **THEN** the brief explains the tolerated delay, the atomic payment and outbox write, reliable relay, and how Orders processes redelivery without applying the effect twice.

#### Scenario: One final commit decision is indispensable
- **WHEN** independent outcomes would violate a business invariant and compensation is unacceptable
- **THEN** the brief considers two-phase commit only with prepare support from every participant and a recoverable coordinator decision. If those conditions cannot be met, it states the conflict and seeks a change in the boundary or promise.

#### Scenario: Both writes belong to one owner
- **WHEN** Storage moves a copy between two shelves it owns
- **THEN** the existing local Unit of Work suffices. The cross-owner decision prompt does not add a coordination step to that feature.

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
