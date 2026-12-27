# Borrower return · stage 6 review packet

The [delegated feature acceptance](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-return.md) at Harness `6bf607c7bb8e1f613494b52c207870e87278e5fa` follows the [independent comparison review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/06-cross-revision.md) at `8e02e7716c8d6eb2fa45719526b439f24a9d5534`. The accepted feature is archived on the standalone project's feature branch. The [original adoption](adopted.md) remains in force. The Harness change remains active. Stage acceptance and integrated qualification are separate.

## Reproduce from a clean full Harness clone

Use the [native prerequisites and offline caches](../../profiles/python/baseline/README.md#preconditions). Start at the exact review head supplied by the coordinator. The two commands verify different claims.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH" OPENSPEC_TELEMETRY=0
git diff --check 297f441b845693a4253cbcb2d8969c48e39a2f35 HEAD
git diff --stat 297f441b845693a4253cbcb2d8969c48e39a2f35 HEAD
examples/python-library-history/verify-return-archive
profiles/python/comparison/replay stored
```

1. [Archive verification](verify-return-archive) restores a private copy from the [complete bundle](return-archive.bundle) using its [digest](return-archive.sha256). It checks Git integrity, the parent chain, approved design and intent, the complete independent verdict diff, all tracked Markdown links and Git object references, strict validation and an empty active change list. It compares executable trees and modes, fixtures, schema, dependency locks, checks and protected inputs with the implementation. It compares all six moved files with their originals, accounting for the four design link adjustments. It also checks the five updated checkpoint destinations without changing the historical selector text. The external startup link resolves to a pinned Git blob in Harness. No network access is needed.
2. [Installed comparison replay](../../profiles/python/comparison/README.md) reconstructs the authorized producer and rechecks the two original implementation pairs and the two verdict pairs, including the original reports, exact diff, authority, both joins per environment, stable attempts and negative controls. These are the two measured revisions in the table below. Do not supply the archive commit as an installed candidate or substitute any report's revision. For new native jobs, the [implementation controller](../../profiles/python/qualification/README.md) and [comparison controller](../../profiles/python/comparison/README.md) each provide a separate live command. The comparison always retains the selected original implementation captures.

## Independent history

| Project object | Revision | Inspect |
| --- | --- | --- |
| Adopted base | `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` | Original policy, migrations, tools and adoption |
| Infrastructure on dev | `7ec2b2f5a73e1012c53874cf19d51f04da07c6e1` | Project-local OpenSpec 2.2.0 |
| [P2](return-proposal.md) | `046b150f07d8f01203145cb9eb9a6929509c71c3` | D1 revision 2, R1–R4, V1–V4 and seven access pairs |
| [Authorized implementation](return-qualified.md) | `26039a0a8bfcbfa451f6df2767bab52e260769d8` | Actual feature diff from `c11d6f4` |
| [Independent verdict](return-verdict.diff) | `ac9e7abcecf9ddf321a634f9a4add1524c690c94` | One direct child, one added review |
| [Accepted reporting history](return-comparison.md) | `e961601a59fff395888b2563b6ad4dc17f186e08` | Project 13/13, Harness packet `5558f84245b38c0cd091272dc8d852b921484ba1` |
| Decision | `f79be777e477eeb7d88b1f41a2980978bcd2edd8` | `architecture/decisions/return-acceptance.md` |
| Model and specifications | `4b936a33eacf6c07e9ec51daae098cacb9fc1fc7` | `architecture/model.md`, README and two main specs |
| Archived feature/return-loan | `45473179a4af87ce88e6b56723e67e76cde87080` | `openspec/changes/archive/2026-12-27-return-loan/` and P2 navigation |

The new main specs at `openspec/specs/loan-return/spec.md` and `openspec/specs/return-verification/spec.md` retain their original Purpose text and all requirement and scenario bodies, 4/15 and 4/8 respectively. Inspect the historical checkout for the approved paths at `267543fc08bf28bec72ac5c33c8fb756006cd487`. The only changes to the moved design and P2 navigation document are relative link targets. The [authoring audit](return-audit.md) separates business choices and fixtures from generated facts. Return adds eight SQL sites for seven pairs under the existing owner and transaction. No mandatory manual re-entry remains.

## Standalone test of the archive

From the Harness root in a fresh shell run the project's own tools independently of any Harness grant.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH" OPENSPEC_TELEMETRY=0
cd examples/python-library-history
shasum -a 256 -c return-archive.sha256
project=$(mktemp -d /private/tmp/return-standalone.XXXXXXXX)
git clone -q -b feature/return-loan return-archive.bundle "$project"
cd "$project"
test "$(git rev-parse HEAD)" = 45473179a4af87ce88e6b56723e67e76cde87080
git diff --stat a86c8b0 HEAD
git diff c11d6f4 26039a0
git diff e961601 HEAD
openspec validate --all --strict
export UV_PYTHON="$(command -v python3.14)" UV_OFFLINE=1
uv sync --locked
source .venv/bin/activate
mypy --strict src tests
ruff check src tests
ruff format --check src tests
PYTHONPATH=src python -S -m unittest tests.test_domain
scripts/with-db scripts/check tests
git diff --exit-code
```

The clean archive clone passed strict typing, lint and format on 48 files, three isolated domain tests and 49 tests on native PostgreSQL 18.3. The wrapper ran both locked migrations with Dbmate 2.32.0 and repeated the strict migration command. Git recorded no application changes. The link check resolved 65 local links, one pinned Harness blob and 38 full Git object identifiers. Both main specifications passed OpenSpec 2.2.0 strict validation.

## Positive evidence and exclusions

A separate clean Harness clone at the decision revision ran the stored comparison without interruption. It reproduced the [local comparison](../../profiles/python/evidence/return-comparison/local-record.json), [receive comparison](../../profiles/python/evidence/return-comparison/receive-record.json), [original hashes](../../profiles/python/evidence/return-implementation/summary.json), [verdict hashes](../../profiles/python/evidence/return-comparison/summary.json) and [controls](../../profiles/python/evidence/return-comparison/controls.json). The eight measured jobs and four joins were successful with zero warnings and no differences in either comparison. The [scoped transition](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) still selects producer `b6f9ae55dbdcb8ae088b2a6b1b307b64ed46f751`, settings `00f5a889c7cbfe9ab51c6e6f466f3e9c7f601a2f` and pin `5aa04e14e1b82341efc7664125b934f7881d8621`.

Exclude the [interrupted proposal replay](return-transition.md#t1-reproduction-record) and [failed verdict attempt](return-comparison.md#retained-unsuccessful-first-invocation). The latter remains 2/1/2 with 42 disk-full errors and a separate missing read observation whose cause is unknown. Its negative join also reproduced. The original pending trials remain pending. The rejected pin remains rejected.

The native proof assumes one clock and synthetic actors. Unsafe legacy numeric IDs still require an exact independent decimal source. Both complexity maxima are at their existing limits. The Git receive fixture shares the local machine and caches. Only the earlier [supplementary discovery trial](return-transition.md#observations) used the separately selected remote Docker engine. No Docker engine was used for archive verification.

The archive verifier and bundle at Harness `8b11399bdfb7b8d82b3dcdba1f4ea3331350d05e` passed from two fresh clones, including a single-branch clone using Git transport with local object copying disabled. The latter passed `git fsck --full --strict` with no diagnostics. The original local-copy clone also passed but listed one unreachable blob. The 23 pending-trial, 24 implementation and 27 comparison checksum entries all verified. Local navigation checks resolved 195 links across 18 stage documents. The complete project delta from accepted reporting tip to archive covers 12 files with 221 insertions and seven deletions.
