# Proposal

## Why

Constitution revision 1 sets the verdict for a foreign write, a missing check and a material contract edit. Before building the CLI, the maintainer needs to see how those verdicts follow from the same project policy on a laptop, in CI and in an OpenSpec change. [Accepted Constitution](https://github.com/alta7700/architecture-harness/tree/72415892cd3b80ff267642be9e77fa9038b93eb5/docs/constitution)

## What Changes

- Specify who owns the core, profile defaults and project data in a greenfield TypeScript backend and React project. Show how onboarding, a policy decision and a profile upgrade affect the effective rules.
- Design the local and CI check interface, adapter coverage and exit codes. Trace a write through a helper and a consumer through a regenerated contract.
- Connect one functional change to the design brief, approval, revision-specific evidence, conformance review and model update. Explain where OpenSpec supplies instructions and where the Harness must check a decision itself.

## Capabilities

### New Capabilities

- `project-policy-resolution` covers the origin, composition, adoption and update of effective project rules.
- `architecture-verification` covers inputs, coverage, findings and reproducible verdicts at the CLI boundary.
- `change-assurance` covers how the OpenSpec integration carries versioned obligations through design, implementation and archive.

### Modified Capabilities

None.

## Impact

Phase 3 delivers a versioned design under `docs/architecture/`, worked inputs and expected results, and an independent walkthrough. Approving this proposal authorizes that documentation and verification work. The runnable CLI belongs to Phase 4. The end-to-end TypeScript and React integration belongs to Phase 5. The [design](design.md), [policy scenarios](specs/project-policy-resolution/spec.md), [checker scenarios](specs/architecture-verification/spec.md) and [change scenarios](specs/change-assurance/spec.md) define the obligations for this decision.
