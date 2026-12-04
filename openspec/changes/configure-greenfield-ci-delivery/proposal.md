# Proposal

## Why

A maintainer wants an agent to run the right checks locally and in CI, see what is live on dev, and send an explicitly selected version to production. Today's starter verifies an architecture change against the default branch. It has no application task selection or release policy. A change to a button and a change to the API it calls should have different CI plans. An unrelated feature on dev must never be shipped by accident.

## What Changes

- Adopt Nx for the first npm-workspaces TypeScript profile. Publish the selected tasks, reasons, results and the separate mandatory architecture verdict on each checked revision.
- Extend project settings with a choice between simple delivery (dev and prod) and release delivery (shared dev, a test environment for the active release, and prod). Document safe transitions in both directions.
- Provide reusable GitHub Actions guidance and reference workflows for building a candidate once, authorizing its contents and promoting the tested artifact. Demonstrate both flows on disposable targets. Supply a deployment checklist with Compose and Kubernetes examples so the project can bind its chosen host later.
- Update the new-project guide to start on dev. Acceptance uses the reference library's contract and client and preserves the previously accepted standalone histories.

## Capabilities

### New Capabilities

- `project-delivery` covers delivery settings, eligible branch events, artifact identity, production authorization and recovery.

### Modified Capabilities

- `greenfield-typescript-profile` gains verifiable affected-task planning and execution alongside the independent installed checker.

## Impact

Application projects opting into this profile gain a pinned local Nx dependency and committed task configuration. Existing adopted projects can retain their runner and release process until they review a settings change. This proposal covers consumer projects. Harness's own default branch and historical evidence keep their current identities.

The maintainer is being asked to approve a design. The two policy defaults concerning extra release contents and failed health checks are spelled out in the design. Feature admission, production release authorization and infrastructure access are separate decisions.
