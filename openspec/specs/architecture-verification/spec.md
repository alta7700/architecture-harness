# architecture-verification Specification

## Purpose

Give a reviewer reproducible local and CI verdicts for the rules that apply to the code under review.

## Requirements

### Requirement: Reproducible verdicts with explicit coverage
For the same source, approved inputs and pinned tools, the stand-alone check SHALL produce equivalent findings, coverage and exit status locally and in CI without a coding agent, model service or OpenSpec. It SHALL identify the revision, effective policy, required checks, scopes, tool versions, invocations and results. An incomplete required check and a confirmed violation SHALL both produce a failing exit. If both occur, the report SHALL preserve both.

#### Scenario: An analyzer returns success with a mandatory finding
- **WHEN** a supported reporter emits a forbidden dependency and the process exits zero
- **THEN** the CLI records both the raw status and the finding, identifies the rule and source, and exits with a violation.

#### Scenario: A report omits part of its input
- **WHEN** a required adapter omits one in-scope workspace, produces malformed output or returns evidence from a different revision
- **THEN** the CLI identifies the unmet coverage obligation, preserves any valid findings and exits incomplete.

### Requirement: Graph and budget evidence
The Harness SHALL check permitted directions and public entries, aggregate file edges into the declared context graph for cycle detection, and report metric values in their bound module, unit and comparison. Ordinary warnings SHALL remain visible for independent disposition. An exceeded approved hard limit SHALL fail the check.

#### Scenario: A cycle appears only after aggregation
- **WHEN** separate acyclic file pairs produce context edges A to B and B to A
- **THEN** the report shows the context cycle with witness edges and the CLI exits with a violation.

#### Scenario: The same measurement has two approved severities
- **WHEN** a module exceeds a warning budget in one binding and an approved hard budget in another test binding
- **THEN** the first check succeeds with an identified warning for review and the second exits with a violation.

### Requirement: Complete greenfield write coverage
The reference profile SHALL account for all in-scope write-capable code paths and possible targets, identify the acting context and require one data owner per target. A direct foreign write SHALL block CI. An unresolved actor, target, owner or unsupported write path SHALL block CI even when another observed call is valid.

#### Scenario: Ownership moves to Catalog
- **WHEN** Catalog becomes the owner of prices and Checkout still needs to request changes
- **THEN** Catalog's write and Checkout's call to Catalog's approved public operation pass, and a direct write from Checkout fails.

#### Scenario: A helper conceals an unverified write
- **WHEN** a shared helper accepts an unbounded target or another in-scope module opens an unmodeled database access path
- **THEN** verification reports the unresolved site and fails. A finite target set passes only when every possible write is authorized for its actor.

### Requirement: Fresh and compatible public contracts
For the reference profile the backend-owned definition SHALL determine the exported contract and typed client surface. Verification SHALL separately establish artifact freshness, compatibility with the approved public baseline and a representative existing client's typecheck on fresh output.

#### Scenario: Fresh generated types no longer support a caller
- **WHEN** a guaranteed response field is renamed
- **THEN** stale committed artifacts fail freshness, and regeneration exposes the incompatible response against the baseline. A representative caller that still uses the field fails the typecheck on the regenerated types.

#### Scenario: The sample client never reads the field
- **WHEN** a public field is removed and the representative client still compiles
- **THEN** the compatibility check reports the affected operation against the approved contract even with a passing client result.

#### Scenario: One incompatibility has an approved transition
- **WHEN** the maintainer authorizes a particular operation and version change and the baseline comparison finds a second breaking difference
- **THEN** both findings remain visible. Only the approved difference can be closed after verifying its transition evidence and support obligations. A still-supported consumer broken by retirement or an unapproved second break blocks acceptance. Missing required transition evidence is incomplete.
