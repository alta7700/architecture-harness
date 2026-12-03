# Project migration bindings

During onboarding, record the project's reviewed PostgreSQL and SQLite store inventory and its migration binding for each PostgreSQL or SQLite store in `.architecture/migrations.json`. This check can run before the full greenfield runner is adopted. The [library binding](../../examples/library/.architecture/migrations.json) and [SQLite fixture](test/fixture/.architecture/migrations.json) show the format. The store ID links the inventory to a binding. The binding names the package pin, one versioned migration input, the npm script, its target environment variable, a table it creates and the corresponding applied-version record.

From the Harness checkout run `node profiles/greenfield/verify-migrations.mjs <project-directory>` after installing the project's lock with `npm ci`. For PostgreSQL, supply the store's probe URL in its `targetEnv` variable and put `psql` on PATH. Use a fresh, empty disposable database whose name ends in `_test`. Each PostgreSQL store needs its own target. SQLite gets a new temporary file for each store. The probe copies the project, applies earlier numbered migrations and verifies that the application table is absent. A unique failing statement in the selected file confirms that the project command reads it through the pinned tool. With the original bytes restored, the command runs through the selected version. At this boundary the application table must exist and exactly that version must have been added to history. The probe then runs the complete release on the same target and verifies both observations again. Each invocation must load the recorded package entry. Migration history and application data have distinct tables. It removes its temporary SQLite file. The caller owns cleanup of the PostgreSQL target.

The current npm adapters recognize node-pg-migrate on PostgreSQL and Dbmate on PostgreSQL or SQLite. Other tool bindings require a compatible adapter. The report lists each store, pin, command and observed migration on success. Missing or ineffective bindings return incomplete verification (exit 2). The check assumes a reviewed store inventory and project command.

To reproduce the profile tests, install the library dependencies and follow its test database instructions. Then run the commands below from the Harness root. They exercise the actual library binding, a dual-engine project and failures with a missing tool binding, incompatible engine, absent effect, incorrect destination or incorrect history.

```sh
npm ci --prefix profiles/greenfield/test/fixture
node --test profiles/greenfield/test/migrations.test.mjs
```

## Locate workspace candidates in a project revision

Build the Harness with `npm ci` and `npm run build`, or install its candidate tarball. From the project Git checkout run `architecture-harness onboard --revision <full-commit-id> --format json`. For a built checkout, use `node /path/to/architecture-harness/dist/driver/cli.js` in place of `architecture-harness`. The command reads Git blobs, emits JSON and makes no project edits. It reports npm workspace manifests, `src` roots, TypeScript resolver settings, lock identity and candidate entry calls with source positions. It recognizes named imports of the Hono Node server and React DOM mount operations, including local aliases. Inspect these candidates during onboarding. A nested example, alternate entry or a project with other conventions can require an explicit choice.

Exit 0 means the discovery step found a single candidate for each role in distinct workspaces. Missing or ambiguous evidence returns exit 2 with the question to resolve. Owners, transaction participation, API coverage, approved toolchain and the project adoption decision belong to the subsequent reviewed binding and feature check.
