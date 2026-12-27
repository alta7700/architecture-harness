# Return · implementation and independent verdict comparison

**Scope** — project 4.3 and Harness 6.4. The [original implementation packet](return-qualified.md) and the [independent verdict diff](return-verdict.diff) remain immutable. No feature or stage acceptance, model synchronization, archive or change of baseline follows from this comparison.

## Inputs to verify

| Role | Revision |
| --- | --- |
| Original implementation and tree | `26039a0a8bfcbfa451f6df2767bab52e260769d8` · `864e3a02d3ac4cab3ec25e0048351c067eebfa2e` |
| Independent direct child and tree | `ac9e7abcecf9ddf321a634f9a4add1524c690c94` · `9b0afefddde96261b4613b368340d6b9315849e7` |
| Original local and receive evidence | Harness `3c78cd5817a80efe5293d2400597bdba3f5d9f6f` |
| [Record-only selection](../../profiles/python/evidence/return/record.json) | Harness `58cdd5b546bf810fb815c3fe6b8ba5ee8da7725a` |
| [Scoped decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) | Harness `d4ccb0ce0348c05620cdbfcd4cf41aeca919b403` |
| Immutable producer | Harness `b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751` |
| Adopted base | `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` |
| Settings and pin | `00f5a889c7cbfe9ab51c6e6f466f3e9c7f601a2f` → `5aa04e14e1b82341efc7664125b934f7881d8621` |

[Original record transport](return-verdict.bundle) · [Combined project history](return-comparison.bundle) · [Evidence checksums](../../profiles/python/evidence/return-comparison/SHA256SUMS) · [Controller instructions](../../profiles/python/comparison/README.md).

Start in a clean full Harness checkout. The stored command verifies the original implementation reports, the verdict reports and the checks on changed copies. Use `profiles/python/comparison/replay live` for a new local and Git receive run on the verdict against the same preserved originals.

```bash
set -euo pipefail
profiles/python/comparison/replay stored
cd examples/python-library-history
shasum -a 256 -c return-verdict.sha256
shasum -a 256 -c return-comparison.sha256
work=$(mktemp -d /private/tmp/return-checkpoint.XXXXXXXX)
git clone -q -b feature/return-loan return-comparison.bundle "$work/project"
git -C "$work/project" fsck --full --strict
impl=26039a0a8bfcbfa451f6df2767bab52e260769d8
review=ac9e7abcecf9ddf321a634f9a4add1524c690c94
test "$(git -C "$work/project" show -s --format=%P "$review")" = "$impl"
git -C "$work/project" diff --no-ext-diff --no-textconv --no-renames --binary "$impl" "$review" > "$work/check.diff"
cmp "$work/check.diff" return-verdict.diff
cd "$work/project"
git diff --check a86c8b0 HEAD
git diff c11d6f4 "$impl"
git diff "$review" HEAD
git diff --exit-code "$review" HEAD -- architecture/reviews .architecture src tests scripts db pyproject.toml uv.lock
git merge-base --is-ancestor "$review" HEAD
git merge-base --is-ancestor bc4aaad HEAD
openspec validate --all --strict
```

The only change between the two measured revisions is a new regular Markdown file `architecture/reviews/return-conformance.md`, 44 lines. Its complete Git diff hashes to `d1d22a8a5d698fe635367f657c5b8b978ff4b3900a4e8bfeb032881b2361b423`. Inspect the actual content against [D1 and P2](return-proposal.md) and the original reports. The reporting merge `0e6a5ea068ffe2ce56e30930fae251dcf2ae3aec` retains both `bc4aaad` and `ac9e7ab` as parents. The reporting line includes the task history. It is outside both measured revisions.

## Matching pairs and exact evidence

The replacement local run and the subsequent Git receive run on the verdict each returned 0 for architecture, application and join. Each passed 49 tests, Ruff, strict typing on 48 files, runtime, isolated domain checks and the locked install. [Receive and two status results](../../profiles/python/evidence/return-comparison/receive.txt) show the selected SHA and the separate controller status check. Both jobs used independent installations of the same producer. Discovery alone retains its own narrow status 2. There were zero policy warnings. Use the [implementation packet](return-qualified.md#fresh-results-under-the-scoped-decision) for the locked versions and parent replay.

The installed `records.mjs` validated the actual pairs. The [local record](../../profiles/python/evidence/return-comparison/local-record.json) and [receive record](../../profiles/python/evidence/return-comparison/receive-record.json) both returned exit 0 and an empty differences list. Follow their file hashes back to the [original raw captures](../../profiles/python/evidence/return-implementation/) and [verdict captures](../../profiles/python/evidence/return-comparison/). The [summary](../../profiles/python/evidence/return-comparison/summary.json) links original file hashes, actual trees, grants, raw SHA-256 values, 20 execution identities and four clusters. The two local comparisons also matched byte for byte on repetition.

The effective PostgreSQL policy digest differs because the verified authority for the verdict adds its record selector and comparison descriptor. No value was rewritten for equality. Inspect `changedFields` against the two complete plans. The manifest head changes to the new tree. The input head, tree and effective digest, the execution identity and the two extra grant fields account for the changes. Approved operations, source hashes, instruments, policy inputs and obligations are preserved. All four architecture captures independently regenerate the approved bindings and pass both 16-case precision matrices. The per-attempt results agree with the original comparison across 38 command scenarios and the read projection.

The [within-revision comparison](../../profiles/python/evidence/return-comparison/comparison.json) followed both positive record comparisons. Its 26 changed controls reproduced the same exit classes as on the implementation. Duplicate events, swapped receipts, incorrect participants, fixed business times and impossible closure instants returned 1. Incomplete evidence returned 2, preserving simultaneous violations. The [cross-revision controls](../../profiles/python/evidence/return-comparison/controls.json) rejected mixed joins in either direction, a missing architecture report, a substituted pair and a missing external record selection with 2 each. Only copies were changed.

Use the [same-host prerequisites](../../profiles/python/baseline/README.md#preconditions). These executions shared one machine and offline package caches. No Docker engine was used for this comparison. Synthetic bearer inputs, the common native UTC clock and the need for a lossless source for unsafe numeric IDs still bound the evidence. Both complexity maxima remain at the budget limits recorded in the independent review. No limit, policy, pin, intent, application or verdict edit was made.

## Retained unsuccessful first invocation

The [first local architecture report](../../profiles/python/evidence/return-comparison/failed-architecture.json.gz) was incomplete for required read coverage. Its adapter reported a ValueError without an underlying reason. The [application report](../../profiles/python/evidence/return-comparison/failed-application.json.gz) showed 7 passed and 42 setup errors, each a PostgreSQL DiskFullError. The [join](../../profiles/python/evidence/return-comparison/failed-join.json.gz) retained both the failed tests and the read gap. The three exits were 2 / 1 / 2. There was no CI result for that invocation. The read gap's cause is unconfirmed. The disk error is established for the application suite.

After reclaiming space from the executor's own disposable installations, the rerun began with new directories, a clean checkout and fresh installations at the same revisions. No first-run report contributes to positive comparisons. Stored replay separately rejoins the failed pair at its original status. No finding was waived or erased.

## Reproduction and scope of handoff

Harness `ea0200615841766779bd6a8f5a50bdc23c8c5be7` contains the controller and new evidence. A clean full clone at that revision ran `profiles/python/comparison/replay stored` uninterrupted with exit 0. The 24 implementation files and 27 comparison files matched their checksum lists. Both installed cross-revision reports, the within-revision comparison, summary and controls reproduced byte for byte. The failed invocation separately rejoined with its original exit 2.

The feature reporting tip is `e961601a59fff395888b2563b6ad4dc17f186e08`. Its delta from the reviewed child consists solely of two reports in `architecture/proposals/return-loan/` and the OpenSpec task list. Project 4.3 is complete. The active change remains available for the separate acceptance decision. Check the six refs, object integrity, exact diff, warning disposition, unsuccessful run and successful evidence before deciding. No project model, baseline or archive was updated.
