# Research criteria

Use this protocol in Phase 1 after the maintainer approves the Research plan. IDs A01–A16 preserve the original acceptance criteria. The timing column incorporates the later decisions to start greenfield, require manual design approval and introduce technical separation of authority in stages. Research covers every row, including later capabilities.

## What to look for

| ID | Criterion and question | Evidence that would support the claim | Product timing |
| --- | --- | --- | --- |
| A01 | **Agent neutrality.** Can a second agent use the same policy and checks? | Two agent entry points run the same policy and fixture. Identify the adapter-specific parts and any model or service dependency. | Core |
| A02 | **Project constitution.** Can a project version and review its architecture policy? | Locate stable rule IDs, ownership, applicability, exceptions and their history. Show how a new project's onboarding conversation becomes a usable configuration. | Constitution and greenfield onboarding |
| A03 | **Brownfield discovery.** Can an agent recover actual contexts, dependencies, data ownership and unknowns? | Read-only discovery on a known fixture, file-level evidence and independent review. An incorrect critical data owner fails the probe. | Brownfield adoption follows greenfield |
| A04 | **Design gate.** Does every feature have an architectural delta reviewed and approved before Apply? | Trace a design revision to an independent review and maintainer approval. Revise the design materially and test whether the old approval is invalidated. | First workflow, Manual Approval by default |
| A05 | **Boundaries.** Can the tool enforce a public API, inward dependency direction and acyclic context dependencies? | Valid fixture passes. A forbidden import, internal cross-context import and cycle each produce an identifiable failure. | Core and first profile |
| A06 | **Budgets.** Which module-level coupling, fan-in/out or complexity measures are repeatable? | Record metric definition, units, scope, source, threshold and warning or error behavior. Mark unsupported measures and distinguish warnings from blockers. | Core, calibrated per project |
| A07 | **Ratchet.** Can a project prevent new violations alongside existing debt? | Remove two old findings and add a different one. The new finding still fails. Growing the approved baseline requires maintainer authorization. | Brownfield enforcement |
| A08 | **Conformance.** Can a reviewer detect a divergence from the specific approved design? | Seed an ownership or contract deviation after approval. Record the mechanical result and the independent review finding separately. A verified deviation stops acceptance. | Core and first workflow |
| A09 | **Human interface.** Can the maintainer decide from a concise architecture conversation? | Present the delta, alternatives and risks, record approval for an ordinary feature and measure maintainer minutes. Preserve detailed evidence for audit. | First workflow |
| A10 | **Profiles.** Can a backend and frontend share core rules and compose their checks? | Trace a TypeScript/React example through detection, project-specific rules and an update preserving those rules. Investigate developer-wide settings, conflicting overrides and later profiles. | Reference profile first, external extensions later |
| A11 | **Contract generation.** Can backend definitions, API schemas and typed clients stay consistent? | Follow one authoritative definition through OpenAPI and client generation. Test stale generated output and an incompatible change in CI. | First profile |
| A12 | **CI integrity and trust.** What happens when a checker is unavailable or the implementer changes the policy? | Remove a required checker and inspect the exit status. Trace who can approve an exception, change a threshold or attest a result. Distinguish instructions, policy-change detection and independently controlled enforcement. | Required checks first, technical separation later |
| A13 | **Architecture sync.** Does accepted work update the model and preserve prior decisions? | Follow an approved change from its design revision through conformance to the updated model and decision history at archive. | First workflow |
| A14 | **Distributed systems.** How are data ownership, event contracts and failure behavior governed? | Trace a public event and its owner. Examine delivery guarantees, outbox, idempotent consumption, compatibility and consistency where applicable. Explain when a synchronous contract is justified. | Later distributed-system support |
| A15 | **Delivery.** Can affected services evolve and recover independently? | Inspect affected-service CI, independent deploy, backward-compatible migrations, rollback assumptions and evidence of a tested backup restore. | Later delivery capabilities |
| A16 | **Evaluation.** What does a candidate improve over an ordinary coding agent? | Compare isolated runs on identical inputs. Record detected and missed findings, false alarms, evidence quality, owner time, elapsed time and cost. | Research method and later validation |

## How to collect and review evidence

1. Assign one investigator per criterion. Each works against a pinned public revision and records the mechanism, exact source paths, tests and license. For a tool that can be run on a small public or synthetic fixture, include version, inputs, command and observed outcome. A documented claim, a source inspection and a reproduced result have different evidentiary value.
2. Identify each finding by criterion ID, candidate and revision. Record the claim, evidence type, source and test links, observed behavior, license, maturity, maintenance and limitations. Recommend adopting an idea, integrating a tool, deferring it or rejecting it, and give the reason. Record gaps, conflicts and unavailable evidence explicitly.
3. Give an independent reviewer the criterion, source and fixture evidence. They check coverage, reproduce material claims where feasible, look for counterexamples and record corrections or disagreements. Each finding retains its author, reviewer, verdict and evidence links. An author cannot sign off their own finding.
4. A separate synthesis agent reconciles reviewed findings across criteria, preserves unresolved disagreement and proposes a direction for Constitution. Commit the evidence, reviews and synthesis to the repository. Give the maintainer a short decision brief with alternatives and consequences.

## Comparison protocol

For a comparison, use the same fixture revision, task, agent conditions and constraints in isolated runs. Include an ordinary coding agent with the same project instructions as a baseline. Use a clean control and five known violations, for example a dependency cycle, an import of another module's internals, a domain-to-infrastructure dependency, an unauthorized data write and a change to an approved public contract. Keep the expected results with the evaluator. Separate tool failures from missed defects.

For the workflow experiment, record whether all five violations are found, which ones are found mechanically, and whether the clean control passes. Check discovery against known ownership, ask for a reasoned design with alternatives, and seed a post-Apply deviation. Examine agent portability. Unresolved critical design or ownership errors and missed critical violations disqualify a candidate from satisfying the corresponding mandatory criterion. A narrow analyzer can still provide evidence for the capability it covers.

Among comparable workflows, measure false alarms, elapsed time, token or monetary cost and maintainer attention. The proposed trial targets for an ordinary feature are **at most ten minutes of maintainer participation** and **an upper limit on elapsed-time overhead in the 25–30% range**. Record the chosen trial limit, baseline time and actual values. An inconclusive result or a gap is an acceptable research conclusion.

## Starting leads

These are leads from planning. Verify revision, source, license, maturity and actual behavior during Research. An issue may establish demand or describe a design. A claim of implementation requires separate evidence.

- Investigate the proposed executable-rule workflow and its relationship to the OpenSpec lifecycle. [OpenSpec issue 1430](https://github.com/Fission-AI/OpenSpec/issues/1430)
- Inspect how existing harnesses describe lifecycle responsibilities, fitness functions and acceptance evidence. [Harness Engineering Kit](https://github.com/8425334/harness-engineering-kit) · [GABBE](https://github.com/andreibesleaga/GABBE) · [Agentic Engineering Harness](https://github.com/JamesMorales04/agentic-engineering-harness)
- Compare graph analysis, module metrics and TypeScript boundary enforcement. [Archlint](https://github.com/muhammetsafak/archlint) · [CodeLore](https://github.com/emrecdr/codelore) · [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) · [AST Metrics](https://github.com/ast-metrics/ast-metrics)
