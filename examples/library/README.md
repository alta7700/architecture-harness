# Library desk

Run a small Russian-language library desk locally. Accept a physical copy, inspect a shelf and move the selected copy while keeping its inventory number. Two copies of the same book receive different inventory numbers. Catalog supplies book descriptions, and Storage supplies the list of shelves and their contents. The setup command seeds three shelves and four fictional titles into PostgreSQL. Reload the desk to see the current records.

## Start the application

Use Node 24, npm and PostgreSQL 18. From this directory, the following commands start a local database, apply the schema and reference collection, build the React screen and serve it alongside the API.

```sh
docker compose up -d --wait
npm ci
npm run db:migrate
npm run build
npm start
```

Open [the library desk](http://127.0.0.1:4317/). Click **Принять экземпляр**, choose a title and shelf, then click **Принять**. Repeat for the same title. Reload the shelf to see both `CP-` numbers. Choose **Перенести** on a copy card, select a different shelf and confirm. A full destination or stale source leaves the placement intact. If the response is lost, the desk reads the shelves before offering another move. Each shelf begins empty. Re-running setup or restarting the application preserves the copies. Compose keeps the database in a named volume.

To use an existing local PostgreSQL instance, create a database owned by the application role and export its connection string as `DATABASE_URL` before running setup and start. `PORT` overrides the HTTP port. The server binds to loopback.

## Deploy database changes

Run commands from this library directory. Install the release lock with `npm ci --include=dev` on the migration host so the TypeScript entry point and the pinned node-pg-migrate runner are available. Select the target with `DATABASE_URL`. The Compose default selects the local `library` database on port 55435.

- **First deployment.** Once PostgreSQL is ready, run `npm run db:migrate` before starting the server. Migration 001 creates the schema and seeds the initial collection.
- **Upgrade.** Install the new release and point `DATABASE_URL` at the existing database. Run the same `npm run db:migrate` command and wait for exit 0 before starting the updated server. A nonzero exit stops deployment. Once the cause is resolved, rerun the command. Completed versions are skipped. The legacy `npm run db:setup` and direct setup script use the same path.

Add the next ordered file under [db/migrations](db/migrations), for example `002-add-index.sql`. Use a unique numeric prefix and transactional SQL. Use a new version for a change to an applied migration. The runner records applied names in `public.library_versions`. When adopting the old v1 database it verifies the legacy digest and schema and preserves the live collection. Keep [the original SQL](db/001-baseline.sql) byte-for-byte. Its digest and the legacy history are checked on each invocation.

## Check code and formatting

Run these commands from the library directory after `npm ci`. The local Biome version and [configuration](biome.json) cover authored JavaScript, TypeScript and TSX in the applications, scripts, migrations and tests. The generated API client and OpenAPI document have their own freshness check.

| Command | Effect |
| --- | --- |
| `npm run lint` | Report code defects. Leaves the source untouched. |
| `npm run format:check` | Check formatting and fail on differences. Leaves the source untouched. |
| `npm run format` | Apply formatting to the working tree. Review the diff before committing. |

## Public operations

| Operation | Observable result |
| --- | --- |
| `POST /v1/copies` with `{"bookId":"BK-101","shelfId":"A-01"}` | 201 with the new copy ID, book ID and shelf ID. A full shelf returns 409 with `SHELF_FULL`. An unknown book or shelf returns 404. A 500 response leaves the outcome unconfirmed. The screen refreshes the selected shelf before a new intake. |
| `POST /v1/copies/{copyId}/move` with `{"expectedSourceShelfId":"A-01","destinationShelfId":"B-02"}` | 200 with the existing copy ID and destination shelf ID after commit. A stale source returns 409 `COPY_MOVED`. A full destination returns 409 `SHELF_FULL` and the copy stays on its source. Equal shelves or malformed input return 400, an unknown copy or destination returns 404. After a technical failure, read both shelves before attempting another move. |
| `GET /v1/books` | 200 with book ID, title and author for every catalog entry, ordered by book ID. |
| `GET /v1/shelves` | 200 with shelf ID, display name and capacity, ordered by shelf ID. |
| `GET /v1/shelves/A-01` | 200 with the shelf ID, name, capacity and its physical copies, newest first. An unknown shelf returns 404. |

An empty directory returns 200 with an empty array. All five operations declare `500 SERVICE_UNAVAILABLE`. Before sending intake, the desk records the destination in tab storage. This protects a reload while the response is pending. A confirmed response clears the record. After an uncertain response a fresh successful contents read clears it. Switching shelves or a failed reconciliation keeps that destination pending. After inspecting the shelf the operator can deliberately submit another intake.

## Follow an intake through the application

| Step | Where to read | What happens |
| --- | --- | --- |
| HTTP | [Storage HTTP routes](apps/api/src/modules/storage/presentation/http/routes.ts) | Parse the request, invoke intake and map its outcome to an HTTP response. |
| Application | [Accept a copy](apps/api/src/modules/storage/application/accept-copy.ts) | Check the title through Catalog's public lookup. Enter Storage's Unit of Work, load the destination under lock, apply its shelf rule and persist the permitted placement. |
| Domain | [Shelf placement](apps/api/src/modules/storage/domain/shelf.ts) | A known title can have several physical copies. Each new copy consumes one place. A full shelf refuses it. This rule uses plain TypeScript. |
| Owner adapter | [Storage Unit of Work](apps/api/src/modules/storage/infrastructure/postgres-unit-of-work.ts) and [repository](apps/api/src/modules/storage/infrastructure/postgres-shelf.ts) | Build the intake repository over one scoped SQL session. Map the domain outcome to commit or rollback. The use case sees only its two repository operations. |
| Shared Unit of Work | [Unit of Work factory](apps/api/src/infrastructure/postgres/unit-of-work.ts) | Build only the owner's repository. Revoke its SQL access when the application callback settles, before asking the owner how the transaction should finish. |
| Shared infrastructure | [PostgreSQL transactions](apps/api/src/infrastructure/postgres/transactions.ts) | Check out one connection, expire the SQL capability at callback exit, finish the transaction and dispose of an uncertain connection after a lost acknowledgement. |
| Assembly | [Storage bootstrap](apps/api/src/app/bootstrap/storage.ts) | [The composition root](apps/api/src/app/bootstrap/library.ts) constructs Catalog and the transaction runner once. Storage assembly injects that Catalog's public lookup into Storage. The HTTP registry receives the resulting operations. |

Catalog registers its own [book directory](apps/api/src/modules/catalog/presentation/http/routes.ts). The [app registry](apps/api/src/app/routes.ts) mounts both public registrations. The [pool factory](apps/api/src/infrastructure/postgres/pool.ts) and the [process entry](apps/api/src/app/server.ts) handle connection setup and shutdown. Shelf reads use an independent query. The React client uses types generated from the registered Hono/Zod API. Regenerate the OpenAPI document and client types with `npm run contracts`. The generator registers the same routes with inert application operations. It can run with the database offline.

## Verify the baseline

Create a separate, disposable database owned by the application role. Its name must end in `_test`. Each writing test allocates its own uniquely identified shelves and books. Use the existing seed for lookups and navigation. Start Compose and install the pinned dependencies as above, then run the database creation command once.

```sh
docker compose exec -T db createdb -U library library_test
export DATABASE_URL=postgresql://library:library@127.0.0.1:55435/library_test
npm run db:migrate
npm run lint
npm run format:check
npm run contracts -- --check
npm run build
npx --no-install playwright install chromium
npm test
```

The migration suite creates and drops uniquely named disposable databases. Compose's local test role can create them. With a restricted application role, set `MIGRATION_TEST_ADMIN_URL` to a test-cluster role that can create a database owned by the application role and drop it afterwards. The PostgreSQL and browser application suites use the existing test database. For the upgrade fixture, run from the Harness checkout with its adjacent Git bundle, or from the standalone library clone with comparison commit `bdea48a79fd2dfe83bf2829f6df7c7b6e3db932d` available. The historical API and setup run from that Git tree.

Run these commands from this library directory. With Node 24 and `npm ci` complete, the domain, application, HTTP and architecture suites run offline.

| Command | Where to add a test | Additional prerequisites and what it observes |
| --- | --- | --- |
| `npm run test:domain` | [unit/domain](test/unit/domain) | None. The pure shelf rule accepts its last space and refuses a full shelf. |
| `npm run test:application` | [unit/application](test/unit/application) | None. Explicit fake lookup, Unit of Work and repository ports record the real command's call sequence and result. |
| `npm run test:postgres` | [integration/postgres](test/integration/postgres) | Initialized disposable PostgreSQL and loopback HTTP. Real repositories, lock contention, callback lifetime, commit acknowledgement, query-side state and migration replay. |
| `npm run test:http` | [contract/http](test/contract/http) | Migrated test PostgreSQL for public placement checks. Also exercises controlled operations, status, payload, inventory and offline schema generation. |
| `npm run test:e2e` | [e2e/react](test/e2e/react) | Initialized disposable database, production web build, loopback and Playwright Chromium. Drives the library desk and reads back persisted copies. |
| `npm run test:architecture` | [architecture](test/architecture) | None. Resolve imports against both compiler configurations, compare source and emitted edges, and exercise the adverse controls. |
| `npm run test:tooling` | [tooling](test/tooling) | Disposable databases, the historical Git tree, upgrade and rollback controls, independent lint and format failures. |

`npm test` runs all seven scripts and propagates a failing exit. The **Library intake and shelf view** CI job installs locked dependencies, runs both code-quality checks, checks generated files, typechecks both projects, builds the browser bundle, initializes PostgreSQL 18.3, installs Chromium with its system dependencies and runs `npm test`. A separate step verifies the profile migration bindings on both engines. The [test support files](test/support) guard the connected database name before fixture writes, track the IDs allocated to each case, clean them up and close pools, servers and browsers. Tests that hold transaction acknowledgements release their own barriers. SQL and browser assertions live alongside each scenario.

The [regression map](test/README.md) traces the 23 cases from the previous library revision to their current suites. The tests call the public HTTP operations over a real PostgreSQL database and use Chromium to accept two copies, refresh and switch shelves. They also repeat the migration, reopen an independent database connection and check the published route inventory. Intake inserts a copy and move updates its shelf. The move tests cover both writers competing for the last place.

The [transaction tests](test/integration/postgres/intake-transaction.test.ts) exercise a last-slot lock wait between two public requests, a failure after insert, a refusal after staged work, an expired repository, delayed commit acknowledgement and acknowledgement lost after a real commit. Two broken adapters insert outside the transaction or commit early on the same connection. The same fresh-read rollback assertion detects both leaked rows. A technical failure during commit can leave a copy on the shelf; check its contents before a new intake.

## Dependency map and checkpoint controls

The [executable import inventory](test/architecture/dependencies.test.ts) records direct TypeScript imports by file, including targets erased from JavaScript. It covers both application source roots, administrative scripts and executable migration files. Added or removed source files and changed import edges require updating this reference inventory. It is a test of this example. The installed greenfield profile and its independent write-site verification have separate adoption and evidence checkpoints.

| Production or administrative root | Imported capabilities and physical dependencies | Executable evidence |
| --- | --- | --- |
| Process and bootstrap | Node HTTP, pool creation, the server-local runner and public module factories. The Storage assembly wires the existing Catalog lookup. | Composition control exercises HTTP list and command lookup on one Catalog instance. A private adapter import from bootstrap fails the inventory. |
| HTTP registration and serving | Owner-local Hono/Zod routers, public registration factories and static files from the built client. Handlers call injected operations. | Served route inventory and live requests cover all five operations. Removing a route or its failure guarantee fails the corresponding assertion. |
| Catalog | The public factory builds its query adapter. The adapter uses the SQL capability and reads `catalog.books`. | Directory and intake share a Catalog instance. A disposable second owner writer binds its own repository through the same Unit of Work factory and runner, committing and rolling back on PostgreSQL. TypeScript rejects Storage writes through that callback. |
| Storage | The command imports its own shelf rule and declares the repository and Unit of Work ports. Private adapters implement the ports over scoped SQL. Storage owns `storage.copies` and `storage.shelves`. | Driver types in either inner layer fail the inventory. A capacity mutation preserves all imports but fails the full-shelf assertion. The transaction suite checks actual effects after commit and rollback. |
| Server-local PostgreSQL | The runner depends on erased driver contracts. Only pool creation loads the driver at runtime. The runner receives a completion decision and value from each owner adapter. | A dependency on Storage from the runner fails the inventory. A retained repository rejects queries after callback exit. |
| Database constraint | Storage's copy references the Catalog book by a non-cascading FK. This also protects the interval between a successful book lookup and copy insertion. Deleting a referenced book is refused. | The PostgreSQL fixture observes SQLSTATE `23503`, then reads the same book and copy. A future delete or ownership change must revisit this physical dependency. |
| React | React, CSS/fonts, the typed HTTP client and generated operation types. The browser joins book labels by ID and reads the destination before retrying uncertain intake. | A seed import fails the inventory. An unchanged browser build reflects database edits in both selectors, cards, navigation and headings. Delayed and failed reads block repeat submission through navigation. |
| Setup and contract tools | Setup reads the SQL migration and seed and connects to PostgreSQL. Contract generation reads the HTTP registry and writes OpenAPI and client types. | Repeated setup preserves copies. Generation checks freshness, and adding a database dependency to the generator fails the inventory. |

The tests distinguish import direction, physical data dependencies and observed behavior. The inventory covers explicit module references in the listed TypeScript roots. It does not infer SQL effects, prove transaction participation or inspect dependencies inside third-party packages. Those claims require the database and behavioral controls above.
