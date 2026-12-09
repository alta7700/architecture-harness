# Install and run the first profile

For an Astro public site, select the [storefront distribution and its paired CI checks](../astro/README.md). For a new consumer using dev and prod, use the [revision-aware CI and delivery setup](../delivery/README.md). This page also documents the original single-feature workflow for existing main-based consumers.

Use a **separate full Git checkout** of Architecture Harness at a reviewed kit revision. Allow Git to retrieve the producer commit `7cf05a25588643a894a562ae9a52cb348cf24f7f`. The project has its own Git history. Set `HARNESS` to the absolute path of the Harness checkout. From a Bash shell at the project root run

```sh
set -euo pipefail
export PROJECT=$(pwd -P)
export KIT="$HARNESS/profiles/greenfield/start"
export HARNESS_CHECKER="$(mktemp -d)/checker"
node "$KIT/setup.mjs" doctor
node "$KIT/setup.mjs" install "$HARNESS_CHECKER"
brief_exit=0
node "$KIT/run.mjs" onboard --project "$PROJECT" --head "$(git rev-parse HEAD)" > "$HARNESS_CHECKER/brief.json" || brief_exit=$?
test "$brief_exit" -eq 2
node -e 'const r = require(process.argv[1]); if (!r.gaps?.some(g => g.includes("package.json"))) process.exit(1)' "$HARNESS_CHECKER/brief.json"
```

The last two commands confirm the expected gap on a brief-only commit. After committing the working application, run `node "$KIT/run.mjs" onboard --project "$PROJECT" --head "$(git rev-parse HEAD)"` and inspect the backend and React candidates. `doctor` checks Node 24, npm, Git, the Docker daemon, psql and OpenSpec 2.2.0. Permit Docker to pull its pinned Node and PostgreSQL images. The installer extracts the accepted producer commit, installs its lock, packs both archives and compares their SHA-256 values before installation. It writes the resulting driver pin and tools digests into the new checker directory.

For onboarding, copy the driver metadata and lock and use the emitted tools digests when authoring the [remaining reviewed bindings](bindings.md).

```sh
mkdir -p .architecture
cp "$HARNESS_CHECKER/runner.json" .architecture/runner.json
cp "$HARNESS_CHECKER/node_modules/architecture-harness/npm-shrinkwrap.json" .architecture/runner-shrinkwrap.json
cat "$HARNESS_CHECKER/toolchain.json"
```

Migrate a **disposable PostgreSQL 18** database ending in `_test` with the accepted application scripts. Supply `HARNESS_POSTGRES_URL` in the environment. From a clean checkout of the accepted base, run `npm ci --include=dev --ignore-scripts` and `node "$KIT/migrate.mjs"`. The wrapper resolves the store's migration command and its target variable from that checkout. Do not select a production database. The first-run service exercises one PostgreSQL store.

Run the commands below at the corresponding checkpoints. Set every revision variable to its full project commit ID. A failed gate returns its nonzero status to the shell, so stop and address the reported finding before advancing.

```sh
node "$KIT/run.mjs" baseline --project "$PROJECT" --base "$ADOPTION" --head "$ADOPTION"
node "$KIT/run.mjs" apply --project "$PROJECT" --base "$APPROVAL" --head "$APPROVAL"
node "$KIT/run.mjs" check --project "$PROJECT" --base "$APPROVAL" --head "$IMPLEMENTATION" > implementation.json
node "$KIT/run.mjs" accept-readiness --project "$PROJECT" --base "$APPROVAL" --head "$VERDICT"
node "$KIT/run.mjs" archive --project "$PROJECT" --base "$APPROVAL" --head "$ARCHIVE"
```

A baseline uses no feature ID. The other stages read `.architecture/active-change` from the **base commit**. For a local comparison you can pass an explicit `--change ID`. The approval must exist for that ID at the base. Preserve reports outside the candidate tree until they are deliberately committed as evidence. Codes are 0 for complete success, 1 for a proven violation with complete coverage and 2 for incomplete verification. Look at the ownership and transaction evidence when a report includes more than one finding.

## Install the consumer workflow

From a clean full Harness checkout containing the kit, generate the workflow before admitting the first feature. This embeds the exact kit commit. Inspect the result, commit it to the consumer's default branch, enable GitHub Actions and open implementation PRs against that branch.

```sh
mkdir -p "$PROJECT/.github/workflows"
node "$KIT/setup.mjs" workflow > "$PROJECT/.github/workflows/architecture.yml"
```

The base-owned workflow checks out the project at the event base and fetches the event head into Git's object database. It runs setup and migrations from the base, and analyzes the candidate through the pinned checker. It uploads the report even when verification fails. A separate job reads the current PR revision pair and writes the result to the commit status `architecture-harness/project` on the event head. To require this for merging, select that context in the project's default-branch protection and require an up-to-date branch. Host credentials and deployment secrets are unnecessary. GitHub determines the workflow definition for this event from the default branch. [GitHub event and trust model](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)

The ordinary PR status checks the feature. Run the separate accept-readiness and archive gates on the reviewer and archive revisions in the decision process above. If the target advances, reproduce verification against the new accepted base and renew any stale evidence before merging.
