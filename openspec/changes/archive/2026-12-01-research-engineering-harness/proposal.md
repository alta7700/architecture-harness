# Proposal

## Why

Before writing a constitution for AI-assisted development, the maintainer needs to know which controls catch architectural drift, who can override them, and how much attention they demand. Candidate projects use similar vocabulary for controls with different guarantees. The [bootstrap ADR](https://github.com/alta7700/architecture-harness/blob/572aec892ad329eeb92c58150f5d71ea2314b4ff/docs/adr/0001-bootstrap-direction.md) defines the decisions the research must inform.

## What Changes

- Investigate each of the [sixteen research questions](https://github.com/alta7700/architecture-harness/blob/572aec892ad329eeb92c58150f5d71ea2314b4ff/docs/research/criteria.md) against pinned public sources. Record mechanisms, counterexamples and gaps.
- Compare candidate workflows with an ordinary coding agent on the same synthetic change. Record conditions that prevent a fair comparison.
- Obtain independent verdicts and publish a separate synthesis with the decisions that the maintainer needs to make before Constitution.

## Capabilities

### New Capabilities

- `research-evidence` defines how contributors collect, challenge and use evidence to recommend architectural controls.

### Modified Capabilities

None.

## Impact

The deliverables are research records, reproducible probes, reviewer verdicts and a maintainer decision brief in Git. Selecting dependencies, setting default policy and implementing the product belong to subsequent changes.
