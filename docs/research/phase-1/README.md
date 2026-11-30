# Architecture Harness research

Start with the [accepted decisions](../../adr/0002-research-acceptance.md) and the [research decision brief](decision-brief.md). The [independent review](review.md) records the verdict for each finding. The [blinded comparison](comparison/observations.md) includes the clean control, five mutations, checker outputs and participant measurements.

The maintainer authorized Research on a separate branch after the [bootstrap proposal](https://github.com/alta7700/architecture-harness/blob/572aec892ad329eeb92c58150f5d71ea2314b4ff/openspec/changes/research-engineering-harness/proposal.md). Each criterion had a distinct investigator. A coordinating reviewer checked primary evidence and reran feasible probes. A separate synthesis agent used those verdicts to prepare the brief. The agents shared the same platform. Independent roles in this study provide separation of work, while control of credentials remains a separate product concern.

| Research area | Findings |
| --- | --- |
| Governance and workflow | [A01 Agent neutrality](findings/A01.md), [A02 Project constitution](findings/A02.md), [A04 Design gate](findings/A04.md), [A09 Human interface](findings/A09.md), [A13 Architecture sync](findings/A13.md) |
| Checks and conformance | [A05 Boundaries](findings/A05.md), [A06 Budgets](findings/A06.md), [A08 Conformance](findings/A08.md), [A12 CI integrity](findings/A12.md) |
| Reference profile and evaluation | [A10 Profiles](findings/A10.md), [A11 Contract generation](findings/A11.md), [A16 Evaluation](findings/A16.md) |
| Later adoption and deployment | [A03 Brownfield discovery](findings/A03.md), [A07 Ratchet](findings/A07.md), [A14 Distributed systems](findings/A14.md), [A15 Delivery and recovery](findings/A15.md) |

Each investigator's report identifies the candidate revision, license, method, results and limits. [Additional screened candidates](leads.md) record source-level alternatives. The [research criteria](../criteria.md) define the questions and thresholds considered in these reports.
