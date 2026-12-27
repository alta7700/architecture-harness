# Verify a PostgreSQL schema transition

For an equal-revision baseline with a remote Docker engine, follow the [0.4.3 operator guide](remote-baseline.md).

For a scoped command that locks an immutable parent or compares literal transaction runs on different Git revisions, see the [shared transaction review guide](shared-review.md).

Use the PostgreSQL 18 release for a reviewed addition of ordinary tables, uniquely identified writers and public operations in one database. The consumer must first adopt the release over its existing working application. The protocol is the same for the TypeScript and Astro profiles. A decision to roll migrations out to a live environment is separate.

## Install on the existing schema

Use Node 24, Git, Docker, the PostgreSQL client and OpenSpec 2.2.0. In a checkout of the **pinned Harness kit**, run:

```sh
node profiles/greenfield/start/setup.mjs install-postgres /tmp/schema-checker
node profiles/greenfield/start/setup.mjs workflow-postgres
```

The installer builds both archives from the [release producer](release.json), verifies their SHA-256 values, installs them independently and emits the driver and toolchain identities. The workflow command prints a base-pinned three-job GitHub Actions workflow. Review it in the target repository. Configure a separate disposable PostgreSQL database per job, with a name ending in `_test`. The architecture test administrator creates and drops additional temporary databases for qualification. Application code runs in the isolated application worker.

Review the generated runner and toolchain identities, the project lock and the project's existing migration binding. Declare the actual SQL and dependency hashes in `ownership.migrations`, the precise journal rows in `ownership.histories` and the full and business catalog fingerprints in `ownership.databaseSchema`. Measure the fingerprints on the existing migrated application before independent review and target-side adoption. The v1 schema document describes the canonical format. Baseline verification remeasures both fingerprints and the journal on the selected database. [Catalog format](postgres-schema.md)

## Admit one change

1. Record the approved design, obligation versions and independent review. The feature proposal names the consistency promise, command owner, writers, mutable read preconditions, isolation and expected effects. Declare a shared transaction only when one physical PostgreSQL transaction can meet the promise.
2. Stage future binding and migration **bytes as data** in `architecture/transitions/<change>/manifest.json`. Include the adopted origin, store, SQL directory, discovery order, catalog, journal, retained-data seeds and measured privilege changes. Record the before/after hashes for each file, regular Git mode and all changed JSON pointers. A new migration has no previous hash. Record an independent review of the manifest commit and a target-side decision naming the review, manifest hash and approved obligation versions. Activate that decision at B. The executable fixture demonstrates exact record shapes. [Project history](history.md)
3. Check B/B and the Apply gate. Submit the agreed SQL and settings with the implementation at H. Both CI jobs resolve B and H before running candidate code. Architecture collects ownership, live migration and UoW evidence. The application job provisions another database, observes it, and runs every approved Nx target without cache for the transition. A third job independently derives the expected evidence from Git and joins both reports.
4. Review the exact implementation, run readiness and archive gates, accept the feature, sync its model and archive the change. The target supervisor runs the final adoption command from B's previously installed checker. It needs the external owner decision, archives, independent next-baseline runs, complete Nx report and joined receipt. The final Git compare-and-swap updates the checked target ref only if its old value is still B. Stage and archive records from the synthetic rehearsal illustrate the process. [Adoption procedure](history.md)

Typical local invocations from the pinned kit, with absolute project and checker paths:

```sh
export HARNESS_CHECKER=/tmp/schema-checker
export HARNESS_POSTGRES_URL=postgresql://postgres@localhost:5432/architecture_test
node profiles/greenfield/start/schema.mjs plan "$PROJECT" "$BASE" "$HEAD" "$HARNESS_CHECKER"
node profiles/greenfield/start/schema.mjs prepare "$PROJECT" "$BASE" "$HEAD" "$HARNESS_CHECKER"
node profiles/greenfield/start/run.mjs check --project "$PROJECT" --checker "$HARNESS_CHECKER" --base "$BASE" --head "$HEAD"
```

The staging path accepts the pinned node-pg-migrate 9 runner and a single supported directory. Candidate additions must be plain versioned additive SQL. Unknown directory entries, changed baseline migration inputs, unsupported DDL, missing observation or an unapproved projected schema block verification. An ownership violation with complete coverage exits 1. Incomplete mandatory evidence exits 2 and preserves independently confirmed findings.

## Rehearse the installed release

Use an independent verifier database and a Chromium installation matching the reference Playwright lock. Supply the real browser cache path via `PLAYWRIGHT_BROWSERS_PATH`. The full trial generates a new synthetic Git repository, compares actual PostgreSQL data before and after the migration, checks the enrollment and pass, runs full Nx, exercises both archive states and admits the next baseline in a separate bare repository. Raw reports are saved in the selected output directory.

```sh
npm ci --prefix examples/library --ignore-scripts --no-audit --no-fund
node profiles/greenfield/transitions/rehearse.mjs --out /tmp/pg-trial --checker "$HARNESS_CHECKER"
```

The PR qualification workflow repeats the installed trial, runs the application and architecture wrappers in separate jobs, downloads their artifacts for a fresh join, and checks the Astro and mixed layouts. The historical Astro workflow replays 0.2.1 using its original package pins.
