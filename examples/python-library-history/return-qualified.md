# Borrower return · independent implementation review

**Review target** `26039a0a8bfcbfa451f6df2767bab52e260769d8`, tree `864e3a02d3ac4cab3ec25e0048351c067eebfa2e`. No implementation verdict or feature acceptance exists at this checkpoint.

The [design decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-design.md) covers the [P2 obligations](return-proposal.md). The [new transition decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) at Harness `d4ccb0ce0348c05620cdbfcd4cf41aeca919b403` follows [independent re-review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/06-transition.md) at `19506482ae37430a9bf703a3a110edce43990278`. Its exact proposal selector is the full package `f25a6bc8fb8cdca85c2cf7786341c4477bbd8183`, which has the identical proposal blob as `564ad057f2c86bb9d00018d0c2bf32198b8b85b0`. Use the full package in both selectors. The [pending reports](return-transition.md) remain historical, including the interrupted repetition. The first pin remains rejected. The [adopted baseline](adopted.md) is unchanged.

## Restore for independent review

The [complete bundle](return-qualified.bundle) has a [separate digest](return-qualified.sha256). The project lines have distinct purposes.

| Ref | Commit | Purpose |
| --- | --- | --- |
| implementation/return-loan | `26039a0a8bfcbfa451f6df2767bab52e260769d8` | Immutable parent for the independent verdict |
| feature/return-loan | `bc4aaaddaaf6fbaec7cae2c6110c78598cdbde98` | Report and task tracking only |
| proposal/return-transition | `5aa04e14e1b82341efc7664125b934f7881d8621` | Selected runner, directly above settings `00f5a889c7cbfe9ab51c6e6f466f3e9c7f601a2f` |
| archive/return-transition-first | `35cadb24832c3dfd57e8ab321ce106142d5f6be5` | Rejected original runner |
| dev | `7ec2b2f5a73e1012c53874cf19d51f04da07c6e1` | Infrastructure only |

From a full trusted Harness checkout use the [prerequisites and verification commands](../../profiles/python/qualification/README.md). The first command below verifies the retained matching pairs. Use `profiles/python/qualification/replay live` separately for fresh runs.

```bash
set -euo pipefail
profiles/python/qualification/replay stored
cd examples/python-library-history
shasum -a 256 -c return-qualified.sha256
project=$(mktemp -d /private/tmp/return-implementation.XXXXXXXX)
git clone -q -b implementation/return-loan return-qualified.bundle "$project"
cd "$project"
git fsck --full --strict
test "$(git rev-parse HEAD)" = 26039a0a8bfcbfa451f6df2767bab52e260769d8
git diff --check a86c8b0 HEAD
git diff c11d6f4af648cf86831e7bb2752affde5acf9b7c HEAD
git diff --exit-code 046b150 HEAD -- openspec/changes/return-loan/design.md openspec/changes/return-loan/specs architecture/proposals/return-loan/intent.json
git diff --exit-code a86c8b0 HEAD -- .architecture scripts db pyproject.toml uv.lock
git diff HEAD origin/feature/return-loan
git show origin/feature/return-loan:architecture/proposals/return-loan/qualification.md
openspec validate return-loan --strict
```

The [audit](return-audit.md#v4-after-the-scoped-transition-decision) covers 14 implementation files, 902 insertions and 15 deletions. Check the real invocation separately from the structural findings. The implementation checkout intentionally predates bookkeeping. On the reporting line, `3cc8756` completes 3.4, `2a863c9` completes 4.1 and `bc4aaad` completes 4.2. Task 4.3 remains open.

## Fresh results under the scoped decision

Harness `3c78cd5817a80efe5293d2400597bdba3f5d9f6f` preserves the [original file checksums](../../profiles/python/evidence/return-implementation/SHA256SUMS), [uncompressed hashes and job identities](../../profiles/python/evidence/return-implementation/summary.json), [receive and two status lines](../../profiles/python/evidence/return-implementation/receive.txt) and [per-attempt comparison](../../profiles/python/evidence/return-implementation/comparison.json). The receive excerpt omits installation output and private directory names. The hook matched the reviewed producer's `baseline/post-receive`. A clean clone at this evidence commit ran the stored command uninterrupted, reconstructing both producers and matching the summary and comparison byte for byte.

| Native run | Architecture / application / join | Tests | Warnings |
| --- | --- | --- | --- |
| Adopted parent, original producer `021c44eaeda768ea44242cc027516cf0379c2215` | 0 / 0 / 0 | 27 | 0 |
| [Local architecture](../../profiles/python/evidence/return-implementation/local-architecture.json.gz), [application](../../profiles/python/evidence/return-implementation/local-application.json.gz), [join](../../profiles/python/evidence/return-implementation/local-join.json.gz) | 0 / 0 / 0 | 49 | 0 |
| [Receive architecture](../../profiles/python/evidence/return-implementation/receive-architecture.json.gz), [application](../../profiles/python/evidence/return-implementation/receive-application.json.gz), [join](../../profiles/python/evidence/return-implementation/receive-join.json.gz) | 0 / 0 / 0 | 49 | 0 |

Both new installations came from `b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751`. They used the same locked native tools and [versions](return-transition.md#observations), PostgreSQL 18.3 and Python 3.14.3. Each produced 19 sites, 17 operation-specific permissions and the same approved binding digest. Both independent rechecks passed before the comparison controls. The two matching joins and the old join reproduced byte for byte. The separate discovery-only status remains 2. Stable results matched for 38 command trials and the read projection. Duplicate events and exchanged receipts failed with 1. Missing evidence failed with 2. Combined cases retained violations. No interrupted trial contributes to these results.

These are same-host runs using shared caches and native disposable clusters. No Docker engine was used for this qualification. The shared-clock proof does not extend to different hosts. Unsafe numeric IDs still require a distinct lossless decimal source. The [later comparison instructions](../../profiles/python/qualification/README.md#future-independent-verdict--instructions-only) require an independent direct-child verdict and separate selection of its exact diff. Neither cross-revision comparison nor synchronization, archive or acceptance has been performed.
