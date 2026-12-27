# Start a Python service and verify its first lending feature

## Why

Harness 0.4.2 binds discovery, public operations and transaction observation to TypeScript, Hono and the Node PostgreSQL client. A team starting a Python service needs the same ownership, rollback and review guarantees without maintaining a second description of its implementation in checker settings.

## What Changes

- Start from an empty Git repository and one user outcome. An eligible reader can borrow the last copy and a competing reader receives a conflict. Prove safe retries after a late commit, a confirmed rollback and a lost HTTP response. At most one loan and one issuance event may persist for that attempt.
- Add an opt-in Python 3.14 profile with FastAPI, direct parameterized PostgreSQL through asyncpg, SQL migrations and explicit composition. Test the domain rule in isolation and the real handler through HTTP. Keep the semantic decision in the domain and application layers.
- Derive a reviewable inventory from source, registrations, the live database and observed executions. Ask the owner about intended boundaries, guarantees and conflicts. Keep unresolved evidence visible and blocking when required.
- Verify that the list and total expose only the authenticated reader's loans. Add return through a separate example change and test access, competing keys and receipt isolation. Measure manual duplication and query growth. Compare a bounded set of repeatable scenarios, including deliberately incorrect implementations.
- Qualify the shared evidence format against the existing Node line. Preserve adopted projects, historical pin reconstruction and independent CI verification.

## Capabilities

### New Capabilities

- `greenfield-python-profile` covers startup, boundaries, operation contracts, command and read ports, the lending reference, bounded behavior checks and independent project adoption.

### Modified Capabilities

- `architecture-verification` adds a common contract for source-derived and observed facts, incomplete coverage and compatibility across backend adapters.
- `postgres-schema-transitions` adds a verified Dbmate migration path and reusable checks for possible SQL effects and actual transaction participation.

## Impact

The intended integration points are the existing CLI and policy resolution, the installed profile workers, PostgreSQL verification, application task planning, CI join, starter instructions and a separate public example. The proposal adds one Python server per qualifying project. The installed Harness CLI still runs on Node. Go and Rust can reuse the observations and controls in future changes. Their adapters, mixed-language deployment, conversion of existing applications, ORM support and a general behavior comparison service are outside this release.

This is a proposal for review against Git base `1df40a3866d66108b397069d35350339a2fe2495`. Profile adoption and permission to implement require separate decisions. [Design and acceptance sequence](design.md) · [Tasks](tasks.md)
