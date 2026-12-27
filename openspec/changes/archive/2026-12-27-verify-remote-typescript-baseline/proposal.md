# Proposal

## Why

An unchanged TypeScript consumer cannot establish a baseline with Harness 0.4.2 on an SSH Docker context. The daemon cannot read client paths, two workers can repeat a failed dependency build and ordinary HTTP data, middleware and array bounds leave verification incomplete. The [isolated reproduction](evidence/reproduction.md) distinguishes local findings from the consumer's diagnostic runs.

## What Changes

- Bound the trusted npm build, retain a useful failure reason and share its outcome between workers for identical inputs in one invocation.
- Propagate the selected engine, check actual snapshot readability in doctor and stage verified snapshots and trusted worker files in disposable read-only mounts for remote Docker.
- Distinguish proven HTTP data and schema constructors from database handles. Recognize a finite set of Hono middleware registrations and check OpenAPI array limits recursively.
- Qualify a local 0.4.3 driver and tools pair, with a reproducible manifest and instructions for independent consumer adoption, baseline and join. Preserve every historical installation path and existing exit semantics.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `greenfield-typescript-profile` gains remote execution, dependency build, HTTP evidence and installation requirements for a reproducible baseline.

## Impact

The driver, TypeScript toolchain, setup, package metadata, tests and operator instructions change. The supported profile remains `greenfield-typescript@0.1.0`. No change to ownership policy, approved operations, database privileges, application source, required checks or promotion authority is proposed. Consumer pin review belongs to the project. Publication, a push and delivery verification are outside this change. The [delivery follow-up](design.md#separate-delivery-work) retains the existing refusal until independently qualified.
