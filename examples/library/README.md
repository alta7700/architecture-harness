# Library baseline

Run a small Russian-language library desk locally. Accept a physical copy of a title and inspect the contents of a shelf. Two copies of the same book receive different inventory numbers. Catalog supplies book descriptions, and Storage supplies the list of shelves and their contents. The setup command seeds three shelves and four fictional titles into PostgreSQL. Reload the desk to see the current records.

## Start the application

Use Node 24, npm and PostgreSQL 18. From this directory, the following commands start a local database, apply the schema and reference collection, build the React screen and serve it alongside the API.

```sh
docker compose up -d --wait
npm ci
npm run db:setup
npm run build
npm start
```

Open [the library desk](http://127.0.0.1:4317/). Click **Принять экземпляр**, choose a title and shelf, then click **Принять**. Repeat for the same title. Reload the shelf to see both `CP-` numbers. Each shelf begins empty. Re-running setup or restarting the application preserves the copies. Compose keeps the database in a named volume.

To use an existing local PostgreSQL instance, create a database owned by the application role and export its connection string as `DATABASE_URL` before running setup and start. `PORT` overrides the HTTP port. The server binds to loopback.

## Public operations

| Operation | Observable result |
| --- | --- |
| `POST /v1/copies` with `{"bookId":"BK-101","shelfId":"A-01"}` | 201 with the new copy ID, book ID and shelf ID. A full shelf returns 409 with `SHELF_FULL`. An unknown book or shelf returns 404. A 500 response leaves the outcome unconfirmed. The screen refreshes the selected shelf before a new intake. |
| `GET /v1/books` | 200 with book ID, title and author for every catalog entry, ordered by book ID. |
| `GET /v1/shelves` | 200 with shelf ID, display name and capacity, ordered by shelf ID. |
| `GET /v1/shelves/A-01` | 200 with the shelf ID, name, capacity and its physical copies, newest first. An unknown shelf returns 404. |

An empty directory returns 200 with an empty array. All four operations declare `500 SERVICE_UNAVAILABLE`. Before sending intake, the desk records the destination in tab storage. This protects a reload while the response is pending. A confirmed response clears the record. After an uncertain response a fresh successful contents read clears it. Switching shelves or a failed reconciliation keeps that destination pending. After inspecting the shelf the operator can deliberately submit another intake.

## Follow an intake through the application

| Step | Where to read | What happens |
| --- | --- | --- |
| HTTP | [Registered routes](apps/api/src/app.ts) | Parse the request, invoke intake and map its outcome to an HTTP response. |
| Application | [Accept a copy](apps/api/src/storage/application/accept-copy.ts) | Check the title through Catalog's public lookup. Enter Storage's Unit of Work, load the destination under lock, apply its shelf rule and persist the permitted placement. |
| Domain | [Shelf placement](apps/api/src/storage/domain/shelf.ts) | A known title can have several physical copies. Each new copy consumes one place. A full shelf refuses it. This rule uses plain TypeScript. |
| Owner adapter | [Storage Unit of Work](apps/api/src/storage/infrastructure/postgres-unit-of-work.ts) and [repository](apps/api/src/storage/infrastructure/postgres-shelf.ts) | Build the intake repository over one scoped SQL session. Map the domain outcome to commit or rollback. The use case sees only its two repository operations. |
| Shared infrastructure | [PostgreSQL transactions](apps/api/src/infrastructure/postgres/transactions.ts) | Check out one connection, expire the SQL capability at callback exit, finish the transaction and dispose of an uncertain connection after a lost acknowledgement. |
| Assembly | [Storage bootstrap](apps/api/src/bootstrap/storage.ts) | [The composition root](apps/api/src/bootstrap/library.ts) constructs Catalog and the transaction runner once. Storage assembly injects that Catalog's public lookup into Storage. The HTTP registry receives the resulting operations. |

The query side reads shelf contents independently. The React client uses types generated from the registered Hono/Zod API. Regenerate the OpenAPI document and client types with `npm run contracts`. The generator registers the same routes with inert application operations. It can run with the database offline.

## Verify the baseline

Create a separate, disposable database owned by the application role. Its name must end in `_test`. The browser test needs two free slots on each of shelves A-01 and B-02. With the provided Compose database, run the creation command once.

```sh
docker compose exec -T db createdb -U library library_test
export DATABASE_URL=postgresql://library:library@127.0.0.1:55435/library_test
npm run db:setup
npm run contracts -- --check
npm run build
npx playwright install chromium
npm test
```

The tests call the public HTTP operations over a real PostgreSQL database and use Chromium to accept two copies, refresh and switch shelves. They also repeat the migration, reopen an independent database connection and check the published route inventory. The baseline's only placement-changing operation is intake.

The [transaction tests](test/unit-of-work.test.ts) exercise a last-slot lock wait between two public requests, a failure after insert, a refusal after staged work, an expired repository, delayed commit acknowledgement and acknowledgement lost after a real commit. Two broken adapters insert outside the transaction or commit early on the same connection. The same fresh-read rollback assertion detects both leaked rows. A technical failure during commit can leave a copy on the shelf; check its contents before a new intake.

## Dependency map and checkpoint controls

The [executable import inventory](test/dependencies.test.ts) records direct TypeScript imports by file, including targets erased from JavaScript. It covers both application source roots and both administrative scripts. Added or removed source files and changed import edges require updating this reference inventory. It is a test of this example. The installed greenfield profile and its independent write-site verification have separate adoption and evidence checkpoints.

| Production or administrative root | Imported capabilities and physical dependencies | Executable evidence |
| --- | --- | --- |
| Process and bootstrap | Node HTTP, pool creation, the server-local runner and public module factories. The Storage assembly wires the existing Catalog lookup. | Composition control exercises HTTP list and command lookup on one Catalog instance. A private adapter import from bootstrap fails the inventory. |
| HTTP registration and serving | Hono/Zod, erased public operation types, static files from the built client. Handlers call injected operations. | Served route inventory and live requests cover all four operations. Removing a route or its failure guarantee fails the corresponding assertion. |
| Catalog | The public factory builds its query adapter. The adapter uses the SQL capability and reads `catalog.books`. | Directory and intake share a Catalog instance. A disposable second owner writer uses its own repository over the same runner, committing and rolling back on PostgreSQL. TypeScript rejects Storage writes through that callback. |
| Storage | The command imports its own shelf rule and declares the repository and Unit of Work ports. Private adapters implement the ports over scoped SQL. Storage owns `storage.copies` and `storage.shelves`. | Driver types in either inner layer fail the inventory. A capacity mutation preserves all imports but fails the full-shelf assertion. The transaction suite checks actual effects after commit and rollback. |
| Server-local PostgreSQL | The runner depends on erased driver contracts. Only pool creation loads the driver at runtime. The runner receives a completion decision and value from each owner adapter. | A dependency on Storage from the runner fails the inventory. A retained repository rejects queries after callback exit. |
| Database constraint | Storage's copy references the Catalog book by a non-cascading FK. This also protects the interval between a successful book lookup and copy insertion. Deleting a referenced book is refused. | The PostgreSQL fixture observes SQLSTATE `23503`, then reads the same book and copy. A future delete or ownership change must revisit this physical dependency. |
| React | React, CSS/fonts, the typed HTTP client and generated operation types. The browser joins book labels by ID and reads the destination before retrying uncertain intake. | A seed import fails the inventory. An unchanged browser build reflects database edits in both selectors, cards, navigation and headings. Delayed and failed reads block repeat submission through navigation. |
| Setup and contract tools | Setup reads the SQL migration and seed and connects to PostgreSQL. Contract generation reads the HTTP registry and writes OpenAPI and client types. | Repeated setup preserves copies. Generation checks freshness, and adding a database dependency to the generator fails the inventory. |

The tests distinguish import direction, physical data dependencies and observed behavior. The inventory covers explicit module references in the listed TypeScript roots. It does not infer SQL effects, prove transaction participation or inspect dependencies inside third-party packages. Those claims require the database and behavioral controls above.
