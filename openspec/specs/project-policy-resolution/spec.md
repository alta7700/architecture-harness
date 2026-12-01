# project-policy-resolution Specification

## Purpose

Let a maintainer inspect how shared standards and local decisions determine the policy applied to a particular checkout.

## Requirements

### Requirement: Reviewable project adoption
The Harness SHALL present workspace detection evidence and record the maintainer's selected profile, context boundaries, public entries, dataset owners and required capabilities in Git. Targeted onboarding SHALL preserve approved decisions outside the selected scope.

#### Scenario: A new project has no approved base
- **WHEN** a contributor proposes initial bindings and pins in a repository with no prior policy
- **THEN** the feature check stays incomplete until an independent reviewer examines that onboarding revision and the maintainer adopts it. The resulting decision identifies the first accepted base for a subsequent candidate.

#### Scenario: An ambiguous workspace
- **WHEN** a manifest suggests TypeScript but the evidence does not establish a React client or its workspace
- **THEN** the project receives a candidate with its evidence and a question about the missing binding before adopting that profile.

#### Scenario: Adding a new context
- **WHEN** a maintainer approves onboarding a second context
- **THEN** the proposed diff identifies its paths, data and public operations, and unrelated context bindings retain their approved values.

### Requirement: Inspectable resolution and upgrades
Effective policy SHALL identify the revision and source of each rule, project binding and required check. The Harness SHALL retain the approved policy on a conflict, an unapproved relaxation or an incompatible upgrade. A proposed upgrade SHALL expose its effective policy diff and preserve project-owned files until the maintainer approves any changes to them.

#### Scenario: A profile upgrade changes defaults
- **WHEN** a candidate profile changes a metric or adds a required checker while a project has an approved local budget
- **THEN** the upgrade shows the old and new values, origins and affected scopes, preserves local bindings, and keeps the accepted version usable pending a decision.

#### Scenario: A rule disappears from candidate policy
- **WHEN** a feature deletes a required checker, drops its applicable source root or copies an exception approved for another change
- **THEN** resolution against the approved policy identifies the difference, applies the original requirement and reports any missing evidence. An unapproved policy edit blocks the candidate even when every checker under the old policy passes. An expired exception cannot alter the verdict.
