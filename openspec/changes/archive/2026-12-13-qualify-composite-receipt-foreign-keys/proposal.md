# Qualify a persisted receipt through a composite foreign key

## Why

A project records the order number and sales channel on each completed attempt. PostgreSQL enforces both with one foreign key. Harness 0.3.3 reports incomplete provenance because its source inspector recognizes only the single-column spelling. An isolated replay on PostgreSQL 18.7 reproduced the refusal, and adding a redundant foreign key in the control database made the same seven projections pass.

## What Changes

Recognize the attempt reference at its declared position in an enforced composite foreign key to a globally unique order number. Ship the correction as the paired 0.3.4 distribution. Projects can retain their current migrations and receipt bindings.

## Capabilities

### Modified Capabilities

- `postgres-schema-transitions` gains positional foreign-key qualification for persisted receipts.

## Impact

The live source inspector and evidence replay share the decision. Application commands, observer grants and the receipt format retain their existing contracts. The consumer owns adoption and feature admission.
