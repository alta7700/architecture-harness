# The last copy

A synthetic service under the [first loan decision](architecture/decisions/first-loan.md). Run from this directory. Use CPython 3.14.3, uv 0.10.2, Dbmate 2.32.0 and native PostgreSQL 18.3 including server utilities on PATH. The recorded build uses Homebrew on macOS arm64. [Binary SHA-256 values](tools.sha256) identify that build. Compare with `shasum -a 256 "$(command -v postgres)"` and likewise for each tool before reproducing it. The separate Harness image pin for future container checks is `postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1`. This trial uses the native binaries.

## Locked setup and checks

Use a fresh checkout. PyPI sources, versions and hashes are in `uv.lock`. The interpreter can be selected explicitly with `UV_PYTHON`.

```bash
uv sync --locked
source .venv/bin/activate
mypy --strict src tests
ruff check src tests
ruff format --check src tests
pytest -q tests/test_runtime.py
scripts/with-db psql -X -Atc 'SHOW server_version'
```

Use `ruff format src tests` for formatting and rerun both read-only checks. The database wrapper provisions a new SCRAM-protected cluster on loopback with a random password and port, runs the supplied command with a disposable `library_test` database, then stops the cluster and deletes its own temporary directory. Run as a non-root user. Keep synthetic statement logs local. Never run the fixtures against a shared database.

## Decision without infrastructure

```bash
PYTHONPATH=src python -S -m unittest tests.test_domain
pytest -q tests/test_application.py
```

The first command disables site packages. The second injects fake ports into the production handler and changes only eligibility. The application chooses completion. Only a receipt authorizes commit.

## Real HTTP and PostgreSQL

`scripts/with-db scripts/check tests/integration/test_http.py` runs `dbmate migrate --strict` twice on an empty cluster and starts Uvicorn processes on loopback. A separate connection verifies the committed loan, attempt, outbox event and refused requests. Only use the sample credentials locally.

## Contention

`scripts/with-db scripts/check -s tests/integration/test_races.py` runs each acquisition order. For issuance first, a third session holds a table lock at outbox insertion. This gate alone proves nothing about the business row. The observer separately checks the second waiter's statement and bound values in PostgreSQL, the blocking PID and the transaction ID actually awaited. Two distinct server processes exchange positions even for identical keys. Revocation first holds the uncommitted permission update directly.

## Rollback and transport loss

`scripts/with-db scripts/check tests/integration/test_rollback.py tests/integration/test_loss.py` injects faults after the real claim, loan, completion update, event and just before commit. The first file calls the application with the real pool, checks the server log for rollback, checks retained ports and cancellation and inspects durable rows independently. The second runs real HTTP. A test proxy consumes PostgreSQL's commit confirmation without forwarding it (503 unconfirmed). A different proxy discards an entire confirmed 201 response before the client receives any bytes (no HTTP status). A fresh server process recovers the stored receipt after rights change. A changed input and another reader must never retrieve it.

## Commit still pending

`scripts/with-db scripts/check -s tests/integration/test_pending.py` stops the first COMMIT between asyncpg and PostgreSQL. Only the driver connection closes. The original backend remains idle in its transaction. The proxy tracks that PID across pool replenishment. Each trial requires a live 503, an empty new connection snapshot, a second HTTP call waiting for the original transaction on the same unique key and no new loan insert while unresolved.

Forwarding COMMIT must recover the exact staged ID and timestamp. Substituting ROLLBACK and observing PostgreSQL confirm it must allow a new claim and new checks before a fresh loan. Each trial compares all three durable rows. Sequence gaps after rollback are expected.
