## Purpose

Let an existing project prepare, verify and adopt a specific Harness release from its own repository while preserving its approved policy and application.

## ADDED Requirements

### Requirement: Resolve and install an exact upgrade from the project root

A project using a supported release SHALL be able to bootstrap the 0.3.1 launcher from its own checkout and request an exact target checker. The launcher SHALL verify the independently published source and target identities before using either distribution.

#### Scenario: An existing 0.2.1 consumer requests 0.3.1

- **WHEN** an operator with a clean mixed Astro/React consumer clone and the documented prerequisites follows the first-use instructions and runs `harness upgrade --to 0.3.1`
- **THEN** the launcher obtains both verified releases and prepares the upgrade using the matched 0.3.1 driver and toolchain. The report identifies the launcher, both kits, producers and package digests. The operator needs no pre-existing tool installation or manually maintained Harness clone.

#### Scenario: Historical and current observer compatibility

- **WHEN** the original observers use built-in boolean aggregates and a nonrecursive read-only CTE
- **THEN** 0.3.1 resolves the tables, checks boolean types and independently observes commit, refusal and rollback with the restricted reader. Shadowed or unresolved names, unresolved types, unsupported functions and writes produce incomplete evidence. An explicit 0.3.0 request returns the original per-command diagnostics for these observers and supports an independently verified compatible project.

#### Scenario: The requested identity cannot be established

- **WHEN** the installed source disagrees with adopted pins, a release artifact or cached input has the wrong identity, or the requested pair is unsupported
- **THEN** the command identifies the failed input, leaves the accepted project and remote refs intact, and prevents execution of unverified release code.

### Requirement: Propose the effective project changes on the existing application

The launcher SHALL prepare a bounded upgrade branch and show which release-owned inputs, project fields, effective rules and workflows change. It SHALL preserve the project's decisions, source and customizations outside the reviewed diff.

#### Scenario: A customized project prepares an upgrade

- **WHEN** an adopted project on `dev` has a non-default journal, customized workflow job, extra protected paths, local budgets, an earlier feature selector and a separate React client
- **THEN** the proposal targets that branch, retains its project-specific settings, updates the verifier identities and compatible CI inputs, and lists each effective difference with its origin. The operator can inspect a local branch or explicitly request a PR.

#### Scenario: A local development branch has no remote

- **WHEN** the current target is a local `dev` branch with no upstream or GitHub credentials
- **THEN** the operator can prepare a review branch, run both releases, obtain separate external review and owner decisions, integrate the exact authorized commit and replay the local baseline. The receipt labels this a local adoption. Later publication rechecks the hosted target and its authority.

#### Scenario: Missing evidence and incompatible customization

- **WHEN** the database observations are missing, two independently prepared schemas disagree, an existing journal entry differs or a workflow customization conflicts with the upgrade
- **THEN** the report names the missing observation or affected file and job. The upgrade remains incomplete and the original settings and project worktree remain usable.

#### Scenario: Retry, concurrent work and completed upgrades

- **WHEN** preparation is interrupted, repeated, races another attempt, encounters local edits or is run after successful adoption
- **THEN** a repeat on the same inputs can resume or reuse a single review branch and PR, preserves the user's edits and divergent refs, and reports a verified no-op on an already adopted target version.

### Requirement: Verify both releases and adopt only an independently reviewed candidate

The project SHALL keep its old checker authoritative for ordinary work until the trusted target verifies the exact upgrade, an independent review and a maintainer decision. The evidence SHALL identify which phase succeeded.

#### Scenario: The historical target needs its first upgrade verifier

- **WHEN** a project with an existing required GitHub status has no previously authorized target-side upgrade path
- **THEN** publication reports incomplete and identifies the missing target-side verifier. A hosted target provisioned with the verifier and one trusted required-status publisher during initial administration can qualify both feature and upgrade events.

#### Scenario: Both baselines and the consumer workflow prove the accepted outcome

- **WHEN** the project submits the settings candidate, completes its independent review and the maintainer adopts that revision
- **THEN** the evidence shows a 0.2.1 baseline on the original project, prospective results on the proposed settings, and a target-release baseline with no selected feature on the actual decision. All adopted application targets run uncached and the independent join validates the project, schema and applicable storefront artifact. The merged target passes a fresh baseline and the previous adoption can still be replayed.

#### Scenario: The prospective run or the final decision is substituted

- **WHEN** the proposed checkout fails a real application task or ownership observation, the submitter presents prospective results as a final baseline, or D widens an exception after O was genuinely approved
- **THEN** a failed prospective check blocks readiness for owner adoption, the final check requires actual D/D evidence, and an altered decision is rejected against both the allowed fields and the independently authorized payload digest.

#### Scenario: An unrelated change, approval or stale result is submitted

- **WHEN** the proposal also edits business code or migration SQL, widens authority, loses a task, supplies its own approval, or reuses evidence after the target, reviewed tree or release identity changes
- **THEN** the trusted upgrade verifier withholds the passing required status. It preserves any confirmed violations and identifies missing proof. A successful prospective check cannot authorize adoption.
