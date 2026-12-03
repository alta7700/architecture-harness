# Replay the accepted library change

The library has its own Git history. The bundled `baseline` branch contains the accepted four-operation application at `a617fd9b`. The branch `feature/move-copy-between-shelves` contains the five-operation application, its decisions and the canonical shelf-placement specification. The Harness history supplies the checker. The project selects its producer and both package digests in [runner.json](../../examples/library/.architecture/runner.json).

Use Git, Node 24.18.0, npm 11.16.0, OpenSpec 2.2.0, a running Docker daemon and a PostgreSQL client with `psql` on PATH. Start a fresh Bash shell at the root of a full Harness checkout containing this guide. Run the blocks in that shell so a failed command stops the replay before later steps.

```sh
set -euo pipefail
harness=$(pwd -P)
work=$(mktemp -d)
(cd examples/library-history && shasum -a 256 -c library.bundle.sha256)
git clone -b feature/move-copy-between-shelves examples/library-history/library.bundle "$work/library"
git -C "$work/library" fsck --full
git -C "$work/library" rev-parse HEAD origin/baseline
(cd "$work/library" && openspec list --json && openspec validate --all --strict)
```

The two revisions are `dee9f806b678cadf68465ccc08edc81aa3ab995a` and `a617fd9b920a1b71bd33f2aeed3773142e9bf390`. The standalone archive contains four canonical requirements. To run the desk, use the [library startup instructions](../../examples/library/README.md#start-the-application) in the new clone. To run the intake-only application, clone the same bundle into a second directory with `-b baseline`.

## Rebuild and install the accepted checker

The two tarballs can be rebuilt after the Actions artifact expires. The driver prepack step compiles its production source. Verify the resulting bytes before installing them.

```sh
git clone --no-hardlinks "$harness" "$work/producer"
git -C "$work/producer" switch --detach 7cf05a25588643a894a562ae9a52cb348cf24f7f
mkdir "$work/packages"
(cd "$work/producer" && npm ci --ignore-scripts --no-audit --no-fund && npm pack --pack-destination "$work/packages")
(cd "$work/producer/profiles/greenfield/toolchain" && npm pack --pack-destination "$work/packages")
(cd "$work/packages" && shasum -a 256 -c - <<'HASHES'
74920ab013efd746f7c22e5cd2b248d0da5e127f87a3c616fa1b8bad44d3d7d9  architecture-harness-0.1.0.tgz
1cbecb5bf9583f2294f47555968b5994efa63db0afaae914979d6bdaffba8fdc  architecture-harness-greenfield-tools-0.1.0.tgz
HASHES
)
npm install --prefix "$work/checker" --ignore-scripts --install-strategy=nested --no-audit --no-fund "$work/packages/"*.tgz
```

## Reconstruct the controls and receipts

Supply a disposable PostgreSQL 18 database whose name ends in `_test`. Use a role with the privileges required to set up the probe roles. For a fresh local database with Docker and a loopback-only random port, run

```sh
db=$(docker run --rm -d -e POSTGRES_PASSWORD=profile_fixture -e POSTGRES_DB=profile_test \
  -p 127.0.0.1::5432 postgres@sha256:194e55feb2597b1465dbee81cc9fd8d204566cd2eb42c8d22fd6c931a38781b1)
trap 'docker stop "$db" >/dev/null' EXIT
for attempt in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$db" pg_isready -h 127.0.0.1 -U postgres
address=$(docker port "$db" 5432/tcp)
export HARNESS_POSTGRES_URL="postgresql://postgres:profile_fixture@$address/profile_test"
export DATABASE_URL="$HARNESS_POSTGRES_URL"
(cd "$work/library" && npm ci --ignore-scripts --no-audit --no-fund && npm run db:migrate)
node "$harness/scripts/verify-library-onboarding.mjs" "$work/packages" "$work/onboarding"
node "$harness/scripts/verify-library-transfer.mjs" "$work/checker" "$work/library/node_modules" "$work/transfer"
docker stop "$db"
trap - EXIT
```

The scripts check the actual CLI exit and save each report. In `$work/transfer`, the scoped Apply, implementation, independent accept-readiness, archive-ready and relocated archive return 0. Removing or widening the 409 contract returns 1. Submitting the implementation before independent review and requesting archive before model sync each return 2. Open `archive-relocated.json` and inspect `evidence.lifecycle.checked` for all 22 selectors and `evidence.conformance.receipts` for the implementation, evidence, review, acceptance and model. The same receipt chain is checked before and after archive. The project retains the original mechanical report in its own history.

For an additional project, start with the [workspace discovery command](README.md#locate-workspace-candidates-in-a-project-revision). The agent traces SQL and routes to their owners, inventories public operations and transaction participants, and records the selected tools in project bindings. An independent reviewer checks the exact diff. The maintainer resolves ambiguities and approves the bindings before running Apply against the adopted revision.
