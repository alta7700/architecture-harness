# Qualify a row lock and compare independently verified shared runs

## Why

An operator appends a revision to a record after locking its parent row. Two operators acting on the same record must serialize while the original row stays intact. PostgreSQL requires an UPDATE privilege to take the row lock. Harness 0.4.1 can verify privileges for dispatched writes and conflicting mutations, but its classifier has no way to credit that privilege for the observed locking read. Separately, a successful command with a scoped reader and literal results can fail readiness when the independent review is committed. Its SQL trace contains a run identity derived from the checked Git revision.

## What Changes

- Allow a project to justify one reviewed column grant for a parameterized single-row lock, using proof from an actual command and a separately observed wait at that dispatch.
- Replay each literal-result, revision-bound shared transaction against its own protected inputs before comparing its execution facts with the other capture. Preserve the existing generated-receipt proof, literal response values and original evidence digests.
- Qualify both properties in a neutral PostgreSQL project through the installed checker, join and lifecycle gates. Publish the exact package pair and kit for separate adoption by consumers.

## Capabilities

### Modified Capabilities

- `postgres-schema-transitions` gains qualification of a reviewed grant for a locking read on a stable parent row.
- `change-assurance` gains cross-revision comparison for replayable version 2 shared transactions.

## Impact

The proposed release is Harness 0.4.2. It changes the PostgreSQL toolchain, shared proof replay and lifecycle comparison. A project opting into the lock proof reviews its recipe and exact grant. Existing project pins remain reproducible. The requesting project owns its business commands, transition, protected settings and decision to apply them.
