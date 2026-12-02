# Independent design review

**Ready for maintainer approval.** The independent reviewer examined the [four planning artifacts at 7bf64d7](https://github.com/alta7700/architecture-harness/tree/7bf64d7604b8322747856b9b69400f86dff5b66c/openspec/changes/deliver-greenfield-library-profile) against the [adopted Phase 4 baseline](https://github.com/alta7700/architecture-harness/commit/707326460e2beebe409b4461c6a6045e62845d03) and the maintainer's library scenario. The review covers six requirements, seventeen acceptance scenarios and eleven implementation tasks.

| Finding at the first revision | Resolution checked at 7bf64d7 |
| --- | --- |
| Simultaneous HTTP submissions could run serially and leave a broken intake path undetected. | Move/move and move/intake exercise independent PostgreSQL sessions. The test observes the lock wait before releasing the first writer, checks persisted placements and requires a bypass mutation to fail. |
| A write to Storage's own table could cause a database-side write to Catalog. | Inspect the actual migrated schema and transitive write targets. An unclassified trigger produces incomplete OWN-01 evidence even if the source-level table is owned. |
| The generator and its expected inventory could both omit a mounted route or a refusal guarantee. | Discover registrations independently from the HTTP entry, including mounted routers. Unknown routes, coverage or references yield 2. A proven loss of the agreed 409 refusal or a widening of its code yields 1. |

The reviewer verified the distinction between the Harness producer commit, the separately adopted library baseline, the transfer's pre-Apply decision and the maintainer's acceptance. A retained library Git bundle and a reproducible package digest make those histories independently retrievable. [Review corrections](https://github.com/alta7700/architecture-harness/compare/81885730abdea57df480fc349c5bbfd2deb8ceb4...7bf64d7604b8322747856b9b69400f86dff5b66c)

OpenSpec 2.2.0 validated this change and all six workspace items in strict mode. The accepted checker at `ae3e46f` checked `7073264 → 7bf64d7` locally for `pr-6` and exited 0 with the three previously reviewed Harness warnings. The library implementation and its behavioral evidence are deliverables of Apply. The maintainer's choice of scenario is recorded in the proposal. Implementation requires explicit approval of the reviewed Phase 5 design.

## Maintainer approval before Apply

On 2026-12-02 the maintainer approved [PR #6 at 137860d](https://github.com/alta7700/architecture-harness/commit/137860d23153647dc3ac4eadf41b44116b0be641) and authorized implementation of the reviewed Phase 5 design. The first handoff is a running library with copy intake and shelf viewing. Present that baseline for approval before proceeding to the transfer feature. Library runner adoption and the subsequent versioned transfer design retain their own decisions.

## Unit of Work amendment

**Ready for maintainer design approval at [3f0f152](https://github.com/alta7700/architecture-harness/commit/3f0f152a3a93c6a7e6138400b8b8d0230879822a).** The maintainer confirmed the scope of UOW-01 for adopting projects with transactional persistence, including commands with one write. This amendment binds the proposed shared obligation to the Clean Architecture reference application and reopens its acceptance. The independent reviewer compared the full proposal, design, both specification deltas and tasks to the previous Phase 5 handoff at `9b96738`.

| Finding at 91ba048 | Verified change at 3f0f152 |
| --- | --- |
| The same connection can outlive its transaction. A callback can leak a repository or an adapter can commit early. | Track scope lifetime and the active transaction. Exercise the correct write, a separate connection, early commit on the same connection, late use and unresolved provenance. Read the actual stored result after an injected failure. |
| A pre-commit fault does not test delayed or lost commit acknowledgement. | Exercise a pending HTTP response, confirmed success, staged refusal and lost acknowledgement after a real commit. On unknown outcome, return a technical failure, discard the connection and avoid automatic replay. |

The independent reviewer closed both findings. OpenSpec 2.2.0 strict validation passed for the change and all six workspace items. The adopted Phase 4 checker evaluated `7073264 → 3f0f152` for `pr-6` locally and exited 0 with the three previously reviewed Harness complexity warnings. These results validate the planning revision. The revised command, architecture controls and runnable evidence are implementation deliverables.

The requested decision is approval to implement this amended design. The exact catalog diff and its activation under GOV-01, acceptance of the revised library, and the later transfer design retain separate decisions. [Amendment against the previous handoff](https://github.com/alta7700/architecture-harness/compare/9b96738590641fe01e6f56dedf033e6d5a1553c1...3f0f152a3a93c6a7e6138400b8b8d0230879822a)

On 2026-12-02 the maintainer accepted the reviewed amendment at `3f0f152a3a93c6a7e6138400b8b8d0230879822a` and authorized implementation. Present the revised reference application for acceptance before transfer. Catalog activation and library runner adoption retain their separate decisions.

## Reference dependencies and directories

After reviewing the running application, the maintainer requested a reusable reference across layers and explicitly selected the two owner-backed directory operations. The architecture audit covers library source `2a3a8c9` and the handoff `b09084a`.

| Evidence from the reference application | Design disposition |
| --- | --- |
| The Storage transaction adapter selects SQL completion from the business field `accepted`. Its bootstrap constructs Catalog. The current startup creates a single instance of each owner. | Extract a server-local runner with explicit transaction outcomes. Keep the mapping and repository capability with each owner. The common root owns instances. Demonstrate reuse in a disposable second owner. |
| In a rolled-back PostgreSQL fixture, renaming a book and shelf changed the shelf heading in Chromium. Navigation and the book card continued to show values from the bundled seed. | Both owners expose read-only directories. The existing browser build must see the stored descriptions after reload. |
| A thrown read error on the public shelf handler gave HTTP 500 and `SERVICE_UNAVAILABLE`. The published GET documented 200, 400 and 404. | Register and exercise the technical failure on each operation. Generate from runtime registration without constructing the PostgreSQL pool. |
| Chromium sent a second intake while the first one's reconciliation GET was still pending. | Gate a repeat submission to that destination on a successful fresh contents read. Exercise failure, delay and switching shelves. |
| The schema has a non-cascading FK from a physical copy to its Catalog title. | Retain and test referential integrity in the modular monolith. Record this physical dependency in addition to the TypeScript graph. |

The approved Phase 4 project binding checks the Harness's own production roots. It does not certify the library's graph. The library's previous 14 passing tests remain evidence for the behaviors they exercise. Full installed-profile adoption, transfer design and application acceptance retain their separate checkpoints.

**Independent verdict: ready for maintainer design approval at [fe37c27](https://github.com/alta7700/architecture-harness/commit/fe37c273324286e1e2f5ad1c3473532088262d67).** The reviewer examined the four changed planning artifacts against the previous handoff, the shared UOW-01 amendment and Phase 4's accepted assembly constraints. No material findings remain on the design. OpenSpec 2.2.0 strict validation passed for the change and all six workspace items. The adopted Harness checker returned 0 for `7073264 → fe37c27` with the three previously reviewed complexity warnings. The requested decision is approval to implement this complete design revision.

On 2026-12-02 the maintainer approved the complete reference dependency and directories amendment at `fe37c273324286e1e2f5ad1c3473532088262d67`. Implementation may proceed. Present the running reference application for independent review and maintainer acceptance before transfer.

## Module layout, shared Unit of Work and test infrastructure

The maintainer requested this amendment before accepting standalone application `8c461cac2957d112b0867e2c29bf91f914e310f4`. Its source in Harness is [3016ddd](https://github.com/alta7700/architecture-harness/tree/3016ddd64d4915b80e791091a0fa838e5aa5fc8a/examples/library). Its 23 reported cases, four operations and generated contracts are the comparison point for the next implementation.

**Independent verdict: ready for maintainer design approval at [ffa27f7](https://github.com/alta7700/architecture-harness/commit/ffa27f77aee0f953410131b2c910c0adc8810ea8).** The reviewer examined the proposal, design, greenfield specification and tasks against the comparison application and the adopted Phase 4 boundaries. Each owner provides its HTTP presentation through a public entry. Runtime and offline OpenAPI share registration. Both owner bindings use the same Unit of Work factory. Six focused suites, shared fixture support and a case-by-case regression map make the test infrastructure reproducible.

In the first design the reviewer demonstrated a repository lifetime gap using the production transaction runner and an instrumented connection. A saved repository could issue an insert from the owner's completion rule after the application callback returned. The final design revokes the application's SQL access on callback exit, before choosing completion. The adverse test must observe a rejected late call, zero extra inserts dispatched, exactly the intended row through an independent connection, and a successful subsequent transaction. The reviewer closed the finding on the final revision. These controls are implementation obligations.

OpenSpec 2.2.0 strict validation passed for the change and all six workspace items. The accepted checker at `ae3e46f` evaluated `7073264 → ffa27f7` with exit 0 and the three previously reviewed Harness complexity warnings. Only planning artifacts changed between the previous handoff and this design. [Complete design diff](https://github.com/alta7700/architecture-harness/compare/98fbd0d76d8195c2c36ac60dca0f1b2ed39afdb8...ffa27f77aee0f953410131b2c910c0adc8810ea8)

The current decision is approval to implement this revised design. The rebuilt library requires independent implementation review and its own maintainer acceptance before transfer.

On 2026-12-02 the maintainer approved the reviewed design at `ffa27f77aee0f953410131b2c910c0adc8810ea8` and authorized implementation. Present the reviewed standalone library revision for acceptance before transfer.

## Versioned migrations and code quality tools

**Ready for maintainer design approval at [75b307c](https://github.com/alta7700/architecture-harness/commit/75b307c55c48d73109cfedc396fc13ff1cad43c3).** The amendment covers a migration tool for each PostgreSQL or SQLite store used by an adopting project, the PostgreSQL deployment and upgrade path in the library, and configured lint and format commands for developers and CI. The reviewer compared the four planning artifacts with the actual version 1 schema, setup and public reads in the [comparison library](https://github.com/alta7700/architecture-harness/tree/915f787aa4b5ce24d60092a00729646b6c8afe0c/examples/library). The [project tool selection guide](https://github.com/alta7700/architecture-harness/blob/3101b7aea669eb074e8e735737d8c5d530497910/ROADMAP.md#L37) is queued for separate planning.

The first review found that checking the digest only inside migration 001 would allow a later invocation to skip the check. It also found that reseeding could overwrite live book and shelf names while preserving all IDs in the proposed test. The final acceptance criteria exercise two separate history changes after 001 has been registered. A changed SQL file or stored digest must stop pending 002 before its schema effect or history entry. Adoption also checks a legacy database with a valid digest and a missing copy-to-book foreign key. The populated upgrade fixture now checks edited names through the public API alongside the original physical placement, including after a repeat run. The SQLite fixture verifies the schema effect and applied version in the selected database file.

The reviewer closed the findings on the final revision and confirmed that the local check commands, independent lint and format controls, README and CI obligations are verifiable. OpenSpec 2.2.0 passed `openspec validate deliver-greenfield-library-profile --strict` and `openspec validate --all --strict` (6/6). The adopted checker at `ae3e46f` returned 0 for `7073264 → 75b307c` with the three previously recorded complexity warnings. The requested decision authorizes implementation of this amendment. The resulting standalone library returns for independent implementation review and maintainer acceptance before shelf transfer.

On 2026-12-02 the maintainer approved the amendment at `75b307c55c48d73109cfedc396fc13ff1cad43c3` in PR 6. The updated library requires independent implementation review and maintainer acceptance before shelf transfer.
