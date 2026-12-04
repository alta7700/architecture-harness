# project-delivery Specification

## Purpose

Give a project owner a reproducible way to decide which changes reach an environment and to identify the exact tested software running there.

## Requirements

### Requirement: Adopt a delivery mode through project settings

The starter SHALL offer simple and release modes within the project's reviewed settings. The default for new projects SHALL be simple, with dev as the integration branch and prod as the production release reference. Existing projects SHALL retain their adopted behavior until they opt in.

#### Scenario: Switch in either direction

- **WHEN** the owner adopts a mode change between completed releases
- **THEN** the next candidate uses the new branch and environment rules and prior receipts retain their original meaning. An undeployed release can be closed explicitly. Once deployment has started, switching requires an observed healthy baseline and proof that the previous in-flight operation can no longer write to the environment. Marking a release abandoned cannot clear an unknown deployment.

#### Scenario: An abandoned rollout can still write

- **WHEN** a prod rollout loses its acknowledgement and the owner marks the candidate abandoned
- **THEN** the current mode remains in force until the old operation has finished or lost its ability to change that target, and the live version is verified healthy. A subsequent mode change preserves that observation in the deployment history.

### Requirement: Deploy the authorized contents and tested artifact

A successful integration SHALL publish a dev deployment after green CI. Production SHALL require owner authorization for the entire candidate relative to the deployed production version, plus evidence that the exact immutable artifact passed checks on the mode's designated environment.

#### Scenario: Simple mode and one authorization

- **WHEN** an owner authorizes a named change for dev and prod and its eligible revision passes CI
- **THEN** dev updates automatically, its smoke check observes the expected deployed version, and the same artifact can proceed to prod under that authorization. In the ordinary path the owner can inspect dev and authorize its healthy version later.

#### Scenario: A second feature is present

- **WHEN** an owner asks to ship a small fix while another feature is present in the simple-mode candidate
- **THEN** the project shows the complete extra contents and holds prod. A new authorization covering all contents or a separately prepared and tested exact candidate can release them.

#### Scenario: Select a release from feature branches

- **WHEN** A and B started from healthy prod, both are on shared dev and only B is selected
- **THEN** a release branch assembled from prod with B is verified as a combined revision, its artifact runs on test, and only the authorized artifact containing B can reach prod. A change to that candidate invalidates its prior verification and authorization.

#### Scenario: Individually passing features conflict in the candidate

- **WHEN** two accepted feature heads pass separately and their clean integration introduces a duplicate public operation that breaks an approved API contract
- **THEN** the composition check fails on the exact combined tree, identifies the affected obligation and blocks release even though both feature reports and the list of included changes are valid.

#### Scenario: Bind one advance decision to one release

- **WHEN** concurrent jobs try to redeem one advance authorization for two different artifact digests
- **THEN** only the first eligible healthy candidate can bind that authorization. A retry for its exact digest is idempotent and a different digest or production baseline requires a fresh decision.

### Requirement: Observe deployment outcomes per environment

Each deployment SHALL record the source and artifact identity, included changes, observed version, smoke result and last healthy deployment. Retries and overlapping requests SHALL preserve the authorized contents and the latest valid environment state.

#### Scenario: Failed or unknown rollout

- **WHEN** rollout, migration, version verification or the required smoke operation fails or yields an unknown outcome
- **THEN** automatic promotion stops, the operator can locate the failed step and compare intended with observed state, and recovery verifies the deployed version before retry or rollback.

#### Scenario: Repeated promotion after an acknowledgement is lost

- **WHEN** a job retries an authorized deployment after losing its acknowledgement, or an older job finishes after a newer deployment
- **THEN** it observes the environment and candidate first, records success at most once for that deployment, and cannot overwrite a newer accepted version.
