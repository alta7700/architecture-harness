# The last copy

A synthetic service under the [first loan decision](architecture/decisions/first-loan.md). Run from this directory. Use CPython 3.14.3, uv 0.10.2, Dbmate 2.32.0 and native PostgreSQL 18.3 including server utilities on PATH. The recorded build uses Homebrew on macOS arm64. [Binary SHA-256 values](tools.sha256) identify that build. Compare with `shasum -a 256 "$(command -v postgres)"` and likewise for each tool before reproducing it. The separate Harness image pin for future container checks is `postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1`. This trial uses the native binaries.

## Locked setup and checks

Use a fresh checkout. PyPI sources, versions and hashes are in `uv.lock`. The interpreter can be selected explicitly with `UV_PYTHON`.

```bash
export UV_PYTHON="$(command -v python3.14)"
uv sync --locked
source .venv/bin/activate
mypy --strict src tests
ruff check src tests
ruff format --check src tests
pytest -q tests/test_runtime.py
scripts/with-db psql -X -Atc 'SHOW server_version'
```

Use `ruff format src tests` for formatting and rerun both read-only checks. The database wrapper provisions a new SCRAM-protected cluster on loopback with a random password and port, runs the supplied command with a disposable `library_test` database, then stops the cluster and deletes its own temporary directory. Run as a non-root user. Keep synthetic statement logs local. Never run the fixtures against a shared database.

## Run the service

Start with `scripts/with-db scripts/serve`. This migrates the fresh database with `dbmate migrate --strict`, loads [synthetic data](db/seed.sql) once with `psql -X -v ON_ERROR_STOP=1 -f db/seed.sql` and starts Uvicorn on loopback. Use `PORT=8081 scripts/with-db scripts/serve` if needed and adjust the URL. The migration command is the same before starting updated code on a provisioned database. Never reseed an existing store. The down migration explicitly refuses data destruction.

In a second terminal run the following command twice. Expect the same 201 receipt for Ada both times. Changing only the token to `sample-b` yields 409 for Ben. Changing it to `sample-c` yields 403 for Cy. An absent token yields 401. For an eligible reader with an unused key a missing copy yields 404. Treat 503 `unconfirmed` or transport loss as unresolved and retry with the same identity, key and body.

```bash
curl -i http://127.0.0.1:8080/loans -H 'Authorization: Bearer sample-a' \
  -H 'Idempotency-Key: demo' -H 'Content-Type: application/json' -d '{"copy_id":"book"}'
```

Stop the server with Ctrl-C to release the port and let the wrapper remove its private cluster. The HTTP test client is the only consumer. There is no production authentication or event delivery. Each command and its recovery use the same local transaction policy. The complete independent suite runs with `scripts/with-db scripts/check -s`. Run serially. Each integration test resets only this wrapper's database and loads the same seed. No Harness installation or settings are required. Listing, adoption and return remain outside this slice.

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
