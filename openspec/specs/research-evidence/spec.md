# research-evidence Specification

## Purpose

Make architecture research traceable from a maintainer's question to independently reviewed evidence and a decision.

## Requirements

### Requirement: Criterion coverage
The research team SHALL assign an investigator to every ID in the [criteria](https://github.com/alta7700/architecture-harness/blob/572aec892ad329eeb92c58150f5d71ea2314b4ff/docs/research/criteria.md) and record a finding or an explicit gap for each.

#### Scenario: An upstream capability is absent
- **WHEN** an investigator finds no implementation that answers their assigned question
- **THEN** the record identifies the candidates and revisions checked, the missing evidence, the product implication and the reviewer.

### Requirement: Evidence provenance
Each finding SHALL identify its author, criterion, candidate, revision, mechanism, evidence level, license, maturity, limitations and reasoned disposition.

#### Scenario: A proposal describes a planned control
- **WHEN** the available primary source is a design issue and no matching implementation or test has been located
- **THEN** the finding links the issue, labels the claim proposed and leaves runtime behavior unverified.

#### Scenario: A probe is reproduced
- **WHEN** an investigator reports observed behavior
- **THEN** a reviewer can recover the pinned source and tests, version, environment, inputs, command and observed result.

### Requirement: Independent verdict
Each finding SHALL carry a verdict from a reviewer distinct from the investigator who checks the underlying evidence.

#### Scenario: A reviewer finds a counterexample
- **WHEN** a claim fails independent inspection or reproduction
- **THEN** the review identifies the counterexample, scope of any correction, remaining disagreement and final verdict.

### Requirement: Comparable evaluation
Workflow comparisons SHALL use identical fixture revisions, tasks, agent conditions and constraints in isolated runs with an ordinary-agent baseline.

#### Scenario: Comparing detection and attention
- **WHEN** the evaluator scores a candidate against the clean control and five seeded violations
- **THEN** the record distinguishes tool failure, mechanical and semantic detections, misses and false alarms, and reports elapsed time, owner minutes, cost and any unavailable measurements or conditions that prevent comparison.

### Requirement: Decision synthesis
A separate synthesis agent SHALL derive recommendations from reviewed findings and identify the alternatives and decisions reserved to the maintainer.

#### Scenario: Evidence favors a limited adoption
- **WHEN** a mechanism answers only part of a criterion
- **THEN** the brief cites the ID and verdict, explains the supported use, residual gap, alternative and impact on the next phase.

### Requirement: Phase authorization
The team SHALL keep execution tasks open at the bootstrap revision, begin Research on maintainer authorization, and submit its evidence and scope decisions before starting Constitution.

#### Scenario: Bootstrap is ready for review
- **WHEN** structural validation succeeds for the first active change
- **THEN** the bootstrap branch contains an unchecked research plan and its validation evidence, and subsequent authorized findings are delivered on the Research branch.
