# Implementation authorization · add-python-library-profile

The maintainer authorized staged implementation of the Harness design at `deba49d439b592a3b0f430fac6e9869105495e49` against `1df40a3866d66108b397069d35350339a2fe2495` following [independent design review](design-review.md), preserved at `8c6c4da145a4bd53cd2d29a2d9c382cb8d88f0f5`. The review closed the findings on uncertain outcomes, reader isolation and pre-Apply authority. The sequence tests a working service before generalizing its checker and preserves the installed Node guarantees.

## Covered obligations

The following selectors refer to the exact files at the approved design commit, including their scenarios and referenced definitions.

| Scope | Versioned selectors |
| --- | --- |
| One Python service, lending boundaries and proposed public behavior | [Proposal](proposal.md), [design](design.md) decisions 1–3 and all nine requirements in the [Python delta](specs/greenfield-python-profile/spec.md) |
| Derived evidence, policy authority and compatible installation | Design decisions 4 and 6 and all three requirements in the [verification delta](specs/architecture-verification/spec.md) |
| Migration history, effects, transaction attribution, contention and recovery | Design decisions 3, 5 and 6 and all four requirements in the [PostgreSQL delta](specs/postgres-schema-transitions/spec.md) |
| Sequencing and limits | Design goals, risks and migration plan and [tasks](tasks.md) sections 1–7, including the feasibility stop at 2.1 |

Run each stage in a separate implementation session. Before advancing, obtain independent review of the actual diff, exact revision, tests and stage criteria. Resolve findings and repeat independent review on the corrected revision. Record the result of each stage.

## Remaining decisions

The reference project's initial brief requires its own independent review and maintainer decision before application code (1.1). Its adoption (5.6), return change approval and acceptance (6.1 and 6.6), and final Harness acceptance (7.2) remain separate. Reopen material changes or uncertain equivalence under APR-01. This authorization conveys no approval of future project settings, implementation results or release.
