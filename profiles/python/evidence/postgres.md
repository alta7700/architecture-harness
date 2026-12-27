# Stage 4 · PostgreSQL evidence

[Approval](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/approval.md) · [Stage entry](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/03-discovery.md) · [Criteria](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/specs/postgres-schema-transitions/spec.md) · [Reproduction](../postgres/README.md#reproduce-stage-4)

Start at Harness 44d30ed96860ef37d0586542d888231a28b198f7. The following synthetic captures were produced by 5450bfd6b49dba173fd9d3c0e1b772c1cd009594. The [checker](../controls/postgres.mjs) recalculates payload digests, verifies worker files against the producer, rechecks core verdicts and follows session links. The replay recreates fresh runs with new machine-local IDs, server times and generated values. The temporary transition commit can vary. Its tree must match. The committed [bundle](../../../examples/python-library-history/first-loan.bundle) supplies the independent project history.

| Compressed report | Project tree | SHA-256 of gzip |
| --- | --- | --- |
| [Initial architecture](postgres/baseline.json.gz) | f2e73585c55a6a5cea3bc763deda25ffcb088b32 | f91673cee48fb531ca91bf8ad7f99914efb7b2d5c1f935408df1c0911bffaf9a |
| [Transition application](postgres/application.json.gz) | 2d91c8ce2190f9a7bc2813bde4286c66beaaa532 | f78bb1aa10e6a746637c783fa0f94fcbbf8c58c7bf53d41cb57537b7a4aee948 |
| [Transition architecture](postgres/architecture.json.gz) | 2d91c8ce2190f9a7bc2813bde4286c66beaaa532 | 4b0aaa4f77e3cce7e978b661d2724689fc8c61efa9e7c97df63311efe92bcbf5 |
| [Loop carry](postgres/carry.json.gz) | de41c29d0b5cdbf466e3e7bbd995f1fa0f0b31c8 | 25f9e25d98f2d367bace5841592cbfc48628777e7a62efdcbb54a80da8325e55 |
| [Module binding](postgres/module.json.gz) | 61e5d106103cd38d2543c8c7fa89e831bf4eee19 | e450dc2cc54265aac6d5c31656bea878563e4711d81c1fc5518d6e24757d691f |
| [Closure](postgres/closure.json.gz) | 19419955d324b157695d73d9fc9a19b3ce036285 | 3fb3672092ddb23402ffb776572bdc402a95074ce608721718ca48daccc26694 |

Use gzip and jq from the Harness root to inspect the raw captures, for example

```bash
gzip -dc profiles/python/evidence/postgres/architecture.json.gz |
  jq '.evidence.backend.payload.checks.commands.raw.abort | {initial,wait,contention,calls,after}'
```

## Review correction for task 4.3

At 137c226f110f1fe0cc33e4cb14d0c999fb560470 review found two false passes. The extractor discarded assignments below the line containing the SQL call. In the first case a second loop iteration used a new value. In the second a method read the final module binding established after its definition. The original commands did not take either branch. In particular, all 22 command trials completed successfully on the first tree. Runtime coverage alone cannot justify the ownership verdict.

[Binding analysis](../postgres/bindings.py) records possible definitions at each read, including reads in copied fragments. It processes module initialization before method bodies, respects function locals and combines alternatives at branch joins. It follows the exact trip count for short literal lists and tuples without early transfers, up to 16 items. Other simple loops merge definitions until the set stops changing. This is a conservative analysis. It does not prove correlations between branch predicates. An unsupported write, unresolved name or cyclic definition leaves a gap. For indirect writers through global or nonlocal declarations it retains known assignments and leaves invocation order unresolved. Nonlocal writes target the nearest enclosing binding.

The [installed controls](../controls/bindings.mjs) commit independent synthetic variants. The carry control requires a full architecture job and checks that the HTTP requests never select the extra branch. The other controls use the isolated migration and effects diagnostic. Inspect the SQL alternatives in evidence.backend.payload.checks.effects.links for Repository.protect and self.sql.execute. Compare the foreign UPDATE of catalog.titles against the Lending actor. The linked captures include the complete proof and job verdict.

The original review probe also ran separately against the new installation. It gave 1 for carry and module with one ownership violation each and no gaps. Its carry tree was d3a28ba796652a2288f08a8fe9aa1731d6deb97f. The committed fixture adds one leading and two trailing newlines, moving the call from line 57 to 58. Removing those three bytes reproduced the source SHA-256 in the original probe's plan. The module tree is identical.

| Installed control | Exit | Evidence at the added SQL site |
| --- | ---: | --- |
| carry, fragment, repeating, conditional | 1 | Both Lending and Catalog alternatives, one foreign UPDATE |
| module, copied | 1 | Only the foreign UPDATE. The copied value survived a later change of its source |
| closure, global | 2 | Unresolved writer order and a retained foreign UPDATE |
| unknown, defaultArgument | 2 | Opaque loader on the second iteration or assignment in a default argument |
| once, shadowed, nested | 0 | Only the authorized Lending statement |

Set work to the printed review directory and run from the Harness root. Check the retained negative captures against fresh project trees and the installed core.

```bash
node --input-type=module - "$work" <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const work = process.argv[2]
const { digest, finish } = await import(work + '/checker/node_modules/architecture-harness/dist/core/public.js')
for (const [name, exit] of [['carry', 1], ['module', 1], ['closure', 2]]) {
  const fresh = JSON.parse(readFileSync(work + '/' + name + '.json'))
  const file = 'profiles/python/evidence/postgres/' + name + '.json.gz'
  const stored = JSON.parse(gunzipSync(readFileSync(file)))
  assert.equal(fresh.input.headTree, stored.input.headTree)
  for (const result of [stored, fresh]) {
    const { change, input, required, adapterResults, evidence, policyFindings, verdict } = result
    const { plan, payload, rawSha256 } = evidence.backend
    assert.deepEqual(plan.input, input)
    assert.deepEqual(plan, payload.binding)
    assert.equal(digest(payload), rawSha256)
    assert.deepEqual(finish(change, input, required, adapterResults, evidence, policyFindings, []).verdict, verdict)
    assert.equal(verdict.exit, exit)
    assert.equal(verdict.blocking.length, 1)
    const { effects, commands } = payload.checks
    assert(effects.violations.some(v => v.includes('foreign UPDATE catalog.titles')))
    assert.equal(effects.gaps.length > 0, exit === 2)
    if (name === 'carry') {
      assert.equal(commands.exit, 0)
      assert.equal(Object.keys(commands.raw).length, 22)
    }
  }
  console.log(name, exit, fresh.input.headTree)
}
JS
```

## Findings for review

Both job probes stopped before a sentinel in ten negative manifest checks each. Dbmate executed the two migrations on server lines 15 and 31 of session 6b304987.eb36, XIDs 759 and 760. The populated upgrade applied only the second under XID 767. Its catalog matches fresh installation, including constraints and history. Repeats applied nothing. The failing variant rolled back under XID 773 and retained version one, the issued loan, receipt and event. A sorted journal and the original schema each failed the evidence check with 2. The additive second file is a synthetic fixture for independent review. No change to the project's first migration or independent project authorization is claimed.

The [SQL controls](../controls/effects.mjs) cover closed fragments, files and unexecuted writes. The foreign case proves five effects including an inner CTE and both upsert paths. The isolated interpolation returns 1. Unbounded identifiers, unknown loaders, assignment mutations, shadowing and a linked file return 2. The mixed case retains the foreign write and unsafe interpolation. [Live adverse catalogs](../postgres/edges.py) leave trigger, cascade, function and missing-owner edges incomplete. The combined CTE and cascade retains a known violation.

Each architecture report covers 22 scenarios and 234 attributed transaction statements. The two schemas have distinct catalog hashes. Each includes 17 adverse evidence replays. Missing observations return 2. Confirmed contradictions with complete coverage return 1. Separate committed source variants still return HTTP 201 and persist one loan while the checker detects early commit, isolation drift, late expiry at policy entry and retained dispatch at completion or after release. Cancellation and all five fault points roll back with no surviving business rows.

The transition architecture report contains the following actual waits. The order in the HTTP column follows participant identity.

| Trial | Holder PID | Waiter PID | Blocking XID | Waiter log line | HTTP |
| --- | ---: | ---: | ---: | ---: | --- |
| copy-0 | 71783 | 71781 | 821 | 17 | 201, 409 |
| copy-1 | 71932 | 71938 | 825 | 17 | 409, 201 |
| key-0 | 72070 | 72073 | 829 | 9 | 201, 201 |
| key-1 | 72958 | 72959 | 833 | 9 | 201, 201 |
| permission-0 | 73083 | 73020 | 837 | 9 | 201 |
| permission-1 | 73164 | 73224 | 841 | 13 | 403 |
| late | 74880 | 75505 | 857 | 9 | 503, 201 |
| abort | 75640 | 75739 | 861 | 9 | 503, 201 |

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

The clean clone at 5450bfd6b49dba173fd9d3c0e1b772c1cd009594 supplied the installed workers. The evidence update contains captures, instructions and the task status. It leaves the worker code and the first-loan project unchanged. Use a stable checkout while running the script.

| Command or check | Result |
| --- | --- |
| [Clean replay](../replay-postgres) with cached npm and uv packages on macOS arm64 | Both application and architecture transition probes passed, along with architecture on the unchanged first-loan tree |
| Installed native tools | Python 3.14.3, uv 0.10.2, asyncpg 0.32.0, PostgreSQL 18.3, Dbmate 2.32.0 and libpg-query 18.3.0. Installation verifies the reference binary digests |
| Ruff 0.17.8 check and format with isolated settings | Passed for all 15 Python files in the extension |
| [Remote context controls](../controls/remote-context) | Five invalid settings rejected and one valid pair accepted using a shell stub |
| [Discovery regression](../with-discovery-db) | The supplied SSH context matched the independently supplied URI. Docker Engine 29.10.2 x86_64 ran PostgreSQL 18.7 in tmpfs over loopback SSH forwarding. Unadopted 2, candidate self-approval 2 with two blockers. No remaining labelled containers or volumes |
| [Offline command verification](#recheck-a-retained-capture) | Initial and transition each returned 0 with all 234 links reproduced. The interrupted capture returned 2 and retained the foreign UPDATE |
| Node 24.18.0, npm 11.16.0, npm ci, npm run build and node --test test/report.test.mjs test/portable-report.test.mjs test/postgres-transition.test.mjs | 33 passed, zero failed, skipped or cancelled |
| OpenSpec 2.2.0 validate --all --strict | 13 passed. Apply shows 23 of 37 completed after tasks 4.1–4.7 |

The [replay log excerpt](postgres/replay.txt) records Bash exit 0 for the full clean run. The caller saved the exit immediately after Bash returned, before reading the log. The excerpt omits local paths, host identifiers, package installation details, earlier stored digests and the separate stage 2 observation replay. The six captures above were then checked against the fresh reports, including the offline checks shown here.

All Docker operations in this stage used the authorized remote context. No local Docker engine, local containers, host bind mounts or global context change were used. The native database runs used only private temporary clusters. Node paths, package inputs, example sources and the original Node tests are unchanged from the stage entry. The full two-sided Node comparison remains due in stage 7. This record conveys no independent stage verdict, adoption, hosted CI result or release authorization.
