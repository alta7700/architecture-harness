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
