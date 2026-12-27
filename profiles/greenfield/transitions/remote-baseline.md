# Verify a TypeScript baseline on a remote Docker engine

Use the [0.4.3 pair](remote-baseline-release.json) for the PostgreSQL TypeScript profile. The kit is Git revision `89f7ba68827f23e7316791347d8fd962befd40e4`. The manifest identifies a different revision for the executable producer. Keep both objects available locally. A version number alone cannot select a reviewed pair.

## Prepare a clean checker

Use a fresh checkout of the exact kit with history, Node 24, npm, Git, OpenSpec 2.2.0, PostgreSQL 18 tools and the authorized Docker SSH context. The engine needs the pinned Node and PostgreSQL images, build access to npm and space for temporary volumes. Verify its identity with the operator before running. Keep the environment selection in this shell and its children.

```sh
set -eu
export DOCKER_CONTEXT="${DOCKER_CONTEXT:?Set the approved SSH context first}"
docker --context "$DOCKER_CONTEXT" info --format '{{.Name}} {{.ID}} {{.ServerVersion}}'
H="$PWD/profiles/greenfield"
WORK=$(mktemp -d)
node "$H/start/setup.mjs" doctor
node "$H/start/setup.mjs" install-remote-baseline "$WORK/candidate"
```

Doctor must verify the snapshot round trip. A selected context takes precedence over a host-only configuration. On failure check SSH access, image availability and free space on the selected daemon. Do not retry on a different daemon. An unconfirmed cleanup includes the run label. Inspect only that label's containers and volumes on the same daemon. No host paths need to be shared.

To reproduce the two archives from Git, use new destinations.

```sh
producer=8b95d4e068ac73272737ed573022c292e1dc857b
for dir in first second; do
  node "$H/start/setup.mjs" pack-remote-baseline "$WORK/$dir" "$producer"
done
diff -r "$WORK/first" "$WORK/second"
cmp "$H/transitions/remote-baseline-release.json" "$WORK/first/release.json"
shasum -a 256 "$WORK/first/"*.tgz
```

## Review the project binding

Propose a separate change to the consumer. Compare the candidate's `runner.json` with `.architecture/runner.json`, `node_modules/architecture-harness/npm-shrinkwrap.json` with the project file named by `runnerLock`, and `toolchain.json` with `greenfield.toolchain` in `.architecture/project.json`. Pin the exact kit in the wrapper and CI. A bootstrap path using `install-shared-review` still builds 0.4.2. Use `install-remote-baseline` for the new pair and `install-project` to reproduce an adopted revision.

Review the diff independently and obtain the project's protected-input decision before trusting it. Preserve the project's application, policy, probes, migration declarations and budgets. Roll back by selecting the previous approved kit, wrapper, checker and protected project revision together. Retain any earlier incomplete result.

## Exercise a synthetic project

For the isolated example set `HARNESS_POSTGRES_URL` to an administrative connection to a disposable database ending in `_test`. Use a test role allowed to create databases and roles. Set `ARCH_TEST_URL` and `APP_TEST_URL` to two additional empty databases with that suffix. The application job also needs the Chromium headless shell for the library's locked Playwright version.

```sh
npm ci --prefix examples/library --ignore-scripts --no-audit --no-fund
examples/library/node_modules/.bin/playwright install chromium --only-shell
OUT="$WORK/trial"
node "$H/transitions/rehearse.mjs" --prepare-only --out "$OUT" --checker "$WORK/candidate"
P="$OUT/consumer"
B=$(node -p 'require(process.argv[1]).baseline' "$OUT/history.json")
```

This creates a synthetic history only. For a real project skip that block. Set `P` to the project root, `B` to the complete adopted SHA and `OUT` to a fresh report directory. Use the project's own standard application job and wrapper where present.

## Run both jobs on the same revision

```sh
export HARNESS_CHECKER="$WORK/adopted"
node "$H/start/setup.mjs" install-project "$HARNESS_CHECKER" "$P" "$B"
for file in runner.json toolchain.json node_modules/architecture-harness/npm-shrinkwrap.json; do
  cmp "$WORK/candidate/$file" "$HARNESS_CHECKER/$file"
done
(
  export HARNESS_POSTGRES_URL="$ARCH_TEST_URL"
  node "$H/start/schema.mjs" prepare "$P" "$B" "$B" "$HARNESS_CHECKER" > "$OUT/schema.json"
  node "$H/start/run.mjs" baseline --project "$P" --checker "$HARNESS_CHECKER" \
    --base "$B" --head "$B" > "$OUT/report.json"
)
(
  export HARNESS_POSTGRES_URL="$APP_TEST_URL" DATABASE_URL="$APP_TEST_URL"
  node "$H/start/schema.mjs" prepare "$P" "$B" "$B" "$HARNESS_CHECKER" > "$OUT/schema-app.json"
  node "$H/delivery/nx/run.mjs" --project "$P" --base "$B" --head "$B" \
    --report "$OUT/application.json" --full
)
cmp "$OUT/schema.json" "$OUT/schema-app.json"
node "$H/astro/join.mjs" "$P" "$B" "$B" "$OUT/application.json" "$OUT/report.json" > "$OUT/joined.json"
```

For the synthetic project only, run `node "$H/test/remote-baseline/audit.mjs" "$OUT"`. It checks each planned command and mode, SQL and expiry evidence, route set, generated hashes, compiler, application tasks and join. It also checks five altered or missing inputs. For another project compare the raw evidence to its own plan. Join checks the required receipts and identities. It cannot replace inspection of individual outcomes.

Exit 1 denotes a demonstrated violation. Exit 2 denotes incomplete verification, even when separate violations are known. Check the stage and the npm error code or deadline. A second worker may reuse the same failed dependency preparation in one invocation. Retry only after resolving the cause, in a fresh invocation. Keep verified delivery disabled pending separate PostgreSQL delivery qualification.
