# Decisions

On 2026-12-04 the maintainer delegated the decisions for these first-run improvements and the synthetic trial. The maintainer asked the team to continue the existing design, independent review, verification and archive method without separately requesting personal approvals. This record identifies the agent as the decision maker under that limited delegation.

The independent reviewer `startup_review` examined the proposal, three requirements, five scenarios and seven tasks at `74db6071ed783d2e77aa9f85ce9d9db10b2e5379` against `8ada84cc1ef90d4045995eb0064dc386efdf6fe7`. The reviewer confirmed that the accepted runner needs a real persistent command, and that both legitimate writers must have meaningful probe grants to distinguish an actual violation from incomplete transaction evidence. The two-command baseline meets these conditions. Another agent must start from a brief before using the retained replay. The reviewer cleared the design for Apply and the workshop brief at `8e3846dc597645827268e12bb31fd26015b04f90` for its baseline only.

The coordinating agent approved those two exact revisions under the delegation. A read immediately following an unknown commit can still miss a pending write. The desk retains uncertainty in that case. The first workshop feature has a separate design checkpoint.
