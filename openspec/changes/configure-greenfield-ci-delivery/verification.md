# Implementation verification

The maintainer approved the design at 06bae83. The original package producer remains 7cf05a2. The replay uses public synthetic application histories, separate PostgreSQL databases, actual npm locks and real application and verification processes. All owner and review records inside a trial consumer apply to that trial only.

## Application and architecture

- The accepted library overlay pins Nx 24.1.1. The clean application matrix exercises 13 cases and compares each selected task, reason and process result against the retained local observations. A UI edit selected seven tasks including Chromium and excluded the PostgreSQL suite. A shared file selected all thirteen. Outdated generated files and a newly incompatible React caller independently returned 1. Unavailable history, a pruned suite and a divergent protected input exercised incomplete verification. See the [runner and reproduction instructions](../../../profiles/greenfield/delivery/nx/README.md).
- On the same workshop heads the full application suite returned 0 for both negative ownership cases. The installed architecture checker reported a Repairs write to Equipment with exit 1 and an unresolved actor for repairs.tickets with exit 2. Both block delivery. Original feature results, reconstructed tree, integrated findings, governance checks and exact source IDs are in the [composition replay](../../../profiles/greenfield/delivery/composition/README.md).
- Independent reviewer startup_review qualified the separately pinned v1.0.0 verifier at 28dcb30. A clean merge of two independently acceptable changes violated both promised HTTP operations in the assembled application. A second release also detected collision with an already shipped obligation. Unsupported business guarantees remain incomplete until a verifier for that obligation has been qualified. The [qualification receipt](../../../profiles/greenfield/delivery/composition/qualification.json) and [fresh consumer adoption](../../../profiles/greenfield/delivery/composition/qualified-opt-in.json) give the digest and scope.

## Delivery controller

Run `node profiles/greenfield/delivery/test/replay.mjs NEW_OUTPUT_DIRECTORY` with Node 24 and Git. It starts a disposable HTTP process with SQLite state and a bare origin. Inspect `receipts.json` for the pending fence, previous healthy version and authorization binding. Checks cover an initial migration failure, authorized resume and recovery, failed smoke, a lost acknowledgement after a real state change, a delayed stale writer, a mixed dev candidate, both release modes and competing digests. The same advance grant remains bound to its first eligible healthy build even if a different build subsequently becomes healthy. This test isolates the controller. The workshop rehearsal supplies actual application and architecture reports to its registration interface.

## Reproduce the workshop on a clean runner

Use Node 24.18.0, Git, npm, Docker, the PostgreSQL client and isolated PostgreSQL 18 databases. Set HARNESS_POSTGRES_URL to a migrated disposable database and DATABASE_URL to its application verification counterpart. The [public rehearsal workflow](../../../.github/workflows/greenfield-delivery.yml) shows exact service images, browser setup, job order, required original checks, commands and uploaded results. Run the following in a fresh checkout with new output directories.

```sh
node profiles/greenfield/start/setup.mjs install "$HARNESS_CHECKER"
node profiles/greenfield/delivery/composition/replay.mjs --checker "$HARNESS_CHECKER" --out "$OUT" --mode release
node profiles/greenfield/delivery/test/integrated.mjs "$OUT"
```

The simple-mode rehearsal uses a separate database and output directory. The switch rehearsal consumes the simple fixture and verifies an existing healthy production application, reviewed settings and live transitions using another ledger. Project-specific production readiness still depends on the operator proving its actual provider, target permissions and recovery plan. The [owner brief and dev check runbook](../../../profiles/greenfield/delivery/README.md) and [provider protocol](../../../profiles/greenfield/delivery/provider.md) describe those actions.

An existing healthy workshop production baseline (b3e991c7) completed its original installed check before adopting delivery settings. The independently qualified first opt-in at 4dc2d437 and the subsequent release/test and simple/dev policies produced eligible reports on their exact sources. Eight HTTP observations across three PostgreSQL databases covered the live mode transitions and confirmed durable device state. The original main-based [first-run replay also passed in Actions](https://github.com/alta7700/architecture-harness/actions/runs/47428549312).

The [local runtime receipts](delivery-results.json) retain the full source and digest, observed HTTP responses and durable device state. A+B on dev returned 200 from the new queue route. The release containing only B returned 404 there on test and prod. Repeating registration with a conflicting status returned 409 and the original device stayed active. An additional Docker worker applied migrations and read the row independently in a fourth fresh database.
