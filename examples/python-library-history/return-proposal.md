# Return proposal · stage 6.1 before Apply

**Review the library at `046b150f07d8f01203145cb9eb9a6929509c71c3` (P2).** [Complete project history](return-proposal.bundle) · [Generated project diff from adoption](return-proposal.patch) · [Replay](replay-return-proposal) · [Evidence hashes](return-evidence/SHA256SUMS)

This is a proposal under [APR-01](../../docs/constitution/rules.json). Independent design review and a reasoned representative decision on the P2 selectors are pending. No return implementation, settings replacement, policy exception, acceptance or release is included. Harness task 6.1 remains open at 29/37 overall.

## Review boundary

Harness starts at `297f441b845693a4253cbcb2d8969c48e39a2f35` on `codex/python-06-return`. The [adoption authorization](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/05-project-base.md) and [stage decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/05-adoption.md) allow standalone initialization. The [approved Harness design](../../openspec/changes/archive/2026-12-27-add-python-library-profile/design.md) at `deba49d439b592a3b0f430fac6e9869105495e49` and [tasks 6.1–6.6](../../openspec/changes/archive/2026-12-27-add-python-library-profile/tasks.md) separate this decision from post-code checks. Harness commit `1537e5f2003dffc80cb236a60b03316bb6412a13` carries the bundle and patch.

| Library revision | Scope |
| --- | --- |
| `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` | [Adopted dev](adopted.md) restored from adopted.bundle. OpenSpec reported no root. |
| `7ec2b2f5a73e1012c53874cf19d51f04da07c6e1` | Standalone dev infrastructure. OpenSpec 2.2.0 initialized with `openspec init --tools none --language English --no-animation`. Updated outdated contributor and startup instructions. |
| `1f2db5b312447444143a8134903c5c241f7bcb02` | Initial OpenSpec plan on feature/return-loan from the infrastructure commit. |
| `c194a159889b01ae9326a940b7f80b6fabceb149` | Superseded P1 access proposal and selectors. No approval. |
| `267543fc08bf28bec72ac5c33c8fb756006cd487` | Revised proposal, design D1 revision 2, R1–R4, V1–V4 and tasks. Includes the adjacent-ID control. |
| `046b150f07d8f01203145cb9eb9a6929509c71c3` | P2 binds the revised obligations. Read architecture/proposals/return-loan/README.md and intent.json at this commit together with openspec/changes/return-loan/ at its parent. |

The project diff from adoption is 13 files, 361 additions and 8 deletions. The entire protected .architecture tree remains `ef796edd94d802953a57ed8d88728d8605583b8f`. Every intervening commit preserves the service, tests, migrations, dependencies, historical reviews and adoption. P2 adds no runtime permissions. Its proposed JSON delta has SHA-256 `d9a717db4fbad900bd8abdf86e77df56cd97c4a358506418d7c6bb2416ebaff9`. The controller must obtain that input from the separately approved revision before use.

## Decisions and risks for review

- Check D1.2 against migration 202612260001. The copy is mandatory even on an incomplete claim. A temporary value inside the transaction preserves key precedence. A completed attempt and its event must reference the original issuance time. Substituting the closure time would break both composite references. Review the proposed four-string receipt and validation errors in R1–R3. No new migration or eligibility read is proposed.
- Check R4 in both orders. The waiting command must decide from fresh protected facts. Reissue must leave the original issuance and return receipts recoverable. A new key against the old closed loan cannot close a replacement loan.
- On Node 24.18.0, numeric conversion preserves 9007199254740991 and collapses 9007199254740993 onto 9007199254740992. Only the first is safe. The existing SDK has no exact full-range numeric path. D1.1, R1, V2 and task 3.3 require local refusal without sending a return for unsafe numbers. A separate exact decimal input must target only its own loan among the same reader's neighbors. The numeric collision was reproduced. The future wire and row trials are pending.
- Decide whether to authorize implementation and preparation of the isolated probe transition in D1.3–D1.4. Require renewed review and decision for material changes or uncertain equivalence.

### Why a separate transition is necessary

The accepted producer is `021c44eaeda768ea44242cc027516cf0379c2215`. Its [policy](../../profiles/python/discovery/policy.mjs) protects the existing adoption chain. [Intent selection](../../profiles/python/discovery/intent.mjs) reads the approved base. [Contract checks](../../profiles/python/discovery/contracts.mjs) restrict the supported schema, [client generation](../../profiles/python/discovery/client.mjs) covers two callers and the [command suite](../../profiles/python/postgres/suite.py) has no return trial. [Join](../../profiles/python/postgres/ci.mjs) checks equality with the approved bindings. Merely adding a third operation to the candidate cannot authorize it.

The [comparator](../../profiles/python/postgres/compare.py) also requires equal plans except for execution. Both draft and current jobs passed separately. Comparing their original PostgreSQL reports returned [exit 2](return-evidence/comparison.json). The plans differ in execution, input head commit/tree and manifest head. An equivalent verdict tree will need independent validation against its own revision before a narrowly scoped comparison. Preserve the original reports and verify the exact record-only diff. Never rewrite the original revision fields or mix jobs across revisions.

After code, separately review the proposed successor producer, runner and worker hashes, probe obligations, inherited policy and migration history, generated project bindings and intent composition, exported contract, client hashes and actual caller. Require a decision binding these inputs and the transition ancestry before trust. Historical pin replay and old caller guarantees remain mandatory. No future code locations, SQL or observations are prerequisites for P2.

## Repeat from a clean full Harness checkout

Use Bash, Git 2.54.0, OpenSpec 2.2.0 and Node 24.18.0 on macOS. The [script](replay-return-proposal) prints a fresh private directory. Inspect its library subdirectory. Run from the Harness root.

```bash
examples/python-library-history/replay-return-proposal plan
openspec validate --all --strict
```

Plan mode checks both bundle hashes, restores the two branches through their exact commits, checks Git integrity, compares the generated patch byte for byte, checks the edit scope, correlates the eight intent references with both deltas and demonstrates the numeric collision. The bundle SHA-256 is `257f7d28368b7478a5fd62c516d778e7e24f1b3bcda3968c52123e23c1765c78`. The project passed strict validation with four planning artifacts, two deltas, eight requirements, 23 scenarios and 0/13 implementation tasks done. Harness passed 13/13 strict checks.

For installed replay provision the [offline caches and native pins](../../profiles/python/baseline/README.md#preconditions). Stored mode checks all eight evidence hashes, reconstructs the installed pin, replays both joins and checks the expected comparison failure without running a database. Live mode reruns P2 locally with native PostgreSQL, then repeats discovery on the adopted base using the authorized remote SSH Docker engine only. Supply DOCKER_CONTEXT and DOCKER_ENDPOINT independently in the environment for live mode. Check the server identity privately. Never use a local daemon or change global context.

```bash
examples/python-library-history/replay-return-proposal stored
# Only with the authorized remote engine and both variables already exported
examples/python-library-history/replay-return-proposal live
```

## Observed results

Python 3.14.3, uv 0.10.2, Dbmate 2.32.0, native PostgreSQL 18.3 and npm 11.16.0 on macOS arm64. The offline install reproduced the approved runner byte for byte. Both local job pairs used the adopted base, effective policy `e614ec4cb2f30b5c41d6e73be50a71d3faa8fbcaf02d255bd70edf5f1603c944`, separate executions and only issue/list authority. Each selected the full application suite. Locked installation, Ruff lint and format, strict mypy, isolated domain, runtime and 27 pytest tests passed. Architecture recorded two migrations, 11 SQL sites, 234 command links and 33 read links. These runs check preservation of the two-operation baseline only.

| Local project head | Architecture | Application | Join |
| --- | --- | --- | --- |
| P1 draft | [0](return-evidence/draft-architecture.json.gz) | [0](return-evidence/draft-application.json.gz) | [0](return-evidence/draft-join.json) |
| P2 for review | [0](return-evidence/architecture.json.gz) | [0](return-evidence/application.json.gz) | [0](return-evidence/join.json) |

The separate [discovery regression](return-evidence/docker.json.gz) used the adopted project SHA at both ends. The [wrapper](../../profiles/python/with-discovery-db) verified the supplied SSH endpoint, used Docker Engine 29.10.2 x86_64, pinned PostgreSQL 18.7 on tmpfs and SSH loopback forwarding. Both operations ran twice per configuration, yielding 16 links. Exit 2 carried only the expected discovery-only gap. No run-labelled container or volume remained. No host bind mount, local Docker run or global context change occurred. The retained reports contain synthetic fixture details. Host and connection settings stay private.

No feature code, return trial, Git receive CI, independent review or new approval is claimed here.
