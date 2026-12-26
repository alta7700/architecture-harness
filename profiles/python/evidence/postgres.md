# Stage 4 · PostgreSQL evidence

[Approval](../../../openspec/changes/add-python-library-profile/approval.md) · [Stage entry](../../../openspec/changes/add-python-library-profile/decisions/03-discovery.md) · [Criteria](../../../openspec/changes/add-python-library-profile/specs/postgres-schema-transitions/spec.md) · [Reproduction](../postgres/README.md#reproduce-stage-4)

Start at Harness 44d30ed96860ef37d0586542d888231a28b198f7. The following synthetic captures were produced by dd77a1915f6556b5daa2ec07f0b91dcb14121d1e. The [checker](../controls/postgres.mjs) recalculates payload digests, verifies worker files against the producer, rechecks core verdicts and follows session links. The replay recreates fresh runs with new machine-local IDs, server times and generated values. The temporary transition commit can vary. Its tree must match. The committed [bundle](../../../examples/python-library-history/first-loan.bundle) supplies the independent project history.

| Compressed report | Project tree | SHA-256 of gzip |
| --- | --- | --- |
| [Initial architecture](postgres/baseline.json.gz) | f2e73585c55a6a5cea3bc763deda25ffcb088b32 | 422618e1238ad67a25d890524a408a5b04f4384ae5862e171dc7cfa1c11f85f3 |
| [Transition application](postgres/application.json.gz) | 2d91c8ce2190f9a7bc2813bde4286c66beaaa532 | 5c0f16a331743c3f4e3f3f097d90940860c031c97112fb968c45fb4d8afafa09 |
| [Transition architecture](postgres/architecture.json.gz) | 2d91c8ce2190f9a7bc2813bde4286c66beaaa532 | 8bcff3a41234d8f1ad93562b0a28e19a24b8d4b282bf62abce0812e53f211acf |

Use gzip and jq from the Harness root to inspect the raw captures, for example

```bash
gzip -dc profiles/python/evidence/postgres/architecture.json.gz |
  jq '.evidence.backend.payload.checks.commands.raw.abort | {initial,wait,contention,calls,after}'
```

## Findings for review

Both job probes stopped before a sentinel in ten negative manifest checks each. Dbmate executed the two migrations on server lines 15 and 31 of session 6b304604.86f5, XIDs 759 and 760. The populated upgrade applied only the second under XID 767. Its catalog matches fresh installation, including constraints and history. Repeats applied nothing. The failing variant rolled back under XID 773 and retained version one, the issued loan, receipt and event. A sorted journal and the original schema each failed the evidence check with 2. The additive second file is a synthetic fixture for independent review. No change to the project's first migration or independent project authorization is claimed.

The [SQL controls](../controls/effects.mjs) cover closed fragments, files and unexecuted writes. The foreign case proves five effects including an inner CTE and both upsert paths. The isolated interpolation returns 1. Unbounded identifiers, unknown loaders, assignment mutations, shadowing and a linked file return 2. The mixed case retains the foreign write and unsafe interpolation. [Live adverse catalogs](../postgres/edges.py) leave trigger, cascade, function and missing-owner edges incomplete. The combined CTE and cascade retains a known violation.

Each architecture report covers 22 scenarios and 234 attributed transaction statements. The two schemas have distinct catalog hashes. Each includes 17 adverse evidence replays. Missing observations return 2. Confirmed contradictions with complete coverage return 1. Separate committed source variants still return HTTP 201 and persist one loan while the checker detects early commit, isolation drift, late expiry at policy entry and retained dispatch at completion or after release. Cancellation and all five fault points roll back with no surviving business rows.

The transition architecture report contains the following actual waits. The order in the HTTP column follows participant identity.

| Trial | Holder PID | Waiter PID | Blocking XID | Waiter log line | HTTP |
| --- | ---: | ---: | ---: | ---: | --- |
| copy-0 | 52979 | 52978 | 821 | 17 | 201, 409 |
| copy-1 | 53107 | 53108 | 825 | 17 | 409, 201 |
| key-0 | 53245 | 53247 | 829 | 9 | 201, 201 |
| key-1 | 53676 | 53656 | 833 | 9 | 201, 201 |
| permission-0 | 54202 | 54162 | 837 | 9 | 201 |
| permission-1 | 54321 | 54368 | 841 | 13 | 403 |
| late | 56465 | 56517 | 857 | 9 | 503, 201 |
| abort | 56649 | 56938 | 861 | 9 | 503, 201 |

The late trial recovered loan 1. In abort, loan 1 was rolled back and the retry issued loan 2 after checking the prerequisites again. The other two trials both recovered loan 1 after restart and revocation. The database acknowledgement trial delivered a 503. The dropped HTTP trial delivered zero bytes despite a confirmed commit and a server-side 201. Each trial has its own seed and observer records.

## Recheck a retained capture

From a clean replay, set work to the printed review directory. Run the following commands at the Harness root. The additional [interrupted capture](../controls/interrupted.mjs) combines a foreign write with unavailable HTTP and expects exit 2 retaining the ownership violation. The offline check recomputes command attribution and the scenario verdicts from the two saved streams, using the installed reconciler and first-loan sources. The transition changes only migration files.

```bash
node profiles/python/controls/interrupted.mjs "$work/checker"
evidence="$PWD/profiles/python/evidence/postgres"
cd "$work/project"
"$work/checker/python/.venv/bin/python" -IB - "$work/checker" "$evidence" <<'PY'
import gzip, json, sys
from pathlib import Path
sys.path[:0] = [str(Path(sys.argv[1]) / p) for p in ('postgres', 'python/worker')]
from suite import verdict, BASIC, RACES, RECOVERY
for name in ('baseline', 'architecture'):
    with gzip.open(Path(sys.argv[2]) / (name + '.json.gz')) as source:
        data = json.load(source)['evidence']['backend']['payload']
    checks = data['checks']
    report = verdict(data['binding'], checks, [*BASIC, *RACES, *RECOVERY], checks['commands']['raw'])
    assert report['exit'] == 0 and report['links'] == checks['commands']['links']
    print(name, report['exit'], len(report['raw']), len(report['links']))
PY
```

## Execution record

The clean clone at dd77a1915f6556b5daa2ec07f0b91dcb14121d1e supplied the installed workers. The evidence update contains captures, instructions and the separate interrupted-service control. It leaves the worker code and the first-loan project unchanged. The earlier rehearsal was excluded after the invoking Bash file changed during execution. Use a stable checkout while running the script.

| Command or check | Result |
| --- | --- |
| [Clean replay](../replay-postgres) with cached npm and uv packages on macOS arm64 | Both application and architecture transition probes passed, along with architecture on the unchanged first-loan tree |
| Installed native tools | Python 3.14.3, uv 0.10.2, asyncpg 0.32.0, PostgreSQL 18.3, Dbmate 2.32.0 and libpg-query 18.3.0. Installation verifies the reference binary digests |
| Ruff 0.17.8 check and format with isolated settings | Passed for all 14 Python files in the extension |
| [Remote context controls](../controls/remote-context) | Five invalid settings rejected and one valid pair accepted using a shell stub |
| [Discovery regression](../with-discovery-db) | The supplied SSH context matched the independently supplied URI. Docker Engine 29.10.2 x86_64 ran PostgreSQL 18.7 in tmpfs over loopback SSH forwarding. Unadopted 2, candidate self-approval 2 with two blockers. No remaining labelled containers or volumes |
| [Offline command verification](#recheck-a-retained-capture) | Initial and transition each returned 0 with all 234 links reproduced. The interrupted capture returned 2 and retained the foreign UPDATE |
| Node 24.18.0, npm 11.16.0, npm ci, npm run build and node --test test/report.test.mjs test/portable-report.test.mjs test/postgres-transition.test.mjs | 33 passed, zero failed, skipped or cancelled |
| OpenSpec 2.2.0 validate --all --strict | 13 passed. Apply shows 23 of 37 completed after tasks 4.1–4.7 |

The external zsh logging wrapper tried to assign its read-only status variable after the Bash replay ended. Its aggregate exit is unavailable. The Bash log reached the final strict validation under set -e. The 33-test summary, strict validation, stage diff check and final clean working tree were separately verified in the replay checkout.

All Docker operations in this stage used the authorized remote context. No local Docker engine, local containers, host bind mounts or global context change were used. The native database runs used only private temporary clusters. Node paths, package inputs, example sources and the original Node tests are unchanged from the stage entry. The full two-sided Node comparison remains due in stage 7. This record conveys no independent stage verdict, adoption, hosted CI result or release authorization.
