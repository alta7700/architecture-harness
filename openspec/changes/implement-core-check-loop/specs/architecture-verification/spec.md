# Core check loop

## ADDED Requirements

### Requirement: Direct verification of two Git revisions
The installable CLI SHALL accept full base and candidate commit IDs, an optional change ID and JSON output. It SHALL read the committed inputs, identify the accepted baseline and toolchain, and emit the version 1 verification report on stdout. Local and CI runs SHALL produce the same normalized verdict, findings and coverage for the same inputs. Required diagnostic evidence SHALL remain available for failing runs.

#### Scenario: An uncommitted fix and different working directories
- **WHEN** a local working tree contains a fix absent from the candidate commit and CI starts in a fresh checkout of that candidate
- **THEN** both runs report the candidate's violation with identical logical source paths, rule IDs and exit 1. Committing the fix and checking its new revision can produce exit 0.

#### Scenario: A candidate removes part of the accepted policy
- **WHEN** the candidate drops a required checker or source scope without approval, and all checks under the accepted baseline still pass
- **THEN** the CLI records the policy violation and exits 1. If required evidence is also unavailable, it exits 2 and preserves both reasons. A missing accepted base cannot yield success.

#### Scenario: The project requires an unavailable capability
- **WHEN** the policy requires write-ownership evidence and the installed slice supplies only graph and budget checks
- **THEN** the report names the missing capability and exits 2 even if every available adapter succeeds.

### Requirement: TypeScript dependency witnesses
The graph check SHALL identify in-scope TypeScript dependencies by their resolved source and target, distinguish erased type-only use from runtime use, and enforce layer direction and public entries for both. It SHALL evaluate context cycles and distinct-context coupling according to the maintainer-reviewed definition of each. Each reported cycle SHALL include source witnesses and each coupling measurement SHALL identify the distinct contributing contexts.

#### Scenario: Two public edges form a cycle only in the source graph
- **WHEN** A uses only a public type from B and B imports a public value from A, and both directions are individually allowed
- **THEN** the report identifies each edge's kind and applies the approved cycle definition. The source-graph choice produces a blocking cycle and the runtime-only choice produces no cycle finding.

#### Scenario: Type-only and mixed imports contribute to coupling
- **WHEN** A uses B only through a type, then also imports a value from B
- **THEN** the first measurement contributes either one context under source coupling or zero under runtime coupling according to the approved definition. The second contributes B exactly once under either definition. The report names the metric definition used.

#### Scenario: An inline type specifier leaves a runtime load
- **WHEN** accepted compiler options preserve an otherwise empty import at runtime
- **THEN** the report retains the runtime dependency even when the analyzer labels the syntax type-only. With emit options that erase the dependency it records a source-only edge.

#### Scenario: An alias resolves to a private entry or cannot be resolved
- **WHEN** an in-scope import or re-export uses an alias that resolves to another context's internals
- **THEN** the check identifies the resolved target and the public-entry violation even for type-only use. A required alias or dynamic target whose coverage cannot be established is reported as incomplete.

### Requirement: Measured module budgets in the core slice
The CLI SHALL measure distinct imported contexts and the maximum function cyclomatic complexity in a bound module. It SHALL report the metric definition, scope, unit, value, comparison, threshold and severity, with a witness for an exceeded budget. Only a project-approved hard binding may turn a measured excess into a blocking budget finding.

#### Scenario: Equal and exceeded thresholds
- **WHEN** a module is exactly at a strict greater-than threshold and a committed edit puts it one unit above
- **THEN** the baseline passes. The candidate reports a warning with exit 0 for an ordinary budget, or a violation with exit 1 for an approved hard budget, when all required evidence is complete.

#### Scenario: Measurement coverage and a simultaneous graph violation
- **WHEN** an in-scope file is absent from required measurement coverage while another verified file has a forbidden dependency
- **THEN** the report preserves the proven violation and identifies the missing scope, and the CLI exits 2 even if an analyzer's process exited zero.
