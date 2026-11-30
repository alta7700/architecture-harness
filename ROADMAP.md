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
- **Review material** — the [Research change](openspec/changes/research-engineering-harness/proposal.md), [setup and validation commands](README.md#reproduce-the-bootstrap) and results in the bootstrap PR.
- **Handoff** — the [bootstrap PR](https://github.com/alta7700/architecture-harness/pull/1) has nine open execution tasks at its submitted revision. The maintainer authorized their execution on the separate Research branch.

## Phase 1 handoff

The [research record](docs/research/phase-1/README.md) links the criterion findings, independent verdicts and the maintainer's decision brief. The evidence supports keeping mandatory boundaries separate from calibrated warning budgets, binding approval to a reviewed revision and testing model sync explicitly. Constitution scope and any change to the phase order remain for maintainer review. The greenfield pilot will need to measure owner attention and whole-feature overhead on actual decisions.

## After the greenfield reference works

Brownfield adoption starts with read-only discovery, a reviewed baseline of existing debt and a ratchet against new violations. Later profiles may cover Rust for justified specialist use and Python or Go for existing systems. External profile extensions, stronger separation of authority, distributed-system checks and delivery infrastructure each need their own evidence and design. A database or web interface for the Harness would require a demonstrated need. Sequence these items after validation.
