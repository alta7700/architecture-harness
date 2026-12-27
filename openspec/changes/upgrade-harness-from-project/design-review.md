# Independent design review

The independent reviewer recommends maintainer approval of design `bc21bf8c2a57f2f06caf7b3e699eaa6c978e45ec` against base `0095f7a54e153a076cb896b598412d0f7ca22893`. No blocking design findings remain. The review covered the proposal, UPG-01 through UPG-03, the capability scenarios and the implementation tasks. [Reviewed design](https://github.com/alta7700/architecture-harness/blob/bc21bf8c2a57f2f06caf7b3e699eaa6c978e45ec/openspec/changes/upgrade-harness-from-project/design.md)

| Finding on the initial draft at `ae56856` | Resolution verified at `bc21bf8` |
| --- | --- |
| A local development branch without a remote could not prepare the first upgrade. | The operator can prepare, independently authorize, integrate and replay the upgrade on local dev. The integration checks the target ref and worktree. Publishing requires a separate check of hosted authority. |
| Prospective results needed a defined source because the historical baseline command requires an adopted origin. | The trusted launcher uses the target catalog and ownership adapters and full uncached application evidence before the decision. The final gate requires a separate baseline against the actual adopted settings. |
| A real approval of the settings proposal could be paired with different decision bytes or wider exceptions. | The independent review and maintainer authorization bind the project, target, settings and exact decision payload. The verifier checks the permitted fields and preserves the existing application and policy decisions. |
| A hosted development branch may fall outside the legacy workflow trigger. | Qualification exercises a protected default development branch. An uncovered hosted ref reports the missing prerequisite. The separate workflow-only PR must pass the existing check. |

OpenSpec 2.2.0 validated the change with `openspec validate upgrade-harness-from-project --strict`. The review assessed the design. Clean local adoption, hosted CI, retry behavior and negative controls are acceptance criteria for implementation.
