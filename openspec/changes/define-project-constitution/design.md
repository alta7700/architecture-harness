# Design

## Context

The [accepted decisions](https://github.com/alta7700/architecture-harness/blob/3d715eec87c8e6e8310189fe857465676eb08b9c/docs/adr/0002-research-acceptance.md) settle who may approve an exception, which changes require renewed approval and how the first profile treats write ownership. The [Research verdicts](https://github.com/alta7700/architecture-harness/blob/edc88d1c1e5c94d8e367c66d00a791f24c678f77/docs/research/phase-1/review.md) explain the evidence limits. In particular, a green import graph can coexist with a foreign write. A policy author and an independent reviewer need to reach the same verdict on that case.

## Goals / Non-Goals

Phase 2 will produce a small versioned rule catalog, a maintainer guide and worked cases. Acceptance means a reviewer can apply the written policy to each case and trace the decision to evidence. Phase 3 owns configuration loading, analyzer interfaces, versioning of integrations and OpenSpec hooks. Later phases will implement and exercise the checks.

## Decisions

1. **Keep one authoritative rule catalog.** For review, propose `docs/constitution/rules.json` with a catalog revision and stable, unique rule IDs. Each entry describes its owner, scope, obligation, evidence and consequence. Where a rule is conditional, record the condition. JSON can be parsed without adding a product dependency. A short Markdown guide will cite rule IDs and explain how a maintainer applies them. Two parallel normative tables would allow a threshold or obligation to drift between copies. The Phase 2 file is a repository artifact. Its use as a runtime configuration contract would need a later design.
2. **Separate a rule's authority from the data it governs.** In a worked project binding, Catalog owns price data, the project adopts a versioned boundary rule, and the maintainer controls amendments and exceptions. Include one initial project-approved limit and one warning budget with scope, metric, unit and evidence. To promote that warning, record both calibration on actual project changes and the maintainer's explicit approval. It retains its warning status while either is missing. The maintainer may select stricter standards for the project. A lower-level setting cannot silently waive mandatory policy.
3. **Describe evidence by the verdict it supports.** Include a legal owner write, a customer of the owner's public API, a direct foreign write and a helper whose target is unknown. Show allowed dependencies and forbidden edges, and include a semantic violation that passes graph checks. Each case names its rule IDs, inputs, available evidence, expected verdict and who acts next. A future adapter may implement these checks in different ways. A missing result or an exit code from a reporter that merely serialized its output cannot establish a pass.
4. **Approve the affected commitments.** In a receipt example, Loans owns the receipt, checkout reads the title through Catalog's public operation, and the response guarantees a receipt ID. Map each applicable obligation to the relevant design or contract section and version. Record the reviewer's verdict, the maintainer's decision and the rationale. A whole-repository hash alone cannot tell a reviewer whether an unrelated edit changed an obligation. Include an editorial diff, a material contract edit and an ambiguous edit. Trace an accepted boundary change through conformance review and the updated model.
5. **Keep examples small and decisions in Git.** Use public or synthetic cases. The maintainer receives the boundary, alternatives, consequences and the decision needed, with links to the full record. Known questions belong in the brief, later discoveries in review. The early workflow has no compulsory post-brief exercise. The separate four-decision benchmark remains deferred until the maintainer signals readiness.

## Risks / Trade-offs

- **A policy document can imply a stronger guarantee than the check provides.** Label examples as expected outcomes. Record the CI boundary and the shared-role assumption. Distinct PostgreSQL credentials and deployed enforcement remain outside the first-profile requirement.
- **Numeric examples can become accidental defaults.** Label fixture thresholds as examples. An independent reviewer can close an ordinary warning with reasons. Only a maintainer-approved hard limit blocks on the numeric threshold.
- **An exception can outlive the change that justified it.** Keep the approved rule, scope, duration and decision visible in Git. Require correction of foreign writes in new projects. Defer migration and extension procedures until a real case exists.

## Review boundary

The requested decision is approval to produce these Phase 2 artifacts and verify them against the [scenarios](specs/project-constitution/spec.md). This proposal does not authorize an analyzer installation, CI rollout, profile implementation or benchmark run. Record explicit approval against the submitted design and specification revision before starting the [tasks](tasks.md).
