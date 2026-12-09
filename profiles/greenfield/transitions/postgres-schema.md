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
