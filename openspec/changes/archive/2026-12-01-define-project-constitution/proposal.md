# Proposal

## Why

The maintainer accepted the [Research findings and governance decisions](https://github.com/alta7700/architecture-harness/blob/3d715eec87c8e6e8310189fe857465676eb08b9c/docs/adr/0002-research-acceptance.md). A project now needs one versioned place to say who owns a rule, when it applies, what evidence satisfies it and who can approve a change to it.

## What Changes

- Publish a machine-readable rule catalog and a short guide for maintainers. Cover data ownership, dependency boundaries, budgets, approval and conformance. Distinguish shared standards from project-specific owners and limits.
- Define how a reviewer traces a feature approval to the exact obligations in the design and contracts, closes a warning, and identifies a decision that must return to the maintainer.
- Supply small, worked greenfield cases with expected verdicts, including a direct foreign write, an unresolved write target, a breached hard limit and a material contract edit.

## Capabilities

### New Capabilities

- `project-constitution` defines how contributors express, review and amend a project's architecture rules.

### Modified Capabilities

None.

## Impact

Phase 2 will deliver policy, examples and review evidence in Git. Analyzer selection, CLI and CI implementation, database permissions and profile packaging belong to later phases. The four-decision benchmark belongs to Validation after the maintainer's maturity signal.

**Review decision.** Approve the [scope and proposed representation](design.md) together with the [requirements and scenarios](specs/project-constitution/spec.md). The [tasks](tasks.md) begin only after independent design review and explicit maintainer approval of the submitted revision.
