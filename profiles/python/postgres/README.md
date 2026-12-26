# PostgreSQL qualification

The installed [job guard](../discovery/migrations.mjs) takes two immutable Git snapshots, protected history, reviewed additions and the trusted job continuation. Select the base and additions outside the candidate. Each job checks both inventories independently before invoking its continuation. Discovery also checks before either factory runs. Read only committed regular blobs. The supported layout uses one flat db/migrations directory, twelve-digit versions, lower-case names and no executable files. The runner materializes a fresh tree. Uncommitted files do not participate.

Use Dbmate 2.32.0 from [tools.sha256](../../../examples/python-library/tools.sha256) on a provisioned PostgreSQL 18 database, with DATABASE_URL set by the runner. From the verified copy run the same command before first start and before starting updated code.

```sh
DBMATE_NO_DUMP_SCHEMA=true dbmate migrate --strict
```

The version journal cannot detect an edited historical file. The [controls](../controls/migrations.mjs) exercise the installed gate for both job names and the earlier discovery entry point. No acceptance or application suite selection is implied.

## Transition fixture and SQL subset

[The second migration](202612260002_titles.sql) is an additive synthetic review fixture. It adds only Catalog titles, keyed by copy ID, without a cross-owner cascade. The protected transition selects this installed file and its digest. It grants no adoption or permission to change the example. The failure control adds division by zero after DDL in a separate runner-only copy. Compare [Dbmate proof](schema.py) for an empty database, populated upgrade and rollback. The journal, catalog and all five business tables must survive repeated migration. Execution links retain the original server session, statement line and XID. PostgreSQL clears the virtual transaction on abort before logging the explicit rollback.

[Source extraction](source.py) covers direct repository calls in the first-loan layout. The operation uses the application port names and owning infrastructure directory. Inspect source spans, bind expressions and the Git blob and SHA-256 of each file. Use literal SQL or Path(__file__).with_name('query.sql').read_text() inside the owning infrastructure directory. Simple literal assignments, conditional expressions and closed concatenations expand to all alternatives. Prefer positional dollar parameters. An interpolated external scalar violates binding. An open identifier, escaped method, opaque loader or unknown operation leaves a gap. Complex scope, reflection, custom drivers and arbitrary Python data flow are outside the supported subset.

[Effects](effects.py) uses the installed libpg-query 18.3.0 grammar and a real prepare under the borrower role. Inspect role, effective search path, relation OID, actions and locks. The synthetic ownership map covers the five Lending tables and Catalog titles. Rules, inheritance, row security, functions, triggers and updating cascades may add hidden work. Report the first unresolved edge and keep any direct foreign write. [Fixtures](edges.py) exercise these gaps on a separate disposable catalog. No instrumentation of example tests supplies this proof.
