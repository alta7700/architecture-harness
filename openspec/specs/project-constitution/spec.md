# project-constitution Specification

## Purpose

Give a maintainer and an independent reviewer a shared, versioned basis for deciding which architecture rules apply and what evidence a feature must provide.

## Requirements

### Requirement: Traceable rules and project bindings
The constitution SHALL give every normative rule a stable unique ID, accountable rule owner, applicability, required evidence and consequence. It SHALL distinguish mandatory principles, configurable budgets and conditional pattern choices. A project SHALL identify its data owners and applicable standards in Git.

#### Scenario: Applying a shared rule in a new project
- **WHEN** a project assigns its price data to Catalog and adopts the shared ownership rule
- **THEN** a reviewer can trace the rule ID and project binding to the permitted writer, affected scope, evidence and expected verdict.

#### Scenario: A project override weakens a mandatory rule
- **WHEN** a contributor proposes a local setting that would silently disable an applicable mandatory rule
- **THEN** the constitution classifies the change as requiring an explicit maintainer decision and preserves the existing rule while that decision is pending.

### Requirement: Greenfield write ownership
The constitution SHALL assign each dataset one owning context and require the first profile's CI to block direct foreign writes and writes with an unresolved owner. It SHALL require a passing owner write and a failing direct-write case. A public request to the owner is a permitted interaction. Build-time enforcement is sufficient for the first profile with a shared database role.

#### Scenario: Ownership moves between contexts
- **WHEN** ownership is assigned to Catalog and the former owner can request a price change through Catalog's public operation
- **THEN** the expected evidence includes a passing Catalog write and a rejected build for a change that writes the price directly from the former owner.

#### Scenario: A shared helper accepts an unconstrained destination
- **WHEN** CI cannot establish that the caller may write every possible destination
- **THEN** the build must fail even if the example at hand uses an allowed table. The case can pass once the permitted target set is verifiable and all target writes are authorized.

### Requirement: Boundaries, budgets and incomplete checks
The constitution SHALL classify forbidden dependency directions, cross-context internal imports and cycles as blocking. Greenfield complexity and coupling budgets SHALL begin as warnings except where the maintainer has already approved a hard limit. Promotion of an existing warning threshold SHALL require both calibration evidence from actual project changes and an explicit maintainer decision. Missing or inconclusive mandatory evidence SHALL block acceptance.

#### Scenario: A module grows within approved boundaries
- **WHEN** all new dependencies are permitted and a warning budget is exceeded
- **THEN** an independent reviewer can close the warning with a recorded explanation. A decision that changes approved obligations returns to the maintainer.

#### Scenario: An initial hard standard applies immediately
- **WHEN** the first feature exceeds a hard limit already approved as a project standard
- **THEN** the approved version and scope identify the breached threshold, and the expected build verdict is failure.

#### Scenario: Promoting a warning to a hard limit
- **WHEN** a contributor proposes promotion of an existing warning threshold
- **THEN** it remains a warning if either project calibration evidence or explicit maintainer approval is absent. Once both are recorded, exceeding the hard limit in its approved scope fails the build.

#### Scenario: A required checker produces no usable result
- **WHEN** a checker is absent or its report cannot establish the required outcome
- **THEN** the verdict is incomplete and acceptance is blocked, even if the wrapper command exited successfully.

### Requirement: Approval of versioned obligations
Under Manual Approval, the constitution SHALL require independent design review and explicit maintainer approval before Apply for each feature. The approval record SHALL state the applicable data owner, operation boundary and public guarantees, and identify the specific parts and versions of design and contract artifacts that define each obligation. An independent reviewer MAY preserve approval for an editorial change by recording the exact diff and why the permitted outcomes remain equivalent.

#### Scenario: A public guarantee changes outside the design file
- **WHEN** an approved response field becomes optional in the contract while the design file stays unchanged
- **THEN** the previously invalid response is identified and the revised obligation returns to the maintainer before Apply can proceed on that revision.

#### Scenario: An edit preserves meaning
- **WHEN** a reviewer independent of the author establishes that a wording correction permits exactly the same outcomes
- **THEN** the original approval remains traceable with the diff and the reviewer's rationale. An unrelated endpoint edit alone does not invalidate approval.

#### Scenario: Equivalence is uncertain
- **WHEN** the reviewer cannot establish that the revised obligations mean the same thing
- **THEN** the maintainer receives the disputed difference for a new decision.

### Requirement: Policy changes and exception authority
The constitution SHALL reserve amendments to policy, required checks and hard limits, and authorization of exceptions, to the maintainer. An exception SHALL identify the rule, reason, scope and maintainer decision and SHALL default to one change. A longer duration requires a separate decision, an accountable owner and a verifiable end condition.

#### Scenario: An exception is present on a later change
- **WHEN** the only approval in Git names a previous change
- **THEN** the later change is evaluated against the current rule. A contributor cannot extend the prior approval by editing the record.

#### Scenario: A greenfield feature contains a direct foreign write
- **WHEN** conformance review finds that another context still writes the owner's data directly
- **THEN** the feature returns for correction before acceptance. The violation cannot be carried forward as approved debt.

### Requirement: Conformance and decision history
The constitution SHALL require independent conformance review against the approved obligations, mechanical evidence where applicable, and synchronization of the affected architecture record before Archive. It SHALL direct the agent to raise known consequential questions in the brief and newly discovered issues when they surface in review.

#### Scenario: A green build masks a duplicated business rule
- **WHEN** the reviewer finds an adapter deciding eligibility by copying a rule owned by another context
- **THEN** the reviewer records both locations and the obligation they violate. Acceptance requires a correction or a materially revised design approved by the maintainer.

#### Scenario: An accepted change alters a public boundary
- **WHEN** checks and conformance review support acceptance
- **THEN** the updated architecture record identifies the owner, changed contract and reason, with a path back to the approval and verdict before Archive.
