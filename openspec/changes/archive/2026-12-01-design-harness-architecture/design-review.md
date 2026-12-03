# Independent design review

**Ready for the maintainer's decision, 2026-12-01.** A reviewer independent of the author compared the change against the accepted Constitution and both ADRs. The final [reviewed planning revision](https://github.com/alta7700/architecture-harness/tree/475ae18ef4af2841b6dd1310adeeb3f63f7e3137/openspec/changes/design-harness-architecture) is `475ae18ef4af2841b6dd1310adeeb3f63f7e3137`. All findings below were closed. Approval of Phase 3 Apply remains with the maintainer.

| Obligations for this decision | Reviewed Git object |
| --- | --- |
| [Scope and phase boundary](proposal.md) | blob `92596813f463a3ea743cd167c37d8757424ffadf` |
| [D1–D5, CLI, project bindings, adapters, reference profile and change lifecycle](design.md) | blob `9afa62f73a901f09a3db766531513c505241f0e4` |
| [Policy](specs/project-policy-resolution/spec.md), [verification](specs/architecture-verification/spec.md) and [change assurance](specs/change-assurance/spec.md), eight requirements and 22 scenarios | tree `9d7b2fb1c5468b7591ded2176aa3fd3b4ebb0a58` |
| [Phase 3 deliverables and independent walkthrough](tasks.md) | blob `14036657945caa052445877d5e02154906cf9b04` |

## Counterexamples and corrections

| Reviewer's case | Resolution in the submitted design |
| --- | --- |
| A feature drops a required checker and the old policy still passes. In a new repository the candidate could also nominate its own first baseline. | First adoption requires a reviewed onboarding revision and a separate maintainer decision. An unapproved policy change blocks the candidate even with complete green results under the old policy. |
| A receipt appears after implementation, or a feature adds a promise outside all existing approval selectors. | Review the complete affected scope and the recorded pre-Apply checkpoint. A late decision cannot qualify earlier implementation. A missing original chain after a history rewrite makes verification incomplete. |
| A legitimate scope extension follows work already authorized under the first decision. | A second checkpoint can retain that work and must precede implementation of the added guarantee. The second review tested both orders and the case where a reviewer cannot establish the boundary. |
| An approved API transition could hide a second compatibility break or an outstanding caller. | Compare the whole baseline, preserve all findings, verify the named transition and its support obligations, and close only the covered difference. |

The reviewer independently ran strict validation of the named change and the workspace and checked the Git diff for whitespace errors. At submission all eight execution tasks are open.

## Integration evidence

In a disposable copy using OpenSpec 2.2.0, the author configured one design rule and separate Apply and Archive guidance entries. The three named `openspec instructions` queries returned the matching `rules` or `operationGuidance` entry. After marking the synthetic tasks complete, direct native Archive exited 0 without any approval, conformance or model sync record. That observation supports the choice of a separate Harness gate and CI check. The proposed Harness CLI, adapters and gates have expected outcomes in this design. Their execution belongs to the later implementation phases.

## Maintainer decision

On 2026-12-01 the maintainer explicitly approved [PR #4 at 40dab50](https://github.com/alta7700/architecture-harness/commit/40dab509a9da72943262596730d7fb7c35afd27a) and authorized Phase 3 Apply. The decision covers D1–D5, the three capability deltas and the eight Phase 3 delivery tasks at the Git objects listed above. The only addition since the independently reviewed planning revision was this review record. This decision is the pre-Apply checkpoint. Phase 3 delivery goes back to the maintainer after independent conformance review.
