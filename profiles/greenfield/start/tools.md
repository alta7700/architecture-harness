# Choose project tools

Start with the capabilities the project needs. The last column gives the observation that makes each choice reviewable.

| Project condition | Choice or dependency | Verification |
| --- | --- | --- |
| The project uses PostgreSQL or SQLite | Each store needs a versioned migration tool for its engine and a deployment command. PostgreSQL with node-pg-migrate and SQLite with Dbmate are supported examples. | Check the selected file, applied version and schema in that database. Run the same deployment command for a new and an existing database; preserve existing business data. [Migration bindings](../README.md#project-migration-bindings) |
| The initial project adopts this exact first-run profile | npm workspaces, two TypeScript resolver configurations, a Hono/OpenAPI registry, React and the package lock supply inputs understood by this version. | Discovery reports the committed entry evidence. Generate the contract offline, compare generated files and compile the actual caller against fresh types. |
| A persistent business command runs against a transactional store | UOW-01 applies, even for one write. Bind the real application command, repositories, completion rule and rollback behavior. | Observe commit and rollback from another connection and attempt use of a retained repository. [Rule and rationale](../../../docs/adr/0004-owner-local-unit-of-work.md) |
| A feature involves more than one owner | Recommend synchronous interaction, messaging, or distributed commit according to timing, compensation and recovery needs. | Test the chosen outcome after failure and lost acknowledgement. [Interaction guidance](../../../docs/architecture/module-interactions.md) |
| A team wants the reference code quality setup | The library uses Biome lint and formatting. Record the chosen tool, version, read-only checks and explicit fix command for this project. | Run both checks in a fresh checkout; exercise a lint-only and a format-only defect. [Library commands](../../../examples/library/README.md#check-code-and-formatting) |
| A machine must run the full accepted greenfield checker | Node 24, npm, Git, Docker with its daemon, the PostgreSQL client and disposable PostgreSQL 18 support the pinned adapters. OpenSpec 2.2.0 performs the reference native lifecycle. | Run the environment check, both archive digest checks and the installed CLI. Runtime checks require actual database and Docker workers. |

The migration requirement applies to either named database. Full first-run verification in this release exercises PostgreSQL. Each additional mandatory dependency needs its own maintainer decision. Record an example tool as a project choice unless an adopted rule makes it mandatory.
