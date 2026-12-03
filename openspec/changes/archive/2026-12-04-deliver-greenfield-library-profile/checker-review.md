# Greenfield checker package review

The reviewed producer is Harness commit `7cf05a25588643a894a562ae9a52cb348cf24f7f`. It distributes the driver and the greenfield adapters as two npm archives. The acceptance decision concerns those two artifacts. The standalone library has its own Git history and project-adoption decision. The disposable fixture in these runs starts at its application acceptance commit `175dc1d585470acc6736734584fd3f2db0eb201a`. [Producer](https://github.com/alta7700/architecture-harness/tree/7cf05a25588643a894a562ae9a52cb348cf24f7f) · [Local reproduction](../../../../profiles/greenfield/README.md#exercise-the-installed-greenfield-checker)

| Artifact | SHA-256 |
| --- | --- |
| `architecture-harness-0.1.0.tgz` | `74920ab013efd746f7c22e5cd2b248d0da5e127f87a3c616fa1b8bad44d3d7d9` |
| `architecture-harness-greenfield-tools-0.1.0.tgz` | `1cbecb5bf9583f2294f47555968b5994efa63db0afaae914979d6bdaffba8fdc` |

## Installed observations

| Case | Expected and observed result |
| --- | --- |
| Project adoption | A missing decision gives exit 2. A separate synthetic adoption gives 0. Changing the tool pin, scope and package script without a matching decision gives 1. Renaming the owner module and SQL namespace in an independently bound test project gives 0. |
| Ownership | A write by its owner passes. A foreign writer and the former writer after reassignment block. Unknown SQL and live unclassified trigger effects give 2. The report retains confirmed foreign writes alongside incomplete coverage. |
| HTTP and React | The four baseline routes and a literal additive mount pass. Unenumerated or omitted mounts give 2. Breaking the response for an unused field still gives 1 with a compiling client. A used-field rename also fails the real React compile. The reviewed 409 contract blocks a missing status or widened refusal. An unresolved schema reference gives 2. |
| Transactions | PostgreSQL verifies commit, rollback after a write and revocation as the owner evaluates completion. A second connection or a premature commit blocks. Reopening a transaction between the capacity check and insert also blocks, even when final counts match the baseline. An unresolved participant gives 2, retaining any confirmed violation. |
| Lifecycle | Apply, acceptance readiness and archive pass on their ordered synthetic decisions. A stale implementation or stale synced model gives 1. Native OpenSpec 2.2.0 successfully archives a fixture with missing model evidence. The installed archive gate gives 2 on that revision. The accepted chain resolves through native relocation. |

The nonblocking warning concerns cyclomatic complexity in `apps/web/src`. A separate fixture imports an owner adapter from its domain and gets a blocking DEP-01 finding. The transfer operation remains a future change in the real library. [Cases and actual CLI assertions](../../../../profiles/greenfield/test/installed.mjs) · [Transfer contract controls](../../../../profiles/greenfield/test/contracts-review/public.test.mjs)

## Independent review and reproduction

Independent review found three ways for transaction evidence to appear complete while a guarantee was broken. A repository could remain usable during the completion decision, a type-only reference could keep a retired factory in the source graph, and the same SQL connection could start a different transaction before inserting. The final controls exercise the real exported functions and SQL sites, record transaction identity, and observe durable rows through a separate connection. The reviewers also reproduced a missing route in a variable initializer, a stale model at the archive gate and host-specific metadata in a review receipt. [PostgreSQL controls](../../../../profiles/greenfield/test/transactions-review/participation.test.mjs) · [Lifecycle controls](../../../../test/greenfield-lifecycle.test.mjs)

Node 24.18.0 ran the clean macOS and GitHub Linux checks. Each installed the two archives into a new consumer and exercised 13 CLI cases and 27 adapter tests. The greenfield artifact contains the two distributions, both native archive receipts, the full report per CLI invocation, TAP output and 33 JSON observations for individual adapter controls. Both archives reproduced byte for byte. The ordinary regression run passed 20 tests, the Phase 4 package exercised 44 cases, and the PostgreSQL/SQLite migration suite passed 13 tests. [Greenfield CI and artifacts](https://github.com/alta7700/architecture-harness/actions/runs/47181693954) · [Library and migration CI](https://github.com/alta7700/architecture-harness/actions/runs/47181694108)

The existing Architecture verification workflow publishes the exit codes of its two adverse controls directly. At the producer revision GitHub displays those two jobs as failures. The violation job returned 1 and the incomplete job returned 2. The accepted-base conformance check, candidate-package job and positive control passed. [Architecture workflow](https://github.com/alta7700/architecture-harness/actions/runs/47181694188)

The independent reviewer cleared both packages at the producer revision for maintainer acceptance. The independent build verified all 33 package files, including 14 separately compiled JavaScript modules. All 13 Git commit and tree pairs matched between hosts. All 49 JSON files matched after normalizing the disposable database name and the diagnostic operating-system field in dependency-cruiser output. The archived reports retain their original values. The Actions artifact has ZIP digest `ec26c73d989baed0c03f51208bb6b73be38c1b8bd242c1bdd7c267013ddff86f`. [Download the verified distributions and evidence](https://github.com/alta7700/architecture-harness/actions/runs/47181693954/artifacts/15763347233)

## Maintainer acceptance

On 2026-12-03 the maintainer explicitly accepted the Phase 5 checker at producer revision `7cf05a25588643a894a562ae9a52cb348cf24f7f`, with the two package digests above. The maintainer authorized preparing the real library configuration and requested independent onboarding review before its separate approval. Transfer Apply follows the library decision and its pre-Apply gate.
