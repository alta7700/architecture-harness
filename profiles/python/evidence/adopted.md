# Stage 5 · adopted base verification

The [adoption packet](../../../examples/python-library-history/adopted.md) identifies the independent review, delegated decision and exact project history. The new project commit adds only .architecture/adoption.json to review `24bc4313a6d895fd1e3d16bb93da0601b033fad2`. No proposed settings, pin, service, fixture, checker input or migration changed. The [retained pre-adoption failures](baseline.md) still reproduce the state before that decision.

## Stage 5 review map

| Tasks | Evidence |
| --- | --- |
| 5.1–5.2 | [Reader isolation and SQL projections](baseline.md#what-was-observed) cover 401, two readers, a concurrent committed update, typed page and count, bulk Catalog access after release and both filter-removal variants. |
| 5.3–5.4 | [Database measurements](../postgres/README.md#read-and-cost-witnesses) cover 1 and 20 loans, waits and the controlled responder. The [comparison controls](../controls/comparison.py) distinguish contradictions from missing observations after per-attempt verification. |
| 5.5 | [The pre-adoption checkpoint](baseline.md) preserves the incomplete outcome, affected selection, fallback and mandatory coverage controls. [Independent review](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/05-pre-adoption.md) covers the corrected settings and pin. |
| 5.6 | [Delegated decision](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/05-project-base.md), [separate adoption commit](../../../examples/python-library-history/adopted.bundle) and the clean base runs below. |

## Observed results

All three executions used producer `021c44eaeda768ea44242cc027516cf0379c2215`. The trusted base is `a86c8b0d30cea5c32fb3f8844fcd31b238781f27`, tree `af3022b8199a710bb99170ebc76c0f32a47f1569`. The effective policy digest is `e614ec4cb2f30b5c41d6e73be50a71d3faa8fbcaf02d255bd70edf5f1603c944`. The installed driver read the adopted intent at that base. The [summary](adopted/summary.json) binds the revisions, policy, job digests and control verdicts. The [process exits](adopted/exits.json), [status output](adopted/status.txt) and [SHA-256 inventory](adopted/SHA256SUMS) accompany the full reports.

| Run | Architecture | Application | Join | Separate Git status |
| --- | --- | --- | --- | --- |
| Clean local base | [0](adopted/local-architecture.json.gz) | [0](adopted/local-application.json.gz) | [0](adopted/local-join.json.gz) | Local CLI |
| Fresh Git receive of the same base | [0](adopted/event-architecture.json.gz) | [0](adopted/event-application.json.gz) | [0](adopted/event-join.json.gz) | 2 before receive, 0 after |
| Fresh receive of a synthetic failing test | [0](adopted/control-architecture.json.gz) | [1](adopted/control-application.json.gz) | [1](adopted/control-join.json.gz) | 2 before receive, 1 after |

- Both base application runs selected the full suite. All seven tasks passed, including locked uv installation, Ruff lint and format, strict mypy, isolated domain tests, runtime test and 27 pytest cases. The architecture and application jobs each verified the ordered migration chain and SQL effects. Architecture also covered discovery, budgets, both HTTP and consumer configurations, commands and reads. Each architecture run recorded 11 SQL sites, 10 permitted effects, 234 command links and 33 read links. Issuance has only INSERT on the outbox. The witness retains SELECT.
- The [comparison](adopted/comparison.json) reproduced the same verified outcomes across the two base runs after reconciling both raw captures. The [audit](../adoption/check.mjs) checks the service → settings → pin → review → decision ancestry, operator-selected producer, project and runner digests, source of intent, actual pin, both jobs and join. All six jobs had distinct execution IDs and separate native PostgreSQL cluster identities. The event installs into a new private report directory. Its only inputs are the independently selected revisions, producer, tools and pre-provisioned dependencies. It never reads the earlier local reports.
- The [synthetic child](../adoption/test-commit) is `326ea7c6ffc3b3999911645c9d537bbc5ff7c15e`. Its deterministic commit exists only in a disposable control clone and private receiver. The sole edit adds a failing domain test. Domain and selected pytest tasks failed with one intentional assertion. Pytest also passed the two original cases. The architecture checks remained mandatory and passed. The transport accepted both pushes. Querying each SHA separately returned 1 for the failing child and still returned 0 for the base.
- Removing a covered source from python-discovery and recomputing the report digest made join return 2. Mixing the passing base architecture report with the child application report also returned 2. No missing SHA or conflicting pair could use a previous success.
- The [supplemental remote discovery](adopted/docker.json.gz) returned 2 with only its discovery-only scope gap. The earlier missing adoption gap is gone. Both HTTP operations ran under both settings variants, yielding 16 links. Discovery alone cannot qualify the full job. The selected SSH endpoint matched the authorized context. Docker Engine 29.10.2 x86_64 ran PostgreSQL 18.7 on tmpfs through loopback SSH forwarding. No run-labelled containers or volumes remained. No local Docker daemon, global context change or host bind mount was used.

## Reproduction and limits

Run the [stored and live commands](../../../examples/python-library-history/adopted.md#reproduce-the-results) from a full clean checkout. Stored mode checks the preserved verdicts against the exact approved inputs and reconstructed child. Live mode makes fresh receivers and recomputes observations. Expect different execution IDs, PIDs, cluster identities, generated times and report hashes between live runs. Compare verified outcomes. The original reports retain temporary synthetic database paths. The selected transcript excludes host identity and SSH connection details.

These are implementing-session checks on macOS arm64 using Git 2.54.0, Node 24.18.0, npm 11.16.0, Homebrew Python 3.14.3, uv 0.10.2, Dbmate 2.32.0 and native PostgreSQL 18.3. Fresh installations shared a machine, user and dependency caches. Independent environment qualification and the full Node comparison remain for stage 7. Project adoption does not authorize stage acceptance, a return feature, publication or deployment.

Both [complete commands](adoption-replay.txt) exited 0 in separate clean Harness clones at `d590154e6254c25edeee487078b25793c5f17ed5`. Stored replay passed all 14 checksums and reproduced the summary and comparison byte for byte. A further live run matched the original bindings, verdicts and verified attempts. The original and repeat runs together used twelve distinct job execution IDs and twelve native cluster IDs across the two base checks and the failing control in each run. The linked transcript omits dependency installation output and private machine details.
