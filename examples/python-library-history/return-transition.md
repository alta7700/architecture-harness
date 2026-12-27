# Return · implementation and pending protected transition

Start at [APR-01](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-design.md). The owner's delegated representative authorized implementation and isolated trials at Harness `6452d3eba59a0516e8a51ac1b19998d3a968f8fd`. The [independent review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/06-return-design.md) covered the design. It did not review this implementation. Keep the [adopted service and checker](adopted.md) in force. The controller has no authorization to activate the proposed inputs.

## Immutable review inputs

| Role | Git object |
| --- | --- |
| Prior service, settings, pin and review | See [original chain](adopted.md#custody-and-scope) |
| Adopted project | `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` |
| Infrastructure and current dev | `7ec2b2f5a73e1012c53874cf19d51f04da07c6e1` |
| Design D1 revision 2 | `267543fc08bf28bec72ac5c33c8fb756006cd487` |
| P2, independent project review, project decision | `046b150f07d8f01203145cb9eb9a6929509c71c3` → `041bd044d2c89cc16d4b36a3b6eedd4f6c8d5a1a` → `c11d6f4af648cf86831e7bb2752affde5acf9b7c` |
| Application under test | `26039a0a8bfcbfa451f6df2767bab52e260769d8`, tree `864e3a02d3ac4cab3ec25e0048351c067eebfa2e` |
| Existing and proposed Harness producers | `021c44eaeda768ea44242cc027516cf0379c2215` → `b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751` |
| Isolated settings and runner pin | `00f5a889c7cbfe9ab51c6e6f466f3e9c7f601a2f` → `5aa04e14e1b82341efc7664125b934f7881d8621` |
| Project task record, separate from settings | `e63efb2dec3bd7804cd5ee3055f95d3ed3e0be23` |
| Harness controller and [proposal bytes](../../profiles/python/evidence/return/proposal.json) | `564ad057f2c86bb9d00018d0c2bf32198b8b85b0`, file SHA-256 `c4f714b9f56fcfe623901e2167225d72baf9b567aa78780b9a700b4b64565dd3` |
| Current project transport | [Bundle digests](return-bundles.sha256) |

The [implementation bundle](return-implementation.bundle) contains the service before settings. The [transition bundle](return-transition.bundle) retains independent project and proposal lines. Its fourth ref, archive/return-transition-first, preserves the held pin for comparison. The feature line records trials and checkboxes. The proposal line contains only three settings files followed by one pin. Its synthetic commit metadata uses fixed offsets from the service time for reproducible object IDs. Neither commit is a review or an adoption. [Bundle checksums](return-bundles.sha256) and [raw report checksums](../../profiles/python/evidence/return/SHA256SUMS) cover the inputs. The old adoption file has not changed on any line.

From a clean full Harness checkout run the following in Bash.

```bash
set -euo pipefail
profiles/python/transition/replay stored
git diff --check 6452d3eba59a0516e8a51ac1b19998d3a968f8fd HEAD
git diff 021c44eaeda768ea44242cc027516cf0379c2215 b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751 -- profiles/python
project=$(mktemp -d /private/tmp/return-review.XXXXXXXX)
git clone -q -b feature/return-loan examples/python-library-history/return-transition.bundle "$project"
git -C "$project" diff c11d6f4 26039a0
git -C "$project" diff 26039a0 00f5a88
git -C "$project" diff 00f5a88 5aa04e1
git -C "$project" diff origin/archive/return-transition-first origin/proposal/return-transition
git -C "$project" diff 26039a0 HEAD
git -C "$project" diff --exit-code a86c8b0 HEAD -- .architecture db scripts pyproject.toml uv.lock
```

See [prerequisites, live replay and the later controller protocol](../../profiles/python/transition/README.md). The full producer is immutable. Use the full stage checkout for replay. The live command is `profiles/python/transition/replay live` after setting the two independently supplied and verified remote Docker selectors. No engine is needed in stored mode.

## First review and correction T1

The [independent review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/06-transition-first.md) at Harness `966e721e4cfc8eba0980531e77881fff26711f3d` held the original protected proposal. Recover its [historical material](return-proposal.md) and exact first transition from Git with `git show dfc5ecd6515ec04af00bc77b66650677d0c35d6c:profiles/python/evidence/return/proposal.json` and `git show 7e75548dedb6759e2553558b095e7458a4f511c4:examples/python-library-history/return-transition.bundle` redirected to a separate file. The first pin `35cadb24832c3dfd57e8ab321ce106142d5f6be5` selected producer `7cfe968ec94eac9555ed00d8551f40a0cb5b5eb4`. Neither is an activation input for this correction.

The [clock regression](../../profiles/python/evidence/return/clock.json) replays the coordinated 2099 substitution on copies of the original captures. Both original evidence predicates accepted it. Both corrected predicates reject it with exit 1. The service, settings, client, P2, accepted inputs and all prior commitments are unchanged. Only the runner document differs between the two proposal tips. Review the replacement producer, runner and fresh evidence independently before any decision.

The [native witness](../../profiles/python/postgres/closure.py) binds every loan update to the preceding protected read and the update execution on its own PostgreSQL session and transaction. Each run includes 21 such updates, five rolled back. Log timestamps have millisecond resolution. The two endpoints admit the entire first and last millisecond, including submillisecond instants. A shift to one microsecond before the lower boundary after issuance, the first instant outside the upper millisecond, a coordinated 2099 shift or a shifted rolled-back write produces a violation. Missing, inverted or foreign-session evidence leaves the result incomplete. The mixed case retains the violation alongside a gap. Dynamic instants remain in the raw reports and index. Fixed business times still compare literally. See the [native single-clock limitation](../../profiles/python/transition/README.md#reproduce-the-clock-correction).

## Observations

The [exits](../../profiles/python/evidence/return/exits.json), [summary](../../profiles/python/evidence/return/summary.json) and [compatibility comparison](../../profiles/python/evidence/return/compatibility.json) correspond to raw gzip files named by run and job. For example, decompress [one-architecture](../../profiles/python/evidence/return/one-architecture.json.gz) with `gzip -dc`. Inspect `postgres.evidence.backend.payload.checks` and `discovery.evidence.backend.head.observations`. The corresponding application file includes each command and result. Join binds both original job hashes.

| Run | Architecture / application / join | Tests |
| --- | --- | --- |
| old · adopted producer and project | 0 / 0 / 0 | 27 |
| parent · proposed producer and adopted project | 2 / 2 / 2 | 27 |
| one and two · proposed producer and implementation | 2 / 2 / 2 on each | 49 on each |

All nine incomplete job and join results have only the missing independent transition review and decision gap. The same revision comparison is narrower. Rechecking its raw PostgreSQL evidence gave matching outcomes on fresh clusters with distinct executions. Compare the [attempts and controls](../../profiles/python/evidence/return/comparison.json) without editing original revision fields. The original 22 command and 13 read scenarios match across all four executions. The inherited route registrations and invocations, 11 SQL sites, permissions, SDK consumers, two migrations, empty context edges and warning budgets remain. The two successor jobs use the same tools and worker as the adopted pin. The producer, discovery and PostgreSQL manifests change. The extended schema and SDK are separate [client inputs](../../profiles/python/discovery/returns.json) with a [typed caller](../../profiles/python/discovery/return.ts). The two old numeric contracts remain unchanged.

PostgreSQL 18.3, Dbmate 2.32.0, Python 3.14.3, asyncpg 0.32.0, Ruff 0.17.8, Grimp 3.17, Node v24.18.0, npm 11.16.0, Hey API 0.99.0, TypeScript 5.9.3 uv 0.10.2, mypy 2.5.0, pytest 9.2.0 and OpenSpec 2.2.0 were used with locked installations. The project README documents native standalone runs. Ruff format, lint and strict mypy covered 48 files. The dependency-free domain suite passed three tests. Independent confirmation of the semantic decision in the actual invocation remains a review obligation.

- Return stays under Lending. The domain decides ownership and activity. The application resolves the claim before looking up a loan, then protects a copy and rechecks the exact issuance in a fresh statement. The existing callback settles the transaction. Normal success takes seven work statements, replay and changed-ID conflict take two, fresh-key conflict after closure takes four. Anonymous return performs no transaction. A closed same-reader match yields 409. Foreign and missing loans yield indistinguishable 404s, with no stored claim or leaked receipt. Restart, permission loss and reissue preserve both original receipts and leave the new loan intact.
- In `commands.raw`, compare return-key-0 and return-key-1 for 200/200, then return-copy-0 and return-copy-1 for 200/409 and 409/200. Each has one closure, one successful return attempt and one matching event. Inspect the contention binds, live waiter, exact holder XID, server dispatch and independent snapshots. Six faults and four recovery cases include lost acknowledgement and blocked retry under late commit or definitive rollback. The project tests also exercise issue versus return both ways, including a refusing issue that holds the copy first. The live HTTP return between page and count is in the project integration suite. Installed reads for one and twenty items each use three statements, one transaction, one title lookup and no external call inside the transaction.
- Both normal and preview observations show two actual legacy SDK calls before each precision trial. Count only the subsequent return calls. Each numeric source makes one return for 9007199254740991 and none for 9007199254740992, 9007199254740993 or 9223372036854775807. The two adjacent unsafe IDs coincide numerically. Zero, negative and fractional values and a decimal string above the limit also send no return. Each of the four independent exact strings reaches its own wire path and receipt. The observer compares every loan, claim and event including the same-reader neighbor. Neither old SDK can recover unsafe digits.
- The [negative probes](../../profiles/python/evidence/return/controls.json) reject hidden registration, removed legacy guarantee, unsupported new schema, stale SDK, an unsafe request, a neighboring closure and cross-revision substitution. Hidden and schema controls mutate copies of inventories. The [permission variant](../../profiles/python/evidence/return/permission.json.gz) runs a real extra permission read in a disposable source copy. It returns HTTP 200 but retains an unpermitted-read finding and an attribution gap. A candidate grant fails independently. [Scope controls](../../profiles/python/evidence/return/semantics.json) and [controller checks](../../profiles/python/evidence/return/plan.json) include lost predicates, changed inputs, missing decisions and forbidden record changes. A second event, exchanged receipts, changed closure and wrong key fail with 1. Missing order, unrelated waits and combined missing evidence with a violation give 2.
- The additional [remote trial](../../profiles/python/evidence/return/remote.json.gz) verified the explicitly selected SSH engine, version 29.10.2 on x86_64. PostgreSQL 18.7 ran in a labelled, temporary container with in-memory storage. The two configurations gave 24 links and matching contracts. Discovery alone returns 2 by design. The SSH tunnel closed and cleanup confirmed no remaining labelled container or volume. No local Docker engine was started or used.

See the [authoring audit](return-audit.md). No cross-revision verdict, independent transition approval, accepted replacement baseline, feature acceptance, model synchronization, archive or next stage is claimed.

## T1 reproduction record

A clean full Harness clone at `f25a6bc8fb8cdca85c2cf7786341c4477bbd8183` ran `profiles/python/transition/replay stored` successfully. This transport commit contains the controller and proposal at `564ad057f2c86bb9d00018d0c2bf32198b8b85b0` plus the project bundle, digests and explanatory documents. Use the latter controller SHA as the proposal selector for review. Five bundle digests and 23 evidence digests matched. Replay checked the four project refs, built both installations, regenerated the proposal objects and compared the clock index, comparison, summaries and controls byte for byte. No policy or status was changed by replay.

For a diagnostic comparison, pair the two clock index arrays by trial, mode and key. All 21 pairs had distinct instants across these runs. Four intervals in the first run and seven in the second fell within one log millisecond. This is an observation about the retained runs. Equal instants across different executions would also be admissible if independently proven.

OpenSpec 2.2.0 `validate --all --strict` passed for Harness (13 items) and the project (one item). The producer diff from `966e721` to `b6f9ae5` covers five PostgreSQL files, 200 insertions and five deletions. An additional Ruff 0.17.8 format check passed on those files and `transition/clock_test.py`. Running `ruff check --no-cache` on the same six files reports four import-order and nine dictionary-style findings. Checking the same three existing modules from `966e721` reports the same 13 findings. The three new files pass. This exploratory check on Harness sources is separate from the project checks in the application reports.

The first stored repetition stalled in the deliberately conflicting-revision control. A process sample showed the checker reading standard input. I terminated that one child. The outer replay still returned zero because the two incompatible bindings independently yield the expected conflict exit 2. Disregard that repetition as proof of an uninterrupted run. The successful repetition above used a second fresh directory and new installations, without intervention or any change to inputs or commands. The cause of the initial stall remains undetermined.
