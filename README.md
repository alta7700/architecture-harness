# Architecture Harness

Architecture Harness helps a maintainer direct AI-assisted software development through architectural decisions. For each feature, the maintainer should be able to answer four questions in a short conversation. Which boundaries change? Who owns the data? Why choose this design? What evidence will show that the code follows it?

Starting with an idea and an empty Git repository? The TypeScript starter supports a React application, a public Astro storefront, or both. [Start a new project](profiles/greenfield/start/README.md).

For the [accepted Python lending example](docs/adr/0007-python-lending-qualification.md), follow the [service history](examples/python-library-history/README.md) or [reproduce the local Git CI checks](profiles/python/integrated/README.md). The [Python and Node review guide](profiles/python/evidence/qualification.md) records the tested scope. This opt-in profile has no published release.

For a TypeScript project using a remote Docker engine, [install the accepted 0.4.3 pair and verify the baseline](profiles/greenfield/transitions/remote-baseline.md).

For an existing mixed Astro/React project on Harness 0.2.1, [prepare a project-root upgrade to 0.3.1](profiles/greenfield/upgrade/README.md).

The maintainer has [accepted the Research results and set the scope for a Constitution proposal](docs/adr/0002-research-acceptance.md). The [research evidence](docs/research/phase-1/README.md) and [archived change](openspec/changes/archive/2026-12-01-research-engineering-harness/proposal.md) preserve the findings and their protocol.

The maintainer accepted Constitution revision 1. Start with the [constitution guide](docs/constitution/README.md), then inspect the [rule catalog](docs/constitution/rules.json) and the [worked approval and conformance review](docs/constitution/examples/receipt-review.md). The [canonical specification](openspec/specs/project-constitution/spec.md) records the obligations. The [acceptance record](openspec/changes/archive/2026-12-01-define-project-constitution/verification.md) identifies the reviewed revision and the evidence.

The maintainer accepted the [Phase 3 architecture](docs/architecture/README.md). It connects project policy to the CLI, analyzer evidence and a versioned approval. The [worked receipt change](docs/architecture/lifecycle.md) includes a reproducible Git and OpenSpec walkthrough.

## How one feature should move through the system

1. The coding agent and maintainer agree on the functional specification in OpenSpec. The agent consults the project's architecture constitution and describes the feature's architectural delta in the same change.
2. An independent reviewer challenges the design. The agent brings the maintainer the alternatives, trade-offs and unresolved risks. Manual Approval binds the maintainer's decision to this revision of the design. A material revision goes back for approval before Apply.
3. After Apply, executable checks inspect imports, contracts and budgets. An independent reviewer compares the implementation with the approved design, including semantic shortcuts that can pass a static check.
4. Once the evidence supports acceptance, the agent updates the architecture model and decision history before the change is archived. The next feature starts from that updated model.

For example, consider a synthetic project with a domain module and a storage adapter. An import from the domain into the adapter is a boundary violation that a program can detect. Business logic duplicated across two adapters can pass that check. The reviewer must explain where the rule belongs and point to both implementations.

## First product target

The Harness itself will be a TypeScript CLI distributed through npm. The first reference profile is a TypeScript backend with a React frontend, starting with new projects. The core will run architectural checks directly in CI. OpenSpec is the first official integration and owns the change lifecycle. Contributors can use different coding agents with the same policies and checks.

## Start here

- For the current milestone, its exit conditions and the path to the first working profile, read the [roadmap](ROADMAP.md).
- For decisions that future changes should preserve, read the [bootstrap decision record](docs/adr/0001-bootstrap-direction.md).
- For public contributions, review and approval rules, read [AGENTS.md](AGENTS.md).
- For the questions that motivated the proposal and the evidence expected for each one, read the [first change brief](docs/research/first-change-brief.md) and [criteria A01–A16](docs/research/criteria.md).

## Reproduce the bootstrap

This checkout uses OpenSpec **2.2.0**, the `spec-driven` schema and project-scoped Codex skills. The standalone CLI runs without Node.js. Install the matching binary from the [official release](https://github.com/Fission-AI/OpenSpec/releases/tag/v2.2.0), or use `npm install -g @fission-ai/openspec@2.2.0` with Node.js 22.20.0 or newer. From a checkout of this branch, run

```sh
openspec --version
openspec validate --all --strict
```

To reproduce the original active change and its named validation, use the [bootstrap revision](https://github.com/alta7700/architecture-harness/tree/572aec892ad329eeb92c58150f5d71ea2314b4ff). For a fresh project, the setup commands that produced this workspace were

```sh
openspec init --scope project --tools codex --profile core --language English --no-animation
openspec new change research-engineering-harness --schema spec-driven
```

Architecture Harness is published under the [MIT License](LICENSE).

## Running the core check

[Check two committed revisions, reproduce package validation and inspect the CI evidence](docs/architecture/core-check.md).

## Try the greenfield TypeScript profile

Start the [reference library](examples/library/README.md#start-the-application) to accept a copy, inspect a shelf and move it. To see how Harness verifies a real feature from approval through archive, [replay the accepted library change from a fresh directory](profiles/greenfield/library-replay.md). The [profile guide](profiles/greenfield/README.md) covers discovery, project bindings and installed checks.
