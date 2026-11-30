# What the first Harness should prove

The strongest reason to trial a replaceable import checker is repeatability. In a blind review of six synthetic snapshots, the ordinary coding agent and the checker-assisted agent each caught all five defects and accepted the clean change. The checker independently identified three import violations. It passed both an unauthorized data write and a renamed public response field. Both agents used the same model on a shared host. This trial leaves the cost of a whole feature, maintainer attention and portability to another model open. [A08 and A16 verdicts](review.md) · [Trial results](comparison/observations.md)

## Proposed Constitution scope

| What the maintainer needs | Recommendation and limits of the evidence |
| --- | --- |
| Know who owns a rule and who may relax it | Give each mandatory rule an owner, scope and evidence requirement. Keep exceptions tied to a maintainer decision. A project override removed ownership provisions, ordinary config precedence could weaken a rule, and local checks could detect a changed threshold. Independent credentials and hosted enforcement remain later work. [A02, A10 and A12 verdicts](review.md) |
| Know exactly what was approved and delivered | Keep the short conversation and approval of every feature. Record the reviewed design revision, the maintainer's choice and its rationale. A material edit invalidated a content-bound receipt. A validator accepted identical alternatives, and native archive left a model untouched. Have the conformance reviewer trace material changes into the model before archive. Two adapters ran the same CLI checks, which supports keeping checks directly callable alongside OpenSpec. [A01, A04, A09 and A13 verdicts](review.md) |
| Distinguish a broken boundary from a maintenance warning | Block forbidden imports and context cycles. Mark verification incomplete when a required checker is missing. One context cycle needed an aggregate rule, and one reporter emitted an error with exit zero. Calibrate module budgets against project data. Retain independent review for ownership and duplicated logic that pass graph checks. [A05, A06, A08 and A12 verdicts](review.md) |

For the greenfield TypeScript/React profile, trial a backend-owned contract, regeneration checks and a known consumer. The stale client compiled until regenerated. Comparing public schemas and running the caller expose different failure modes. Compatible project overrides survived a profile update in one fixture. Leave adapter selection and third-party extensions open until the profile has exercised those paths. Measure the ten-minute attention target and whole-feature overhead on actual approval conversations. [A09, A10, A11 and A16 verdicts](review.md) · [Other candidates screened](leads.md)

Defer brownfield and distributed delivery controls. Moving an ORM declaration reversed inferred ownership while the writer stayed put. Tracking individual debt findings caught a replacement that a falling count would conceal. Local replay and restore tests establish narrow mechanisms. Broker failover and production recovery still need trials in their deployment environments. [A03, A07, A14 and A15 verdicts](review.md)

## Decisions for the maintainer

The maintainer resolved these questions after reviewing the study. The [accepted decision record](../../adr/0002-research-acceptance.md) gives the greenfield ownership rule, exception scope and pilot conditions. The questions below preserve the original alternatives.

- For a feature that changes data ownership, should acceptance always include an executable example of an unauthorized write, or may a reviewer establish conformance from the approved design and changed code? A required example gives later reviewers a regression test. Source review can cover a new storage boundary before an integration fixture exists. [A05 and A08 verdicts](review.md)
- When the maintainer approves an exception, should it expire at the end of one change by default, or may it last until a named condition is met? The latter avoids repeated approvals but requires a way to notice when the condition changes. Local configuration precedence cannot settle that policy. [A02, A07 and A12 verdicts](review.md)
