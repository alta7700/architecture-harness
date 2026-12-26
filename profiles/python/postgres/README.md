# PostgreSQL qualification

The installed [job guard](../discovery/migrations.mjs) takes two immutable Git snapshots, protected history, reviewed additions and the trusted job continuation. Select the base and additions outside the candidate. Each job checks both inventories independently before invoking its continuation. Discovery also checks before either factory runs. Read only committed regular blobs. The supported layout uses one flat db/migrations directory, twelve-digit versions, lower-case names and no executable files. The runner materializes a fresh tree. Uncommitted files do not participate.

Use Dbmate 2.32.0 from [tools.sha256](../../../examples/python-library/tools.sha256) on a provisioned PostgreSQL 18 database, with DATABASE_URL set by the runner. From the verified copy run the same command before first start and before starting updated code.

```sh
DBMATE_NO_DUMP_SCHEMA=true dbmate migrate --strict
```

The version journal cannot detect an edited historical file. The [controls](../controls/migrations.mjs) exercise the installed gate for both job names and the earlier discovery entry point. No acceptance or application suite selection is implied.
