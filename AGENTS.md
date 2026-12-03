# Working on Architecture Harness

Read the [roadmap](ROADMAP.md) and [decision record](docs/adr/0001-bootstrap-direction.md) before changing scope. Keep durable decisions and evidence in the repository so the next contributor can work from the checkout. Use English for public documentation, specifications, skills, PRs and code comments. Discuss approvals with the maintainer in Russian. Use public or synthetic examples.

## Before making a change

- Challenge a proposal when the evidence points elsewhere. Explain the concrete failure, a viable alternative and its trade-offs. Distinguish observed facts from assumptions. Record the decision and what could justify revisiting it.
- Use a separate branch and pull request. After bootstrap, give each phase its own OpenSpec change with verifiable acceptance criteria. The first change is the Research proposal prepared during bootstrap.
- During Phase 0, prepare the research plan and validate its structure. Research execution starts only after the maintainer separately approves the plan. Product implementation follows Constitution and Architecture.

## Design and verification

- Under Manual Approval, obtain independent design review and explicit maintainer approval for every feature before Apply. Identify the design revision being approved. Reopen review and approval if a material change alters boundaries, contracts, ownership, assumptions or architectural risk. Only the maintainer may enable Selective Approval in the future.
- The implementing agent may inspect, propose, run checks, report failures and fix violations. Changes to policy, thresholds, required checks and exceptions need an explicit maintainer decision. An agent may propose an exception with its reason and scope. Authority to approve it belongs to the maintainer.
- Use compilers, analyzers, contract checks and repeatable fixtures for mechanically verifiable properties. Record the command, version and result. Treat a missing required check as incomplete verification. Give the independent reviewer the actual diff, agreed design and evidence so they can challenge conformance and examine semantic risks.
- After acceptance, sync the architecture model and record the reason for changed decisions. In the PR, give the maintainer a short account of impact, alternatives and decisions needed. Link detailed evidence for the reviewer.

## Public contributions

Keep examples, fixtures and evidence publishable, including command output and PR text. Inspect generated files before staging. Respect upstream licenses and attribute material where required. During Research, apply the independent investigator, reviewer and synthesis roles in the [research criteria](docs/research/criteria.md).
