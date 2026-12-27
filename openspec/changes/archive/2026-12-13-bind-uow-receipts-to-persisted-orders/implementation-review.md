# UOW-01 qualification for Harness 0.3.3

| Reviewed item | Git revision |
| --- | --- |
| Approved design | `63d1929f0d65d2746e5e912630e26adbdbf49246` |
| Producer of the driver and worker | `189588c834f6681709e26afba3735fd4621588d0` |
| Qualification kit with both archive digests | `d2bbc7dd17e98ffa6065b2b9a59dfc79ba2e6ad6` |
| Portable CI join and qualification harness | `ac50ab64f8b34db2a3493a2d18e0c4efcad8aae1` |
| Accepted settings of the synthetic project | `af2744c7f4ae06dd964463e9baa504c504ef9e88` |
| Synthetic implementation under test | `b433037a4cf3d47c48fccf1d9220de5b8261ccb8` |

The public `Orders.place` command still claims the attempt and locks the authoritative row in one READ COMMITTED transaction. To verify a receipt, the installed checker reads the saved attempt by its key on another connection and follows its order reference. The Git-derived CI plan binds the independent observations, expected price and status, and allocating statement. At the allocation site a coordinator runs both dispatch orders while both clients hold compatible locks. Each client retries while both orders still exist. [Protected fixture](../../../../profiles/greenfield/transitions/fixture/receipt/trial.mjs) · [Published archive digests](../../../../profiles/greenfield/transitions/persisted-release.json)

## Independent transaction review

The transaction reviewer inspected the diff from the approved design to the producer, compared ten installed modules to the corresponding Git files and checked both archive digests. Fifteen independent PostgreSQL tests passed. They cover both allocation schedules, SHA-256 over UTF-8, direct keys, int8 boundaries, calendar and microsecond precision, explicit identity overrides, later writes, foreign-key cascades, read grants and full membership. The census control preserved a confirmed surplus order when a filtered detail query left other evidence incomplete.

The reviewer replayed all 31 observations of the accepted 0.3.2 example with its literal plan. The 0.3.3 worker also accepted 36 observations captured independently on an earlier 0.3.3 candidate. A wrong amount produced exit 1. Removing the first public response or the preceding committed snapshot produced exit 2. Combining a wrong amount with a missing snapshot produced exit 2 and preserved the amount violation. The reviewer recommended the producer for acceptance.

## Observable outcomes

In schedule AB, PostgreSQL assigned order 1 to the first attempt and order 2 to the second. In BA the same attempts received orders 2 and 1. All four retries returned the corresponding original receipt. Each committed population contained two orders, two attempts, two customer records and two deliveries. A separate public-command test exercised both allocation orders with identities above the JavaScript safe integer limit.

The first closed attempt returned `PRICE_CHANGED`. Its retry returned `ATTEMPT_CLOSED` and the order table remained empty. The same-key races, lost acknowledgement, final rollback, expired ports and competitor-first price and stop changes use the same public command. Each projection came from an independent read-only connection.

The independent acceptance reviewer closed the single ordinary BUD-01 warning in this trial. The browser's `MoveCopy.tsx` function `submit` has complexity 13 against a warning threshold of 10 in both synthetic revisions. Its `apps/web/src` tree is `a70c268a6cbe051bc7df247c197c467fa6c38f09` in each.

## Installed qualification

| Neutral target | Evidence | Expected exit |
| --- | --- | --- |
| `b433037a4cf3d47c48fccf1d9220de5b8261ccb8` | Public receipt, two allocation orders and retries with both orders present | 0 |
| `2d08db686999c0859602b78f54823c733eb01d5d` | Public response supplies a different creation time | 1 |
| `f8c6517b077b3c801f37c2faadbb5ca3e1e7b964` | The application stores and returns a price below the business expectation | 1 |
| `56b78ab3c904a1e905aa52e6396b45a2b5af2d7c` | Allocation moves away from its approved source site | 2 |

The first hosted run exercised these four Git revisions, rejected all twelve altered reports and retained the wrong receipt finding in the mixed report. All thirteen uncached application tasks passed. The driver suite passed 67 tests, the historical transaction suite passed 31 and package conformance passed. [GitHub qualification](https://github.com/alta7700/architecture-harness/actions/runs/48766226274/job/149918515554) · [Raw receipts](https://github.com/alta7700/architecture-harness/actions/runs/48766226274/artifacts/16513354865)

During the local qualification a synchronous pipe stalled while passing the mixed report to the worker on macOS. The qualification harness and CI join now feed the same JSON through a private temporary file descriptor, which is closed and removed after each invocation. The two installed npm archives remained identical. The local external join returned 0 for the original report, 1 for an altered receipt and 2 for missing or mixed evidence. The mixed report retained the confirmed receipt violation.

The independent acceptance reviewer recommended the producer and portable join at `ac50ab6`. The local run used PostgreSQL 18.7 and the same two synthetic revisions throughout. It completed the remaining negative controls from the saved positive reports after the macOS transport fix. The ordinary join, Git-derived plan and twelve-case results agreed byte for byte with their counterparts from the first hosted qualification. The temporary test database was removed.

The final hosted run on `ac50ab6` passed using the same installed packages. Its `receipt-controls.json`, `receipt-plan.json` and `candidate-join.json` matched the local files byte for byte. The mixed report retained two confirmed findings and four evidence gaps. GitHub recorded SHA-256 `1d1c06de23873d6468b60bfe9ae88a229b2c9c731850ef2c923564b41542b87d` for the downloadable artifact. [Final CI job](https://github.com/alta7700/architecture-harness/actions/runs/48767873367/job/149924128877) · [Final evidence artifact](https://github.com/alta7700/architecture-harness/actions/runs/48767873367/artifacts/16514167420)

The [general architecture matrix](https://github.com/alta7700/architecture-harness/actions/runs/48767873337) passed its package, clean fixture and accepted-base project checks. Its deliberate violation and missing-evidence cases propagated their prescribed exit codes 1 and 2, which GitHub displays as failed jobs.

## Reproduction

Use Node 24, Git, npm, Docker, the PostgreSQL client and a disposable PostgreSQL 18 database whose name ends in `_test`. Set `HARNESS_POSTGRES_URL` to that database. Set `PLAYWRIGHT_BROWSERS_PATH` to an absolute directory accessible to the application run and install Chromium there. Use new directories for the checker and trial. The PostgreSQL workflow provisions the database, installs dependencies and runs these commands. [CI job](../../../../.github/workflows/postgres-transitions.yml)

```sh
npm ci --prefix examples/library --ignore-scripts --no-audit --no-fund
examples/library/node_modules/.bin/playwright install chromium
node profiles/greenfield/start/setup.mjs install-receipts "$CHECKER"
export HARNESS_GREENFIELD_TOOLS="$CHECKER/node_modules/architecture-harness-greenfield-tools"
node --test profiles/greenfield/test/transactions-review/persisted-receipts.test.mjs \
  profiles/greenfield/test/transactions-review/receipt.test.mjs
node profiles/greenfield/transitions/rehearse.mjs --scenario receipt --out "$TRIAL" --checker "$CHECKER"
```

Project adoption and approval of its own command binding are separate maintainer decisions.
