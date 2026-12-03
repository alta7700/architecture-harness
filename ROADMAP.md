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

## Queued follow-up · Choosing interactions between modules

After the maintainer explicitly accepts the current transfer-design task, prepare a separate design proposal and present it for review before implementation. For a feature crossing owners, the designing agent should recommend the call pattern, transaction boundaries and recovery from partial success. Justify the choice using response timing, tolerable intermediate states and the business feasibility of compensation. Cover synchronous calls with compensation where needed, asynchronous delivery with eventual consistency, and two-phase commit when a single commit outcome is essential, compensation is unacceptable and participants support prepare and recovery of the coordinator decision. Waiting for a response alone gives no cross-owner commit guarantee.

Use Orders and Warehouse as the worked case. Warehouse commits a reservation and returns its ID. Orders commits the order in its own transaction. After a confirmed order rollback, an idempotent release in a new Warehouse transaction frees that reservation. After lost commit acknowledgement, recover the order result by a durable attempt ID before deciding on release. Cover crashes between steps and retry after failed compensation. Acceptance must observe both a released reservation after confirmed rollback and a preserved reservation when recovery finds the committed order. Compare this with the existing Payments outbox and Orders handling of PaymentCaptured. The separate tool selection guide remains queued below.

## Queued follow-up · Project tool selection guide

- [ ] After the current Phase 5 reference amendment, prepare a separate guide to selecting project tools. For each documented tool, explain the project conditions that call for it. For each mandatory dependency, name the triggering choice, the companion capability and the conditions under which it is required. Distinguish an approved requirement from an example implementation. A developer should be able to answer both “Does my project need this tool?” and “What else must I install if I choose it?”
- The first approved dependency to document is a migration tool for each PostgreSQL or SQLite store the project uses. The library's PostgreSQL choice supplies an example. Bring any additional mandatory dependencies to the maintainer for decision. This guide has its own planning and review after the migration and code-quality checkpoint.

## After the greenfield reference works

Brownfield adoption starts with read-only discovery, a reviewed baseline of existing debt and a ratchet against new violations. Later profiles may cover Rust for justified specialist use and Python or Go for existing systems. External profile extensions, stronger separation of authority, distributed-system checks and delivery infrastructure each need their own evidence and design. A database or web interface for the Harness would require a demonstrated need. Sequence these items after validation.
