# A static public storefront with an owned API

Select this profile for a Hono/OpenAPI and PostgreSQL application with an indexable Astro frontend. It supports the site alone or alongside a separate React workspace. The reference serves a public book catalog, product pages, an edition-specific category filter and a sitemap. Catalog owns all product data. The site reads its public API through a generated Hey API Fetch SDK. Storage retains the reference library's actual PostgreSQL commands and Unit of Work.

## Connect a project

Use a separate full Harness checkout at the reviewed kit commit. Set `HARNESS` to that checkout and `PROJECT` to the consumer repository. Each real project reviews its own initial application, settings and feature obligations.

```sh
KIT="$HARNESS/profiles/greenfield/start"
CHECKER="$(mktemp -d)/checker"
node "$KIT/setup.mjs" doctor
node "$KIT/setup.mjs" install-astro "$CHECKER"
node "$KIT/run.mjs" onboard --project "$PROJECT" --head "$(git -C "$PROJECT" rev-parse HEAD)" --checker "$CHECKER"
```

The installer builds both npm archives from the [release producer and SHA-256 pins](release.json) before it installs them. The original `install` command still selects the React library's adopted producer. The Astro qualification locks Astro 5.18.2, Hey API 0.99.0, TypeScript 5.9.3 and Playwright 1.63.0. The project's manifests and lock supply the actual tool versions for its own adoption.

For the site bind the actual Astro config, static routes including endpoints, build and browser adapters, named operations per entry, committed SDK directory, canonical origin and owned API path. Bind static assets and compiler inputs, including the pinned Astro tsconfig preset. Protect the proof scripts, generator settings, manifests and Nx task declarations before admission. Review the backend ownership, migrations and scoped SQL probes for this project. A candidate cannot select new settings or a new checker by changing its own branch. [Settings field guide](../start/bindings.md)

Use different client instances for the build and browser. The build obtains its base URL and optional credential from the environment. The browser uses its own origin and selects the public edition embedded in the HTML. The reference host proxies public reads using an edition- and category-specific cache key. Both environments call named SDK functions. Only the dedicated generated directory belongs to the generator.

## Generate and check the contract

From the prepared reference consumer:

```sh
npm run contracts
npm run contracts -- --check
npm run check -w @library/storefront
```

The first command renders the mounted Hono registry, regenerates the OpenAPI and writes the entire SDK. The second compares the committed file set and bytes without editing the project. Both also maintain the existing types for a separately built React client. The independently installed contract worker renders the accepted registry in a disposable container, regenerates from the lock offline and compiles actual callers against the fresh output. The report names a differing file, source diagnostic or missing evidence. The graph and PostgreSQL checks run on the same pair of Git commits.

## Exercise both CI reports

From the reviewed kit run `node "$KIT/setup.mjs" workflow-astro` and commit its output to the consumer's `.github/workflows/architecture.yml` at settings adoption. The template checks proposed features against the repository default branch (normally `dev`). It downloads the two job reports and verifies the served files before publishing the required project status. Production promotion is a separate delivery decision.

Use separate disposable environments for the installed driver and application. Select a dedicated PostgreSQL database ending in `_test`. From the clean project base install the accepted npm lock and run the [migration wrapper](../start/migrate.mjs). Set `BASE` to the admitted feature checkpoint and `HEAD` to the candidate commit. The actor checking out the project supplies these IDs. Keep generated evidence outside the checkout.

```sh
export DATABASE_URL="$HARNESS_POSTGRES_URL"
export HARNESS_CHECKER="$CHECKER"
mkdir -p "$OUT"
node "$KIT/run.mjs" check --project "$PROJECT" --base "$BASE" --head "$HEAD" > "$OUT/architecture.json"
node "$HARNESS/profiles/greenfield/delivery/nx/run.mjs" --project "$PROJECT" --base "$BASE" --head "$HEAD" --report "$OUT/application.json"
node "$HARNESS/profiles/greenfield/astro/join.mjs" "$PROJECT" "$BASE" "$HEAD" "$OUT/application.json" "$OUT/architecture.json" "$OUT/application.json.site"
```

The site's target produces both a receipt and the served directory. Preserve dotfiles when moving the directory between jobs. The join recomputes a digest from sorted path names, lengths and file bytes, checks both reports against Git, the adopted runner and the same base and head. A stylesheet selects site checks, lint and formatting. A shared response change selects regeneration and affected frontends. Unknown inputs select the full inventory. For checks unrelated to the site, the normal Nx report records the selected targets; a storefront release needs evidence from the served artifact.

## Rehearse the reference

Choose a fresh output directory for each layout. Set `LAYOUT` to `astro` or `mixed`. The rehearsal derives its consumer from the accepted library Git bundle, with synthetic owners, decisions and data. Node 24, npm, Git, Docker, the PostgreSQL client and Playwright Chromium are required.

```sh
ASTRO="$HARNESS/profiles/greenfield/astro"
node "$ASTRO/rehearse.mjs" --out "$OUT" --checker "$CHECKER" --layout "$LAYOUT" --prepare-only
(cd "$OUT/consumer" && npm run db:migrate && node_modules/.bin/playwright install chromium)
node "$ASTRO/rehearse.mjs" --out "$OUT" --checker "$CHECKER" --layout "$LAYOUT" --cases baseline,style,api,foreign-write,unknown-owner,uow-escape
node "$ASTRO/application.mjs" "$OUT" style,api
node "$ASTRO/replay.mjs" "$OUT" "$CHECKER"
```

### Portable receipts and lifecycle replay

The 0.2.1 Astro distribution preserves the compiler's ordered file inventory and configuration alongside the dependency-cruiser diagnostics. Use the [installed evidence procedure](../start/decisions.md) for a real project. Keep the original raw report. A change of checker requires its own settings review and a fresh baseline.

The last command above uses OpenSpec 2.2.0 and the disposable fixture database. It creates a new local clone of the synthetic catalog, verifies the baseline, Apply and style change, and records the portable evidence. It exercises acceptance readiness, model sync, archive, native relocation and a second archive check. It then independently rehashes two changed inventories and a malformed receipt. The first two controls must block comparison (exit 1). The invalid path must make the review incomplete (exit 2). The command writes the raw reports and a summary in `$OUT/replay.json`. All decisions in that history are synthetic.

Set `PLAYWRIGHT_BROWSERS_PATH` to the same absolute cache directory during browser installation and the Nx run. From the consumer, `node scripts/exercise.mjs --controls` builds two public catalog editions against a real Hono server. It validates raw HTML without JavaScript, the sitemap, canonical and robots rules, links, hero and HTTP 404. Chromium checks the filter and retry, cached edition A in an existing tab, edition B in a new tab and the 410 result when A expires. Preview and production serve the same bytes with their configured indexing headers. The receipt includes browser version, viewport, cold initial JavaScript transfer and hero request. Set `ASTRO_ARTIFACT` and `ASTRO_REPORT` to retain the served files and JSON outside the checkout. The build origin, edition and credential marker live only for this run.

The [qualification workflow](../../../.github/workflows/astro-storefront.yml) runs both layouts and the adverse cases, uploads the raw reports, transfers the site archive and checks its digest after download. Exit 0 means the required checks passed, 1 identifies a confirmed violation with complete evidence, and 2 identifies missing or ambiguous evidence. Performance thresholds and release environments belong to each project's adoption.
