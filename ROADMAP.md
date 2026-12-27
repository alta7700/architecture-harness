# Roadmap

The roadmap records the order of decisions. Revisit the later milestones with the maintainer after Research. The first product validation targets a new project. Adoption in an existing codebase follows that validation.

| Phase | Deliverable | What lets the project move on |
| --- | --- | --- |
| 0 · Bootstrap | Public English repository foundation under MIT. An initialized OpenSpec workspace and an active proposal named `research-engineering-harness`. | The bootstrap PR contains the documents, a complete research plan, the exact OpenSpec version and successful validation evidence. The maintainer receives the PR for review. Starting Research requires separate approval of its plan. |
| 1 · Research | A source-backed comparison for each of A01–A16, independent reviews and a synthesis of transferable mechanisms, gaps and rejected options. | Reviewers verify coverage, evidence and limitations. The maintainer receives the decisions and trade-offs, reviews the synthesis and agrees the next scope. |
| 2 · Constitution | Versioned principles, enforceable requirements, configurable policies and exception authority. | Stable rule IDs, ownership, applicability, acceptance evidence and a process for changing policy are agreed. |
| 3 · Architecture | Design of the core, CLI, project configuration, reference profile, analyzer interfaces, OpenSpec integration and update path. | The design explains how checks work independently of the coding agent and OpenSpec, and how project rules survive updates. Independent review and maintainer approval precede implementation. |
| 4 · Core MVP | The smallest runnable check loop with executable boundaries, module budgets, repeatable evidence and local/CI entry points. | A known violation is caught, a valid change passes, and a reviewer can trace both results to the approved rule. Begin checking the Harness with its own capabilities as they become available. |
| 5 · First Profile | Greenfield onboarding, TypeScript backend + React, code-derived contracts and a single OpenSpec design-to-conformance cycle. | A new project can record its architecture, generate contracts, review and approve a feature, run checks, then sync the model. A useful early cut may use skills, configuration and executable checks before the full CLI distribution is ready. |
| 6 · Validation | Exercise the reference workflow on a new project and the Harness itself. Keep public evidence reproducible with synthetic fixtures. | The comparison records conformance, detection, false alarms, maintainer time and overhead. Use the results to prioritize the next release. |

## Phase 0 delivery checklist

- **Repository baseline** — README, MIT license, contributor instructions, this roadmap, the decision record, research criteria and the original change brief.
- **Review material** — the [Research change](openspec/changes/archive/2026-12-01-research-engineering-harness/proposal.md), [setup and validation commands](README.md#reproduce-the-bootstrap) and results in the bootstrap PR.
- **Handoff** — the [bootstrap PR](https://github.com/alta7700/architecture-harness/pull/1) has nine open execution tasks at its submitted revision. The maintainer authorized their execution on the separate Research branch.

## Phase 1 handoff

The maintainer [accepted the research and authorized the Constitution proposal](docs/adr/0002-research-acceptance.md). The [research record](docs/research/phase-1/README.md) links the findings and independent verdicts. Early greenfield tasks refine the workflow. The four-decision benchmark belongs to Validation and starts on the maintainer's maturity signal.

## Phase 2 handoff

On 2026-12-01 the maintainer accepted [Constitution revision 1 at 004fa2b](https://github.com/alta7700/architecture-harness/tree/004fa2bfc896b688b2ce3156256c447b9baaceb9/docs/constitution) after independent conformance review. The [archived verification](openspec/changes/archive/2026-12-01-define-project-constitution/verification.md) records the findings and corrections. Phase 3 translates those obligations into component boundaries, project bindings, analyzer contracts and a change workflow. A runnable core and a working reference profile follow in phases 4 and 5.

## Phase 3 handoff

The maintainer accepted [the architecture at b409d3e](https://github.com/alta7700/architecture-harness/commit/b409d3e4e3c1b5c529252fb953b853fffbb9a2ad) on 2026-12-01. The [acceptance and verification record](openspec/changes/archive/2026-12-01-design-harness-architecture/verification.md) identifies the implementation, evidence and model. Phase 4 brings the approved graph and budget loop into a directly callable CLI. The full project profile and lifecycle gates belong to Phase 5.

## Phase 4 handoff

The maintainer accepted Phase 4 and adopted the checker and Harness binding at [ae3e46f](https://github.com/alta7700/architecture-harness/commit/ae3e46f4549c3932143e165cf8f6b91f08b34aa9). The [decision](docs/adr/0003-core-check-adoption.md) and [archived verification](openspec/changes/archive/2026-12-01-implement-core-check-loop/verification.md) record the scope and evidence. Phase 5 starts with a separately reviewed OpenSpec proposal for the first new TypeScript backend and React project. Its exit condition is one feature that goes from a reviewed design and maintainer approval through implementation, ownership and contract checks, independent conformance review and model sync.

## Phase 5 handoff

On 2026-12-04 the maintainer accepted Phase 5 at Harness revision `154256c` in PR 6. The TypeScript/React profile and runnable library completed one approved change through ownership checks, public contract verification, independent review, model sync and archive. The comparative benchmark starts on the maintainer's maturity signal. [Decision](docs/adr/0005-greenfield-profile-acceptance.md) · [Archived review](openspec/changes/archive/2026-12-04-deliver-greenfield-library-profile/phase-review.md) · [Canonical profile](openspec/specs/greenfield-typescript-profile/spec.md) · [Replay from a clean directory](profiles/greenfield/library-replay.md)

## Accepted follow-up · Choosing interactions between modules

The maintainer accepted the [interaction guide and checkout recovery example](docs/architecture/module-interactions.md) at `09d5583` on 2026-12-03. Future feature briefs explain response timing, the tolerable intermediate state, transaction owners and recovery. The [acceptance record](https://github.com/alta7700/architecture-harness/blob/5d0d3f684a6e9b61186ae86be0f549bd0f04f5f1/openspec/changes/guide-module-interactions/acceptance.md) links the reviewed obligations and verification.

## Project tool selection

The [startup guide](profiles/greenfield/start/README.md) links the [tool selection guide](profiles/greenfield/start/tools.md) and accepted cross-module interaction guidance. It distinguishes project preferences, profile compatibility and the approved per-store migration requirement.

## First real project readiness

The scoped preparation was accepted at `f21d506`. An independent consumer completed the route from an empty repository through a working baseline, approved settings, first feature, review, model sync and archive. Subsequent projects can begin with the [entry guide](profiles/greenfield/start/README.md). The [rehearsal and two negative CI controls](examples/workshop-history/README.md) remain reproducible. The comparative benchmark is a separate milestone for the maintainer to start when ready.

The maintainer accepted affected CI and configurable delivery at `249ada7` on 2026-12-05. A new consumer can start on dev and adopt either dev-to-prod promotion or selective releases through test. Its first real project chooses its own deployment adapter and environment permissions. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/c2b8670621574bfe826db4548d8d40b727b82304/openspec/changes/configure-greenfield-ci-delivery/acceptance.md) · [Delivery setup](profiles/greenfield/delivery/README.md)

## Accepted follow-up · Public Astro storefront

On 2026-12-07 the maintainer accepted the optional Astro profile at `3889bcc` in PR 11. Projects can serve a prerendered public catalog alone or alongside React, generate a Hey API client from the backend’s registered routes, and verify both the real callers and the published site in CI. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/4dc8c2942db3686234246985af0890a8032898a0/openspec/changes/add-astro-storefront/acceptance.md) · [Harness model](docs/architecture/README.md#public-astro-storefront) · [Canonical specification](openspec/specs/astro-storefront/spec.md)

## Accepted follow-up · PostgreSQL schema transitions

On 2026-12-10 the maintainer accepted Harness 0.3.0 at `6bdb2cb` in PR 13. A project can add owned tables through one approved migration change and prove an atomic outcome across explicitly bound owners in one PostgreSQL database. The installed checker verifies the old and new schemas and the evidence for adopting the next baseline. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/37c4b0e6805055861755773d8cbbab34da11c59c/openspec/changes/verify-postgres-schema-transitions/acceptance.md) · [Harness model](docs/architecture/README.md#postgresql-schema-transitions) · [Canonical specification](openspec/specs/postgres-schema-transitions/spec.md)

## Accepted follow-up · Scoped reads and attempt recovery

On 2026-12-11 the maintainer accepted Harness 0.3.2 at `b3f2a39` in PR 15. UOW-01 now qualifies Catalog reads in an order transaction and recovery of a previously committed attempt after a conflict on its key. Each application reviews adoption of the package and its own bindings. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/8635791339fdf584d4998ec5bfe32c39cac5f22a/openspec/changes/qualify-uow-read-ports-and-attempt-recovery/acceptance.md) · [Harness model](docs/architecture/README.md#postgresql-schema-transitions)

## Accepted follow-up · Database-generated order receipts

On 2026-12-13 the maintainer accepted Harness 0.3.3 at `799251c` in PR 16. UOW-01 verifies a generated receipt against the order committed for the caller's attempt, including a retry after another order has committed. [Maintainer decision](https://github.com/alta7700/architecture-harness/blob/0d6261989d14591e201aab020ffb10afa7541352/openspec/changes/bind-uow-receipts-to-persisted-orders/acceptance.md) · [Harness model](docs/architecture/README.md#postgresql-schema-transitions)

## Composite order references

Harness 0.3.4 qualifies the saved order through an active composite foreign key. The package was accepted under the maintainer's scoped authorization on 2026-12-13 after independent review and a PostgreSQL 18.7 rehearsal from a separate project. [Release decision](https://github.com/alta7700/architecture-harness/blob/353067e/openspec/changes/qualify-composite-receipt-foreign-keys/acceptance.md) · [Package pins](profiles/greenfield/transitions/composite-receipt-release.json)

## Review of independently captured transaction evidence

Harness 0.3.5 passed independent review and a full local and hosted lifecycle under the maintainer’s scoped authorization. Readiness, archive and target adoption now accept independently verified receipts for the same obligations across runs. [Release decision](https://github.com/alta7700/architecture-harness/blob/96bc6e87069c156e7ed483d22e1d14de5eab6e86/openspec/changes/compare-reviewed-transaction-runs/acceptance.md) · [Package pins](profiles/greenfield/transitions/readiness-release.json)

## React admin navigation

Harness 0.4.0 qualified optional React Router verification on 2026-12-14. The same kit verifies a standalone admin and a separately built admin alongside Astro. The first release covers finite literal pages in a single mounted BrowserRouter. [Architecture model](docs/architecture/README.md#routed-react-admin) · [Qualification and independent review](openspec/changes/archive/2026-12-14-verify-react-admin-routes/implementation-review.md)

Harness 0.4.1 qualified guarded React routes and plain-text unknown pages on 2026-12-14. The compiler traces the mounted finite inventory through a sign-in screen and fragment page elements. Chromium verifies both the sign-in flow and the project’s declared 404 response. [Release decision](openspec/changes/archive/2026-12-14-qualify-guarded-react-navigation/acceptance.md) · [Hosted qualification](https://github.com/alta7700/architecture-harness/actions/runs/49303635593)

## Python lending profile

On 2026-12-27 the maintainer's delegated representative accepted the [Python qualification](docs/adr/0007-python-lending-qualification.md) at executable candidate `b0bf2d5` and reviewed package `49aab2c`. The [service history](examples/python-library-history/README.md) covers lending, active loans and a separately reviewed return. The [reproduction guide](profiles/python/evidence/qualification.md) covers local Git CI on macOS arm64 and two installed Node 0.4.2 comparisons. Release, adoption by another service and additional language adapters require separate decisions.

## Remote TypeScript baseline

On 2026-12-27 the maintainer accepted Harness 0.4.3 at `5629205`. The [operator guide](profiles/greenfield/transitions/remote-baseline.md) uses kit `89f7ba6` and producer `8b95d4e`. An independent operator verified a real project on the selected SSH engine. [Decision and evidence](docs/adr/0008-remote-typescript-baseline.md)

The separate `qualify-postgres-delivery-verifier` follow-up must verify the workflow identity, Git revisions, migration and schema receipts, joined checks and artifact provenance before enabling verified delivery for this PostgreSQL kit. The existing refusal remains in place.

## After the greenfield reference works

Brownfield adoption starts with read-only discovery, a reviewed baseline of existing debt and a ratchet against new violations. Later profiles may cover Rust for justified specialist use and Python or Go for existing systems. External profile extensions, stronger separation of authority, distributed-system checks and delivery infrastructure each need their own evidence and design. A database or web interface for the Harness would require a demonstrated need. Sequence these items after validation.
