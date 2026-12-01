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
