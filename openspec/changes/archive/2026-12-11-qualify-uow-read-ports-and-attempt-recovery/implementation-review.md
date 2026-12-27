# UOW-01 implementation review

| Item | Revision |
| --- | --- |
| Approved design | `fbccd05607f50ac41d8b95483b59602d41dd4b00` |
| Producer of both 0.3.2 archives | `b04b1aafe581c6cc7f21ea2173cdbc2a0f44b5bd` |
| Qualification kit with both archive digests | `c0742356310a94e13e9cb9859098ddf1529ee5b3` |

The [distribution manifest](../../../../profiles/greenfield/transitions/uow-candidate.json) identifies the driver and worker that were installed. The historical 0.3.0 and 0.3.1 release manifests keep their original contents. Adoption in an application is a separate decision.

## What the public command proves

The neutral order fixture calls the Catalog reader on the same READ COMMITTED transaction as the Orders, Customers and Delivery writers. A competing update waits behind the price or stop lock when the order runs first. When the update runs first, the order observes its committed price or stop flag and returns the bound refusal. Two different attempts can read the same selection together. A fault after any participating repository operation rolls back the transaction. Retained ports refuse to dispatch SQL after the callback returns.

With the same attempt key, the second claim waits for the first transaction. A committed first claim makes the next INSERT affect zero rows. The separate locking SELECT returns one row with the matching key and stored terminal state. A lost success acknowledgement recovers the original receipt. An initial `PRICE_CHANGED` replay returns `ATTEMPT_CLOSED`, preserves the closed row and leaves the orders table empty. If the first claim rolls back, the second inserts the attempt and completes it once. [Public command and expected state](../../../../profiles/greenfield/transitions/fixture/order/order.mjs)

## Independent review

Two agents separately examined the implementation against the approved design. Both recommended the final producer above. Each ran the installed claim suite on PostgreSQL 18 (11/11) and independently replayed the 31 observations from the earlier successful neutral fixture against the final worker. These replay controls complement the fresh end-to-end runs below.

- The transaction reviewer checked worker session identity, live lock observations, terminal-value precision, and which completed effects survive an interrupted command. Mixing an event from another run into a paired client now yields a coverage gap alone. A session change in an attributable claim still records a violation. The unchanged receipt passed and all eight deliberately altered receipts produced the expected findings.
- The acceptance reviewer checked first attempts, replays and both clients in each of the three concurrent scenarios. Across all eight interrupted wrong-key cases, the checker recorded the key violation alongside the gap. It correctly distinguished fresh and existing row counts. The review also checked the public result independently of completeness and confirmed the registered change with OpenSpec.

The revisions following review bind terminal fields to the independently observed row, correlate real waiter/holder sessions, retain the precision of PostgreSQL values, and reconstruct fault and expiry observations. They also preserve confirmed effects on incomplete traces and attribute paired evidence to the corresponding execution.

## Reproduction

Use the qualification kit revision above with Node 24.18.0, npm and a disposable PostgreSQL 18 database whose name ends in `_test`. Set `HARNESS_POSTGRES_URL` to that database. Install the example dependencies and Chromium as in the [qualification job](../../../../.github/workflows/postgres-transitions.yml). Supply new directories for the installation and the trial.

```sh
node profiles/greenfield/start/setup.mjs install-uow "$CHECKER"
export HARNESS_GREENFIELD_TOOLS="$CHECKER/node_modules/architecture-harness-greenfield-tools"
node --test profiles/greenfield/test/transactions-review/claim.test.mjs \
  profiles/greenfield/test/transactions-review/order.test.mjs \
  profiles/greenfield/test/transactions-review/shared.test.mjs
node profiles/greenfield/transitions/rehearse.mjs --scenario order --out "$TRIAL" --checker "$CHECKER"
```

The local run used PostgreSQL 18.7. All 31 tests passed, including writer-only, lookup-first recovery and old-schema controls. The 67 driver tests passed with `npm test` and `npm run verify:package` passed. On the positive target the write ownership and transaction participation adapters each exited 0.

The acceptance reviewer closed the fixture's single ordinary complexity warning for this change. Baseline `f6d82bac` and candidate `3ef72305` both reported complexity 13 against a warning threshold of 10 for `submit` at `apps/web/src/MoveCopy.tsx:44`. Both commits have the same `apps/web/src` tree, `a70c268a6cbe051bc7df247c197c467fa6c38f09`.

## Installed end-to-end results

The local run and the [GitHub Actions qualification](https://github.com/alta7700/architecture-harness/actions/runs/48741563030/job/149834808169) produced the following results from the same synthetic repository history. The downloaded `order-plan.json`, `order-controls.json` and `candidate-join.json` matched their local counterparts byte for byte.

| Synthetic project revision | Expected behavior | Local and CI exit |
| --- | --- | --- |
| `3ef723059895ad0d37a335bb73d5abe70980bbe7` | Valid order, closed attempt and both client schedules | 0 |
| `a5db949ffc4af08af71028b335f35541c37e635c` | Replay incorrectly returns the initial refusal | 1 |
| `7e723c1addc6e1e648e8ab4eecefb29e4df70667` | SQL moved away from its approved site | 2 |

The ordinary full join accepted the positive candidate with all 13 application tasks passing. Twelve altered reports were rejected through the join. Four additional incomplete traces went through its installed replay worker and checked the exact diagnostics. The first local application run hit the existing library browser test's 7.5-second timeout while reconciling a third shelf. A full rerun on fresh databases and the same two Git revisions passed. The hosted qualification passed on its first attempt. The [CI artifact](https://github.com/alta7700/architecture-harness/actions/runs/48741563030/artifacts/16499372102) has SHA-256 `8c89ae28675b651575b238b3041e065d6e4b3980f78c2a380c83625db69ff7ef`.

In the separate [general architecture workflow](https://github.com/alta7700/architecture-harness/actions/runs/48741562825), accepted-base project conformance, candidate package validation and the clean fixture passed. The deliberate violation and incomplete fixtures propagated exits 1 and 2, respectively, so GitHub displays that workflow in red.
