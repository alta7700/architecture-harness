# Phase 5 acceptance review

The phase delivers an installable TypeScript profile, a runnable reference application, and one real feature taken through design approval, implementation, independent review, maintainer acceptance and archive. The feature and checker have their own acceptance decisions. The maintainer decides acceptance of the whole phase in PR 6.

| Phase obligations | Delivered result | Evidence |
| --- | --- | --- |
| 1.1–1.2 · Installation and discovery | Separate driver and tool archives, locked workspace resolution, backend and React discovery, reviewed project bindings and per-store migration checks. | [Workspace review](workspace-review.md), [package controls](checker-review.md), [real library onboarding](library-onboarding.md) |
| 1.3–1.7 · Reference architecture | Catalog owns books. Storage owns shelves and copies. Each module has its own scenarios and public routes. Application composition supplies explicit dependencies. Both owners can reuse the same PostgreSQL Unit of Work. The refusal, rollback and lost-acknowledgement controls exercise the real command. | [Application baseline review](baseline-review.md), [shared rule adoption](uow-onboarding-review.md), [regression map](../../../examples/library/test/README.md) |
| 1.8–1.9 · Operating the application | Versioned PostgreSQL migrations support first deployment and upgrades with existing inventory. Lint and format checks run independently. | [Migration and code quality review](baseline-review.md#versioned-migrations-and-code-quality-checkpoint), [developer guide](../../../examples/library/README.md) |
| 2.1–2.5 · Installed checker | Graph, ownership, transaction participation, API compatibility, and lifecycle gates operate on committed inputs. A known violation exits 1 and missing evidence exits 2. Real project settings and the move-specific adjustment have separate maintainer decisions. | [Checker acceptance at 7cf05a2](checker-review.md), [project adoption at c34633e](library-onboarding.md), [scoped binding approval](move-bindings-review.md) |
| 3.1–3.3 · Transfer | The selected physical copy moves once. A full destination or stale source preserves placement. Contending moves and intakes respect capacity. The React desk reconciles uncertain results with fresh reads. | [Approved design, five obligations and transfer verdict](transfer-review.md), [canonical requirements](../../../examples/library/openspec/specs/copy-placement/spec.md) |
| 3.4 · Archive and handoff | Separate commits record maintainer acceptance, the revised model, the gate locator and the native OpenSpec archive. A new clone reconstructs the chain using the accepted packages. | [Repeat the entire check](../../../profiles/greenfield/library-replay.md), [model](../../../examples/library/architecture/model.json), [archived change](../../../examples/library/openspec/changes/archive/2026-12-04-move-copy-between-shelves) |

## Independent histories

The Harness producer is `7cf05a25588643a894a562ae9a52cb348cf24f7f`. The two published SHA-256 values reproduced from a fresh producer checkout with Node 24.18.0 and npm 11.16.0. The independent library history is preserved in a complete 17-ref Git bundle with SHA-256 `06149fd648505877b921356a816122574061c92753aa191bd0d7fa7e8626a9c1`. Its archived tree `229b0d90340757544aae1468f7c5a7218b648fad` matches the Harness mirror.

| Library checkpoint | Standalone Git revision |
| --- | --- |
| Accepted intake and shelf baseline | `a617fd9b920a1b71bd33f2aeed3773142e9bf390` |
| Adopted project settings and feature-specific verification base | `d8b576c4f89610c43f9797ca6152305c1c8fa9b7` and `5ca9d219e522cbc4b6c8a512d53862a7374cefec` |
| Accepted transfer code, retained evidence, independent verdict | `72a246a44f429bc33df82f4626f8fcf923d23d02`, `55c725890172d770c48ed9a04dd72db9b2dba489`, `a0672a832c0e36b805238264a5e22fe8070ea84d` |
| Maintainer acceptance, synchronized model | `7844c925ae8bdb6338d5dd93764790777f8d1b94`, `0daa843d5cb3a98e0c30590a13f751367545a3b0` |
| Ready to archive, archived with four canonical requirements | `15a2f65585613a7c274a7b3717cfde7a0c1e6708`, `dee9f806b678cadf68465ccc08edc81aa3ab995a` |

## Fresh-directory checks

A fresh macOS clone passed the library's lint, format, contract generation check, build, migration and all 70 tests across seven suites, including PostgreSQL and Chromium. The profile migration suite passed 13 tests on PostgreSQL and SQLite. OpenSpec 2.2.0 validated the canonical specification. Its four requirements match the archived delta in full.

The installed runner returned 2 on the real acceptance commit before model sync, 0 with the active model locator, and 0 after archive. Both successful reports resolved the same five receipts and all 22 selectors. The two contract mutations each exited 1. The independent reviewer also reproduced the archive result on a separate database. The retained UI warning is cyclomatic complexity 13 against a warning threshold of 10 in the move form. The [review disposition](../../../examples/library/architecture/decisions/move-copy-between-shelves/verdict.json) records the affected outcome branches, browser evidence and when to revisit them.
