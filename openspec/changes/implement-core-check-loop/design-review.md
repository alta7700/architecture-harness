# Independent design review

## Initial proposal review

**Verdict at fa10cec.** An independent reviewer examined the [submitted design revision](https://github.com/alta7700/architecture-harness/tree/fa10cecdb678be985e3ddd5db3bd861a1975ec26/openspec/changes/implement-core-check-loop) against the [accepted architecture](https://github.com/alta7700/architecture-harness/tree/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture). Both review findings are closed. At that review, the cycle and coupling choices were open.

| Reviewed scope | Immutable Git object |
| --- | --- |
| [Proposal](https://github.com/alta7700/architecture-harness/blob/fa10cecdb678be985e3ddd5db3bd861a1975ec26/openspec/changes/implement-core-check-loop/proposal.md) | blob `4dac430f6059d1a6a7c0362fc161b1f3ca95814e` |
| [Design including the two policy choices](https://github.com/alta7700/architecture-harness/blob/fa10cecdb678be985e3ddd5db3bd861a1975ec26/openspec/changes/implement-core-check-loop/design.md) | blob `a19ae8ae5cea01d4c1ca547930b8014cb6a05f71` |
| [Three added requirements and nine scenarios](https://github.com/alta7700/architecture-harness/blob/fa10cecdb678be985e3ddd5db3bd861a1975ec26/openspec/changes/implement-core-check-loop/specs/architecture-verification/spec.md) | specs tree `4d37575f053ec8d84e71c9b405de2c2e03f64b12` |
| [Eight delivery tasks](https://github.com/alta7700/architecture-harness/blob/fa10cecdb678be985e3ddd5db3bd861a1975ec26/openspec/changes/implement-core-check-loop/tasks.md) | blob `7f5053125a635b4cebfd0c7a44df48d79a87d28f` |

The reviewer reproduced both TypeScript import forms with verbatim emit on and off (TypeScript 5.9.3 and dependency-cruiser 18.9.0). In three cases the import disappeared completely. The inline type specifier with verbatim emit enabled preserved a module load. The analyzer labeled all four inputs type-only. With pre-compilation dependency mode `specify`, only the three erased edges carried the additional pre-compilation-only classification. The implementation scenarios now require checking the emitted behavior.

The reviewer also challenged the first CI run. The accepted Phase 3 branch contains no trusted checker. The corrected design tests the packed candidate on reproducible fixture revisions, records the initial absence of trusted project conformance as incomplete, and runs project checks from an independently adopted base on subsequent candidates. Local and hosted comparisons record the actual commit pair, package digest, run and report.

The named change and full workspace passed OpenSpec 2.2.0 strict validation (six items across the workspace). Git's whitespace check passed. The CLI and hosted CI outcomes described by the proposal will be exercised during implementation.


## Maintainer's policy decisions

On 2026-12-01 the maintainer selected both source-graph recommendations in the [reviewed PR revision](https://github.com/alta7700/architecture-harness/commit/78c2ef0398aef8a9202459c49fff184082387181). Under DEP-01 a cycle with a fully erased type import still blocks. Under BUD-01 a target context contributes one when imported only for types and still contributes one after a value import is added.

An independent reviewer checked [the exact decision diff](https://github.com/alta7700/architecture-harness/compare/78c2ef0398aef8a9202459c49fff184082387181...28d8ffb0851d40744099856a50f7a437e5f1e10e). The reviewer confirmed that the final scenarios implement both decisions, preserve the resolved source and target paths and edge kind, and retain the original delivery scope. Strict OpenSpec validation passed for the change and all six workspace items. At that revision eight tasks awaited implementation approval.

## Revised business-module boundary

**Ready for maintainer approval.** The independent reviewer checked the [material revision since the previous handoff](https://github.com/alta7700/architecture-harness/compare/0a8a71c097e55e3a8e09b78d4761fbf50f8fc0c2...8b42a696be3ba3840d9f05ff6e723b8174268440). The reviewed [design and task set](https://github.com/alta7700/architecture-harness/tree/8b42a696be3ba3840d9f05ff6e723b8174268440/openspec/changes/implement-core-check-loop) includes six added requirements, nineteen scenarios and nine implementation tasks. The maintainer's clarifications supply the new boundary. Implementation awaits approval of this revised proposal.

The reviewer reproduced a counterexample with TypeScript 5.9.3 and dependency-cruiser 18.9.0. Importing an interface and importing a function solely for a type query both erased the import and produced the same file-edge classification. The revised scenarios require identification of the exported symbol as well as the emitted edge. They also cover private-factory access by the common entry and a successful assembled checkout whose reservation can be observed through the original Warehouse instance.

The reviewer verified the public-type, cycle and coupling controls, per-consumer wiring, isolated forbidden bootstrap edges, and separate behavior tests. Payments and outbox delivery remain illustrative. Both findings from the first review of this revision are closed. The change and workspace passed OpenSpec 2.2.0 strict validation (six workspace items), and Git's whitespace check passed.

## Maintainer approval before Apply

On 2026-12-01 the maintainer explicitly approved [PR #5 at e89bf65](https://github.com/alta7700/architecture-harness/commit/e89bf65ae9eab23c9483f402dca63e494c2217ac) and authorized implementation. This checkpoint binds the reviewed design, six requirements, nineteen scenarios and nine delivery tasks at that revision. The maintainer requested an acceptance handoff after independent implementation review.
