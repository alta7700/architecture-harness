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
