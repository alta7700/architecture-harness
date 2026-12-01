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
| `POST /v1/copies` with `{"bookId":"BK-101","shelfId":"A-01"}` | 201 with the new copy ID, book ID and shelf ID. A full shelf returns 409 with `SHELF_FULL`. An unknown book or shelf returns 404. |
| `GET /v1/shelves/A-01` | 200 with the shelf ID, name, capacity and its physical copies, newest first. An unknown shelf returns 404. |

Catalog owns the title records. Storage owns shelves, capacity and placement. Its intake factory receives Catalog's lookup in the Storage bootstrap. Each intake locks the destination shelf before counting and inserting. The React client uses types generated from the registered Hono/Zod API. Regenerate the OpenAPI document and client types with `npm run contracts`.

## Verify the baseline

Create a separate, disposable database owned by the application role. Its name must end in `_test`. The browser test needs two free slots on shelf A-01. With the provided Compose database, run the creation command once.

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
