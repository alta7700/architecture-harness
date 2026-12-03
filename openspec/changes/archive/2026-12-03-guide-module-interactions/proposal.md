# Proposal

## Why

The TypeScript profile explains how to wire a public operation. A designer still has to decide when the caller can promise success and who recovers the business operation if only one owner has committed. The maintainer queued this separate change to follow approval of the [shelf-transfer design](https://github.com/alta7700/architecture-harness/pull/7).

## What Changes

- Add a short prompt to feature design and a reusable guide. For a scenario crossing owners, the designing agent recommends a call pattern, transaction boundaries and recovery from partial success, with a reason the maintainer can assess before implementation.
- Work through checkout with a stock reservation, delayed order updates after a confirmed payment, and the conditions needed for two-phase commit. Specify end states for both a confirmed order rollback and lost acknowledgement of a successful commit.

## Capabilities

### New Capabilities

### Modified Capabilities

- `change-assurance` gains a conditional requirement for the interaction decision in a cross-owner feature brief.

## Impact

The implementation would update the Harness OpenSpec design instructions and architecture documentation and add a reproducible synthetic example. The proposal covers design guidance and review evidence. The library transfer stays within Storage. The existing graph rules, owners, CI thresholds and adopted packages keep their current scope.
