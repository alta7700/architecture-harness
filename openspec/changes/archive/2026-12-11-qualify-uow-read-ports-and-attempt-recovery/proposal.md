## Why

Harness 0.3.1 can prove that several owners write atomically, but it requires a write witness for every participant. A catalog that only locks and reads prices in that transaction cannot supply one. On replay of a committed attempt the verifier also treats a conflict-discarded insertion as a prior write, even when PostgreSQL inserted zero rows and the subsequent locking lookup returned the original key.

## What Changes

- Extend UOW-01 with an explicitly bound read-only participant. Prove the invoked public port, PostgreSQL session, transaction, lock contention, business outcome and expiry of the port.
- Recognize one narrowly qualified attempt claim before the authoritative lookup. Verify its statement, key, actual database result and absence of additional effects. Preserve the existing lookup-first path.
- Make the installed profile and CI join verify these observations against the approved bindings. Qualify with synthetic real PostgreSQL 18 transactions and the existing writer-only controls.

## Capabilities

### New Capabilities

### Modified Capabilities

- `postgres-schema-transitions` extends the existing shared-command verification requirement for read-only ports and conflict-discarded claims.

## Impact

The change concerns the Harness transition validator, shared transaction worker, evidence format, CI join and profile fixtures. The application's synchronous algorithm retains one READ COMMITTED transaction, its existing data owners and its claim-then-lookup order. Consumer activation and publication of a new checker require their own decisions. [Design and acceptance criteria](design.md)
