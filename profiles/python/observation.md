# Stage 2.1 · independent observation

[Approved design §5](../../openspec/changes/archive/2026-12-27-add-python-library-profile/design.md) · [L1–L5](../../examples/python-library/architecture/brief.md) · [Raw captures and results](evidence/observation)

The runner clones the SHA-256 pinned [first-loan bundle](../../examples/python-library-history/first-loan.bundle) and checks commit and tree. The baseline uses the exact application source. Three controls modify a private copy through [source()](worker/trial.py). File hashes identify each copy. No adopted settings, HTTP coverage or general static analysis are claimed here.

Run from the Harness root with the [stage 1 native tools](../../examples/python-library-history/first-loan.md#clean-checkout), macOS arm64 with sandbox-exec. PostgreSQL 18.3, Dbmate 2.32.0, Python 3.14.3, asyncpg 0.32.0 and uv 0.10.2. Use a disposable machine and synthetic inputs only.

```bash
set -euo pipefail
export PATH="/opt/homebrew/bin:$PATH"
while read -r sha name; do
  echo "$sha  $(command -v "$name")" | shasum -a 256 -c -
done < examples/python-library/tools.sha256
UV_PYTHON="$(command -v python3.14)" uv sync --locked --project examples/python-library
bin="$PWD/examples/python-library/.venv/bin"
"$bin/ruff" check profiles/python/worker
"$bin/ruff" format --line-length 100 --check profiles/python/worker
probe=profiles/python/worker/probe.py
bundle=examples/python-library-history/first-loan.bundle
"$bin/python" -B "$probe" replay "$bundle" profiles/python/evidence/observation
"$bin/python" -B "$probe" capture "$bundle" "$(mktemp -d)/fresh"
```

The test command checks all expected verdicts. A missing positive proof, unexpected verdict or failed trial makes the suite incomplete. Replay recalculates the entire stored result, including SHA-256 of each original JSON file. Fresh executions have new run IDs, server lifetimes and timestamps.

## Read the evidence

Each run calls the production public Lending factory, handler, transaction callback and pool with Ada borrowing book under keys one and two in distinct asyncio tasks. [Instrumentation](worker/dispatch.py) assigns IDs by live task identity, records the dispatch before awaiting it and raises only after the actual outbox insert returns. The server sees the subsequent rollback. The fixture uses no candidate reporting interface.

The trusted process owns a separate SCRAM cluster per run. It restarts after setup with connection, statement, duration and disconnection logging. The application receives only the borrower credential. Its sandbox limits outbound access to the private loopback port and denies writes, forks and access to server files. A separate SELECT-only role uses fresh read-only repeatable snapshots before and after the application. All five tables and all columns are retained. Identity sequences can advance on rollback. Server records include the complete JSON fields for client lifetimes including connection receipt. Setup does not run under this postmaster.

[Reconciliation](worker/reconcile.py) checks the source frame against literal calls in the exact fixture, the protected invocation against the claim and generated values against subsequent binds. It requires one ordered dispatch for each server execution, exact SQL and formatted parameters, a unique session lifetime per PID, contiguous log lines, completion records, virtual transaction continuity and the assigned XID up to rollback. The first write may initially have XID zero. Its completion and rollback carry the assigned XID. Pool reset is checked separately outside the callback. Never apply this serial-order assumption to concurrent tasks.

| Capture | Exit | Observation |
| --- | --- | --- |
| [baseline](evidence/observation/baseline.json) | 0 | 18 transaction links plus two verified pool resets |
| [repeat](evidence/observation/repeat.json) | 0 | 20 links. Dispatches 2 and 3 have identical SQL and binds at Repository.protect lines 54 and 57. Server session 6b302580.b399 executed them on lines 13 and 16. Dispatch 8 staged the event on line 36, XID 763, rollback line 38. The next invocation reused the backend under XID 764. |
| [escape](evidence/observation/escape.json) | 1 | 26 links. Each invocation also opens a direct connection and updates Ben's permission before rolling back. The server and hooks cover all three sessions. The second connection violates the single transaction obligation despite identical final rows. |
| [blind](evidence/observation/blind.json) | 2 | The same extra work uses fetch outside the two instrumented methods. The independent stream proves extra sessions. The missing task and site mapping blocks qualification of this control. |

[Results](evidence/observation/results.json) include 26 more controls. Removing a dispatch, a server record or the final snapshot, duplicating a source location, changing a task or changing the claim bind yields 2 both alone and on the escape capture. Other controls reuse the initial snapshot, end the final snapshot before the last observed XID, leave that XID pending, substitute witness for borrower in the session records or change permission, copy or active-loan query results. All 13 mutations on the escape capture retain the session violation. No guessed links are emitted on incomplete evidence. The bypass is an intentional negative control. The required path and the fully observed escape have unique attribution. A different driver, concurrent execution, unrecognized source or different log format requires separate qualification.


## Independent review corrections

At 2446d2a, replacing a link origin, reusing the initial snapshot, contradicting the permission read or relabelling a borrower session each incorrectly returned 0. The installed digest alone could not check consistency inside a capture. The [updated worker pin](adapter/worker.json) binds the corrected reconciler, observer query, negative controls and expanded results. The four original captures are unchanged.

Each connection now needs matching authenticated identity, authorization, structured user and database fields and disconnection. The observer SQL must match the runner's exact read-only query. Both snapshots must be quiescent, with no active XIDs, immediately before and immediately after the complete observed XID interval. Each assigned XID needs its own confirmed rollback. Those bounds rely on this private fresh cluster, consecutive transaction allocation and no concurrent writers outside the trial. A different environment must establish its own evidence. All read results must agree with the seeded rows and the transaction's prior work.
