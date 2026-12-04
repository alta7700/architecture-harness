## ADDED Requirements

### Requirement: Select affected application checks while preserving architectural coverage

For an opted-in project, local and hosted CI SHALL select application tasks from the changed files, the task inputs and their dependencies between explicit Git revisions. The PR SHALL show the revisions, selected tasks, reasons, execution or cache results, and the independent mandatory architecture verdict. A green revision requires both complete application verification and complete architectural coverage.

#### Scenario: An isolated screen edit

- **WHEN** only the shelf button label changes
- **THEN** the client checks and corresponding UI test run or reuse valid deterministic results, the unrelated application PostgreSQL suite is absent from the plan, and the mandatory Harness checks still run with their adopted scope.

#### Scenario: A server contract changes

- **WHEN** the server changes the response of Storage.moveCopy
- **THEN** the plan selects the server contract check, fresh OpenAPI and client type comparison, React type-check and affected caller tests. A stale generated file blocks CI. With fresh files, a caller using the old field also blocks CI.

#### Scenario: Scope cannot be proven

- **WHEN** a shared configuration change has unbounded impact, a changed path is unclassified, or the affected planner cannot determine the comparison range
- **THEN** the summary explains why CI selected the full application suite. If the suite or the independent architecture check cannot be verified on the required revisions, the combined result blocks. An empty plan requires a positive explanation of why the changed files affect no application task.

#### Scenario: A candidate tries to narrow coverage

- **WHEN** a PR changes task inputs, scripts or delivery settings so that a required check would disappear
- **THEN** the accepted policy still governs the current PR, the change to the protected inputs is reported, and a passing Nx result cannot override an architecture exit of 1 or 2.
