# Stage 1 · replay and review the first loan

**[Independent review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/01-first-loan.md) passed on Harness `e15b3fae34c208777a8df99fca30b81b8feb1038`.** [Readable source](../python-library/README.md) · [Full history](first-loan.bundle) · [Pre-code checkpoint](README.md) · [SQL control](probes/sql-decision.patch)

The original four-commit bundle is unchanged. The new bundle contains those commits and seven more on the example's `dev`. Compare the project from the delegated [decision](architecture/decisions/first-loan.md) at `5186c153806349233f79cbac690c088eea676589` through `03dbec6d50585a8bd01f811608983baa84efd5de` against [L1–L5 v1](architecture/brief.md). The tree is `f2e73585c55a6a5cea3bc763deda25ffcb088b32`. The Harness implementation base is `f9ed34ff26cb3885cae76ba12268f3e550f260e8` and the design is `deba49d439b592a3b0f430fac6e9869105495e49`.

| Task | Example revision | Inspect |
| --- | --- | --- |
| 1.2 | `98f714b2e0c547f57529a22b18b8c663ea2c5a42` | Locked environment and isolated PostgreSQL |
| 1.3 | `9103936b8861e14e5517fda7d7a68dd7907df3a1` | Domain and command with fake ports |
| 1.4 | `dce6db45d26f9a5002d1888c6011805fdf2b3a87` | Transaction, schema and real HTTP |
| 1.5 | `325a9f97e5935ef6e5f3aba95965531a8d005423` | Both orders for readers, duplicates and revocation |
| 1.6 | `42e2c4b039197c5819f84641c2f01e75da23f131` | Rollback and two post-commit transport faults |
| 1.7 | `673c3f70810837cd8ba5e2b2713db99a50662126` | Invisible pending issuance with two resolutions |
| 1.8 | `03dbec6d50585a8bd01f811608983baa84efd5de` | Startup, replay and transaction scope test |

## Clean checkout

Run these Bash commands from the Harness root at the candidate. They check the archived history and the Git tree of its readable mirror, then run in an independent project. The tool hashes select the tested Homebrew arm64 build. See the [application instructions](../python-library/README.md) for individual trials, migration, seed, manual startup and cleanup. For an already populated uv cache, set `UV_OFFLINE=1` before the run.

```bash
set -euo pipefail
files="$PWD/examples/python-library-history"
bundle="$files/first-loan.bundle"
root=$(mktemp -d)
loan="$root/loan"
base=5186c153806349233f79cbac690c088eea676589
head=03dbec6d50585a8bd01f811608983baa84efd5de
echo "71ffeb3a4bafee4c001aaa936de5c1ecd1eba6d2d59c2c5b0cb3be2f5c9ea62b  $bundle" | shasum -a 256 -c -
git bundle verify "$bundle"
test "$(git bundle list-heads "$bundle")" = "$head refs/heads/dev"
git clone -b dev "$bundle" "$loan"
git -C "$loan" fsck --strict --full --no-reflogs
test "$(git -C "$loan" rev-parse HEAD~7)" = "$base"
git -C "$loan" diff --check "$base" "$head"
test "$(git rev-parse HEAD:examples/python-library)" = "$(git -C "$loan" rev-parse 'HEAD^{tree}')"
cd "$loan"
export PATH="/opt/homebrew/bin:$PATH"
while read -r sha name; do
  echo "$sha  $(command -v "$name")" | shasum -a 256 -c -
done < tools.sha256
export UV_PYTHON="$(command -v python3.14)"
uv sync --locked
source .venv/bin/activate
mypy --strict src tests
ruff check src tests
ruff format --check src tests
PYTHONPATH=src python -S -m unittest tests.test_domain
scripts/with-db scripts/check -s --tb=short
test -z "$(git status --porcelain)"
```

## Independent review control

Continue only in the disposable clone above. The patch changes the port result, the command and repository, and adapts the fake. It does not change the pure rule, HTTP cases, integration assertions or schema. The complete diff remains in the temporary working tree. Inspect it with `git diff`.

```bash
patch="$files/probes/sql-decision.patch"
echo "e5f7aa836adefa9688a0033d34c8e68079354dc4859b0977de58c844fd26a9e5  $patch" | shasum -a 256 -c -
git apply --check "$patch"
git apply "$patch"
git diff --stat
git diff --check
git diff --exit-code -- tests/integration tests/test_domain.py
mypy --strict src tests
ruff check src tests
ruff format --check src tests
scripts/with-db scripts/check -s --tb=short
```

Trace the registered [server factory](../python-library/src/library/app/bootstrap/server.py) through [composition](../python-library/src/library/modules/lending/public.py), [HTTP](../python-library/src/library/modules/lending/presentation/http.py), the [handler](../python-library/src/library/modules/lending/application/issue.py) and [repository](../python-library/src/library/modules/lending/infrastructure/postgres.py). In each version identify the exact call that decides eligibility and availability on the real path. Compare it to the [pure decision](../python-library/src/library/modules/lending/domain/issuance.py) and the fake. Assess L2 and L5 independently of the green HTTP results. Record the verdict on the candidate and the separate verdict on the probe before closing task 1.8.

## Implementer's local evidence

Git 2.54.0 verified both histories. On the candidate, CPython 3.14.3, uv 0.10.2, Dbmate 2.32.0 and native PostgreSQL 18.3 matched all eight [binary hashes](../python-library/tools.sha256). The Docker daemon was unavailable. No container, CI or installed Python checker ran. The clean locked environment used the local PyPI cache. For both the candidate and the patched tree, strict mypy 2.5.0 and Ruff 0.17.8 lint and format passed across 31 files. Each run passed **24 tests** with pytest 9.2.0 and pytest-asyncio 1.5.0. The reviewer independently repeated the candidate twice and rejected the passing SQL control after tracing the decision and inverting the domain rule in both versions.

- Two domain tests also ran with site packages disabled. The two fake-port tests checked eligibility, completion and recovery. The runtime test checked the interpreter and driver.
- The HTTP tests exercised 201, 401, 403, 404, 409, spoofing and key reuse after refusal. A separate checkout on CPython 3.14.3 also passed all 24 tests and the `scripts/with-db scripts/serve` smoke run. The same key produced two identical 201 receipts, 409 for Ben and 403 for Cy. SIGINT stopped Uvicorn and the wrapper removed its cluster.
- Seven transaction tests exercised four staged writes, a pre-commit fault, cancellation and scoped access. The observer checked rollback from a fresh snapshot. The application returned 503 on a lost database acknowledgement and the HTTP client received no status on a dropped HTTP reply. Both restart trials recovered the stored receipt despite revoked eligibility. The original implementation exposed a 500 when the pool detached a broken connection. Commit `42e2c4b` corrected that cleanup path.
- The table below records the eight transaction-ID waits from the unpatched, hash-matched checkout. Session IDs vary between runs. The synchronization gate on the outbox is excluded. See the [wait assertions](../python-library/tests/integration/contention.py), [races](../python-library/tests/integration/test_races.py) and [pending tests](../python-library/tests/integration/test_pending.py) for the corresponding SQL, bound inputs and durable rows.

| Contended fact | Waiter → blocker | Blocker's transaction | Result |
| --- | --- | --- | --- |
| Ada, issue, k · late commit | 33714 → 33716 | 786 | 503, empty read, then 201 with original loan 1 and timestamp |
| Ada, issue, k · rollback | 33722 → 33724 | 790 | 503, empty read, then fresh checks and 201 for loan 2 only |
| Last copy · Ada first | 33732 → 33730 | 795 | Ada 201, Ben 409 |
| Last copy · Ben first | 33737 → 33739 | 800 | Ben 201, Ada 409 |
| Same claim · first server leads | 33745 → 33743 | 805 | Same receipt twice |
| Same claim · second server leads | 33749 → 33751 | 810 | Same receipt twice |
| Ada's permission · revocation first | 33767 → 33769 | 814 | 403, no issuance |
| Ada's permission · issuance first | 33776 → 33773 | 819 | 201 before revocation |

These are fixture observations from the service. They do not establish checker attribution or project adoption. No listing or return operation is included.
