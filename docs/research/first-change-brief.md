# First OpenSpec change brief

**Change ID** · `research-engineering-harness`

**State** · The [archived proposal](../../openspec/changes/archive/2026-12-01-research-engineering-harness/proposal.md) and [completed tasks](../../openspec/changes/archive/2026-12-01-research-engineering-harness/tasks.md) preserve the execution record. The original brief follows.

## Why

Before writing a constitution or choosing analyzer interfaces, we need to know which architectural controls already have working implementations, what their evidence proves and where independent judgment is still necessary. A list of similar projects cannot answer those questions.

## Proposed change

Specify a reproducible research process covering [A01–A16](criteria.md). The change should define investigator assignments, evidence records, independent review, synthesis and a short decision brief for the maintainer. Its subject is the research process. It introduces no product runtime, analyzer integration or deployment requirement.

## Requirements and acceptance scenarios to translate

| Requirement | Scenario a reviewer can evaluate |
| --- | --- |
| Criterion coverage | Given the 16 IDs, when the research plan is inspected, each ID has a question, an investigator assignment or role, expected evidence and a review path. A criterion with no suitable upstream implementation still gets a documented gap. |
| Evidence provenance | Given a claimed capability, when a reviewer follows its evidence, they can identify the revision, source path or test, license, method, result and limitations. A README claim alone is labeled unverified. |
| Independent review | Given a finding, when it is marked reviewed, the reviewer is distinct from its investigator and has inspected the underlying evidence. Record the verdict, unresolved disagreement and any correction. |
| Comparable evaluation | Given two workflow candidates, when results are compared, the fixture, task and baseline are identifiable. Record clean-control behavior, misses, false alarms, deterministic and semantic findings, time and cost. Document any condition that prevents comparison. |
| Synthesis and decision | Given reviewed findings, when the synthesis is delivered, each recommendation cites criterion IDs, evidence and reviewer verdicts. The maintainer can see alternatives, rejected approaches, scope implications and open decisions. |
| Phase transition | Given a validated proposal in the bootstrap PR, Research tasks stay open. Execution starts after explicit maintainer approval of the Research plan. Research outputs feed a later Constitution change. |

## Tasks for Phase 1

Keep these tasks unchecked in the active change created in Phase 0.

- [ ] Assign one investigator per criterion and establish the comparison baseline and fixtures.
- [ ] Inspect candidates and record evidence, maturity, license, limitations and a reasoned disposition for A01–A16.
- [ ] Collect independent reviews, resolve correctable findings and record disagreements.
- [ ] Have a separate agent synthesize findings, cross-check coverage and prepare a short decision brief.
- [ ] Present the proposed implications for Constitution and the roadmap to the maintainer.

## What the bootstrap reviewer should see

The official OpenSpec workspace recognizes one first Research change. Its proposal explains the problem and scope. Its requirements express observable research behavior. Its design explains evidence and role independence. Its tasks describe future research. All required artifacts follow the installed schema, the change passes validation, and no document reports a research result in advance. The PR contains the exact OpenSpec version and repeatable validation commands.
