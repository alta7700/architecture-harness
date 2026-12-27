# PostgreSQL schema format v1

The `databaseSchema` field in the accepted ownership binding records `version: 1`, `schemaSha256` and `businessSchemaSha256`. The two digests cover the full schema and the same schema with the declared migration journals and their owned sequences excluded. The job observes both catalogs and every journal in a single repeatable-read, read-only transaction. Each job opens its own PostgreSQL 18 database.

| Catalog collection | Observed definition |
| --- | --- |
| Relations and columns | Qualified table name, kind, persistence, access method, options, partition and row-security flags. Each column includes its ordinal, name, PostgreSQL type, nullability, identity mode, generated flag, dimensions, collation and deparsed default. |
| Constraints and indexes | Names, kinds, validated/enforced and deferrability flags, deparsed constraint and index definitions, index readiness and validity. Foreign key definitions include both ends and their actions. |
| Triggers and rules | Enabled state, definition and owning relation. Internal FK triggers use the owning constraint, event and function signature. PostgreSQL generates their physical names from catalog IDs. |
| Policies and inheritance | Role names, policy command and expressions, permissive flag, ordered parent/child relation. |
| Sequences | Qualified name, data type, increment, bounds, start, cache, cycle, owning table and column. The fingerprint covers the definition. Seeded upgrade tests check stored business values separately. |

The [pinned query](../toolchain/postgres-schema.mjs) fixes the search path and sorts rows within each collection by their PostgreSQL JSONB text under the C collation. The verifier sorts object keys recursively and hashes the UTF-8 bytes of `JSON.stringify({ version: 1, catalog })` with SHA-256. Physical OIDs and running sequence values are excluded. The accepted journal binding names its stable columns and expected rows. The verifier compares those rows in column order. It reads the primary node-pg-migrate journal again in the same snapshot with `ORDER BY run_on, id`, exactly as the runner reads it. The separate `appliedOrder` field contains the names in execution order and must match the verified Git inventory. Timestamps and physical row IDs stay out of the receipt. Unknown application types, standalone sequences, routines and unsupported relation kinds produce incomplete evidence.

The [migration inventory](../toolchain/postgres-migrations.mjs) records the adopted store, directory, versioned path, regular-file mode and SHA-256 of each committed input. It orders filenames using numeric prefixes and the pinned migrator's 17-digit UTC timestamp convention. Duplicate versions, nested or unexpected directory entries and modified base inputs block preparation. The historical library entry point has verified static dependencies on its SQL and seed JSON. New additions use the [additive SQL grammar](../toolchain/postgres-ddl.mjs).

Run `node --test profiles/greenfield/test/schema-transition.test.mjs` after installing the toolchain dependencies. The suite uses a disposable PostgreSQL 18 container and exercises the reference digests, clean and seeded paths, repeated migrations, failed batches and catalog drift.

### Scoped readers and attempt recovery

Harness 0.3.2 adds two optional UOW-01 bindings. The order fixture shows the complete protected recipe, its TypeScript source selectors and PostgreSQL grants. The checker verifies the exact candidate source lines against Git. A changed call site needs a corresponding reviewed binding. [Synthetic order](fixture/order/order.mjs)

A reader declares `access: "read"`, its owned `reads`, a repository selector and the public operation on the callback-scoped session. Each conflict recipe binds the same owner, operation, call site and locking query. Its two outcomes specify the returned result and durable state. The branches of `compatibleReaders` use different attempt keys on the same quoted rows and specify the combined state. PostgreSQL must show the expected blocker for each contested update and allow both shared readers to hold their selections together. A reader needs the SELECT and row-lock privileges used by the bound SQL. A retained port must refuse before dispatch both during completion and afterwards.

For claim-first recovery, `shared.recovery.claim` names the owner, INSERT site and SQL, key column, zero-based parameter index and locking lookup site. The recovery binding identifies the attempt argument, table, lookup parameter, returned key field and non-key `terminalColumns`. The locking query must return each terminal column. The observer must expose it under the physical column name. The worker compares those fields to the committed row for the branch and records the equality results. Each committed branch binds `replayResult`. One ordinary heap table, one VALUES row, a unique attempt key, built-in column types, characterized constraints and side-effect-free inputs form the supported subset. With a targetless DO NOTHING, every additional unique index must be ruled out for the actual values. An ordinary nullable unique index can be ruled out by NULL. Unclassified defaults, triggers, rules, expressions, indexes and catalog objects leave the attempt unverified.

An observed reader write, escaped transaction, wrong key or repeated business effect blocks with exit 1 when the required observations are complete. Unresolved attribution, an unproved conflict arbiter, a missing count or an unobserved barrier yields exit 2. A mixed report retains its confirmed findings. Existing writer-only and lookup-first recipes continue using their original expectations.

The version 2 receipt tags ordered dispatches and completions with the revision-bound run identity. It records counts, parameter/key matches, permitted NULL positions, and run-local backend, transaction and selection labels. Concurrent command receipts distinguish the first and second client. The target driver reconstructs static sites, ownership and branches from Git. The join replays every required observation against that plan and the independently fingerprinted migrated catalog. The two fixed historical distributions retain their original evidence format.

For an isolated qualification install, run `node profiles/greenfield/start/setup.mjs install-uow /tmp/uow-checker` with a new directory. The [accepted distribution manifest](uow-candidate.json) pins both archives by SHA-256. With a disposable PostgreSQL 18 database selected by `HARNESS_POSTGRES_URL` (database name ending in `_test`), use `node profiles/greenfield/transitions/rehearse.mjs --scenario order --out /tmp/uow-trial --checker /tmp/uow-checker`. The scoped-order-recovery CI job installs the browser and example dependencies and runs the same command. Each project reviews adoption of this distribution and its own bindings separately.

For non-text terminal fields, the worker observes the PostgreSQL text-protocol values alongside the application's normal decoding. It compares bigint, bytea, timestamp and supported scalar types inside PostgreSQL. Project an int8 as text in the independent observer when its value exceeds the JavaScript safe integer range. A missing lossless measurement is incomplete. An already recovered, effect-free attempt may end with either COMMIT or ROLLBACK.

### Database-assigned order numbers and times

Harness 0.3.3 supports an optional `shared.persistedReceipt` on a shared transaction. Each attempt resolves through the unique key of its locked attempt row and its stored foreign key to one order. The selected order supplies the public number and creation time. The expected state independently specifies the business amount and status. Mark dynamic fields in the response and related rows with the named successful branch, source field and encoding. The two synthetic orders in the [complete recipe](fixture/receipt/trial.mjs) each reference their own customer and delivery rows.

Choose `identity` for direct keys or `sha256-utf8-hex` when the database stores a digest of a UTF-8 argument. Project bigint as decimal text. Use `exact` for database timestamps and `utc-ms` for a public UTC millisecond representation. Bind the allocating INSERT to its Git source. A protected read-only connection observes all affected tables together. A filtered projection also needs a whole-table census of the same unique keys. The coordinator runs both allocation orders and retries both keys against the existing population. Proof version 3 lets the CI join repeat these comparisons from the Git plan and the recorded statements, snapshots and public responses.

Install the [accepted 0.3.3 distribution](persisted-release.json) with `node profiles/greenfield/start/setup.mjs install-receipts /tmp/receipt-checker`. With a disposable PostgreSQL 18 database in `HARNESS_POSTGRES_URL`, run `node profiles/greenfield/transitions/rehearse.mjs --scenario receipt --out /tmp/receipt-trial --checker /tmp/receipt-checker`. The output distinguishes complete conformance (0), observed violations (1) and incomplete evidence (2). In an incomplete report, inspect confirmed violations as well. Each consuming project approves adoption and its own binding separately.

### Composite order references in 0.3.4

For an attempt with `FOREIGN KEY (order_number, channel) REFERENCES public.orders(order_number, channel)`, keep the existing receipt binding to `order_number`. The order number needs a primary or unique key of its own. A validated and enforced FK must map the two bound columns at the same position, with its referential triggers active for normal writes. Under MATCH SIMPLE every companion referencing column needs a validated and enforced NOT NULL constraint. Under MATCH FULL a non-null order reference requires all its companions to be present. These rules qualify the receipt source. Attempt claiming, generated values, retries and the rest of UOW-01 retain their separate checks.

Use Node 24 and a fresh directory to install the [0.3.4 distribution](composite-receipt-release.json). Run the trial against a disposable PostgreSQL 18 database using the environment described above.

```sh
node profiles/greenfield/start/setup.mjs install-composite-receipts /tmp/checker-034
node profiles/greenfield/transitions/rehearse.mjs --scenario composite-receipt --out /tmp/receipt-034 --checker /tmp/checker-034
```

For adoption, use the installed `runner.json`, driver shrinkwrap and toolchain fingerprints through the project's normal distribution review and pin the kit revision in CI. Once the project adopts the pin, `install-project` selects both matching archives automatically.

### Review readiness in 0.3.5

Record the implementation check as usual. The independent verdict names the implementation, the separate evidence commit and the digest of the complete recorded report. At readiness the checker reconstructs each persisted-receipt plan from the appropriate Git tree and replays its observations using the pinned toolchain. A generated creation time can differ across executions. Within each execution the receipt must match its own attempt and saved order. SQL, dispatch, participants, stable business facts and unrelated transaction checks still participate in the comparison. The same rule applies at archive and when comparing independent captures of the next baseline. A confirmed mismatch returns 1. Incomplete proof returns 2, with separately confirmed mismatches retained.

On Node 24, install the [0.3.5 package pair](readiness-release.json) from a pinned kit checkout into a fresh directory:

```sh
node profiles/greenfield/start/setup.mjs install-readiness /tmp/checker-035
```

For the full rehearsal, set `HARNESS_POSTGRES_URL` to a disposable PostgreSQL 18 database ending in `_test`, set `PLAYWRIGHT_BROWSERS_PATH` to the matching browser installation, and run:

```sh
node profiles/greenfield/transitions/rehearse.mjs --scenario reviewed-receipt --out /tmp/receipt-readiness --checker /tmp/checker-035
```

A consumer adopts the driver, shrinkwrap, toolchain fingerprints and kit pin through its distribution review. A feature started on an older checker must supply evidence and independent review for its actual adopted base and implementation. Preserve historical reports with their original pins.
