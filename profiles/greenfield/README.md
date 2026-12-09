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

## Exercise the installed greenfield checker

The greenfield distribution has two npm archives. The driver contains the CLI and the graph analyzers. The toolchain contains the PostgreSQL, transaction and HTTP adapters with its own shrinkwrap. The project fixture starts from the library acceptance commit `175dc1d5` in the checked-in Git bundle. Its synthetic onboarding records have authority only inside that disposable repository.

From a Harness checkout use Node 24, Git, OpenSpec 2.2.0, Docker, the PostgreSQL client and an empty disposable PostgreSQL 18 database whose name ends in `_test`. Set `DATABASE_URL` to that database. The ownership controls use a disposable PostgreSQL account that can create and drop their individual test databases. Then run:

```sh
npm ci --ignore-scripts
npm ci --prefix profiles/greenfield/toolchain --ignore-scripts
npm ci --prefix examples/library --ignore-scripts
npm --prefix examples/library run db:migrate
export HARNESS_POSTGRES_URL="$DATABASE_URL" OWN01_REVIEW_ADMIN_URL="$DATABASE_URL"
node profiles/greenfield/test/installed.mjs
node profiles/greenfield/test/installed-controls.mjs
```

The first command after the environment setup packs both distributions, installs them into a new directory, clones the retained library, and exercises the installed CLI on Git commits. It writes the archives, producer revision, SHA-256 digests, JSON reports and diagnostics to `artifacts/greenfield` or `HARNESS_ARTIFACTS`. A package built from working changes is marked in the distribution record. GitHub Actions runs the same commands and retains the reports on failure. The [fixture bindings](test/library-profile/) identify the actual dual-workspace resolver, dataset owners, route registry, dependency lock, migration histories, command participants and disposable SQL observations.

For a project with an adopted distribution, verify both package archives against the project's reviewed SHA-256 values before installing. Point `HARNESS_GREENFIELD_TOOLS` at the separately installed tools package and `HARNESS_POSTGRES_URL` at the migrated verification database. Run these commands from the project checkout, passing full Git IDs:

```sh
architecture-harness check --base "$BASE" --head "$HEAD" --change "$CHANGE" --format json
architecture-harness gate apply --base "$BASE" --head "$HEAD" --change "$CHANGE" --format json
architecture-harness gate accept-readiness --base "$BASE" --head "$HEAD" --change "$CHANGE" --format json
architecture-harness gate archive --base "$BASE" --head "$HEAD" --change "$CHANGE" --format json
```

Apply checks the baseline public contract and the reviewed feature obligations before implementation. The feature check compares the actual operations with the accepted baseline and approved contract. Acceptance readiness also resolves the mechanical report, independent conformance verdict and warning dispositions. The archive gate follows maintainer acceptance to the reviewed model values and verifies the canonical requirements after relocation. The [installed fixture](test/installed.mjs) constructs the full receipt chain. Exit 0 means the selected condition passed, 1 signals a confirmed violation and 2 means verification is incomplete. An incomplete report retains any confirmed violations.

For one PostgreSQL database with feature-scoped additive migrations, see [verified schema transitions](transitions/README.md).
