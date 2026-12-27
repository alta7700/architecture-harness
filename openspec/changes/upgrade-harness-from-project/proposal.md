# Proposal

## Why

An existing project can reinstall its adopted checker in CI. Moving a mixed Astro/React project from 0.2.1 to 0.3.1 still requires a Harness checkout, hand-edited release pins, a workflow comparison and measurements from PostgreSQL. The owner needs to see what the upgrade changes while the existing application remains independently verifiable.

## What Changes

- Ship the project-root launcher and upgrade procedure in Harness kit **0.3.1**. Ship a matched 0.3.1 driver and toolchain for a direct upgrade from 0.2.1. An explicit 0.3.0 request uses its immutable packages. Diagnose incompatible original observers before adoption. Hosted publication requires a previously authorized target-side verifier and a single trusted status publisher.
- Prepare an ordinary review branch and, on request, a GitHub PR. Show the old and new identities, effective policy diff, preserved customizations, required project observations and verification results. Support local preparation, review and adoption without a project remote, plus publication from a hosted checkout. Support first use from a clean consumer clone without a preinstalled checker or a separate user-managed Harness checkout.
- Exercise independent review and maintainer adoption against the project's existing application. Qualify the entire procedure on a public synthetic counterpart of the first consumer, including its non-default protected files, database journal, CI and historical feature selector.

## Capabilities

### New Capabilities

- `project-harness-upgrade` covers release selection, project-root preparation, verification on both releases and activation of the reviewed settings.

### Modified Capabilities

None. The change implements the existing policy resolution and approval requirements for a concrete upgrade.

## Impact

The change adds a distributable launcher, a catalog entry for the supported upgrade, orchestration around the existing installers and a target-side CI path for reviewing tool upgrades. It uses the project-owned bindings and existing decision format. Project feature development, production database changes and rollout to a real consumer remain separate decisions. [Existing upgrade policy](../../specs/project-policy-resolution/spec.md) · [0.3.0 installation procedure](../../../profiles/greenfield/transitions/README.md)
