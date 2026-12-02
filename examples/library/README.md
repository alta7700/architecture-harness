# Library baseline

Run a small Russian-language library desk locally. Accept a physical copy of a title and inspect the contents of a shelf. Two copies of the same book receive different inventory numbers. The three shelf choices and four fictional titles come from the fixed reference collection in `db/collection.json`. Shelf occupancy and copy identifiers on the screen come from PostgreSQL through the HTTP API.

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
| `GET /v1/shelves/A-01` | 200 with the shelf ID, name, capacity and its physical copies, newest first. An unknown shelf returns 404. |

## Follow an intake through the application

| Step | Where to read | What happens |
| --- | --- | --- |
| HTTP | [Registered routes](apps/api/src/app.ts) | Parse the request, invoke intake and map its outcome to an HTTP response. |
| Application | [Accept a copy](apps/api/src/storage/application/accept-copy.ts) | Check the title through Catalog's public lookup. Enter Storage's Unit of Work, load the destination under lock, apply its shelf rule and persist the permitted placement. |
| Domain | [Shelf placement](apps/api/src/storage/domain/shelf.ts) | A known title can have several physical copies. Each new copy consumes one place. A full shelf refuses it. This rule uses plain TypeScript. |
| Persistence | [Unit of Work](apps/api/src/storage/infrastructure/postgres-unit-of-work.ts) and [repository](apps/api/src/storage/infrastructure/postgres-shelf.ts) | Bind the repository to one active transaction on one connection. Lock the shelf before reading occupancy and wait for commit before reporting success. Discard an uncertain connection if acknowledgement is lost. |
| Assembly | [Storage bootstrap](apps/api/src/bootstrap/storage.ts) | Wire Catalog's public lookup, the PostgreSQL Unit of Work and the read-only shelf query. |

The query side reads shelf contents independently. The React client uses types generated from the registered Hono/Zod API. Regenerate the OpenAPI document and client types with `npm run contracts`.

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
