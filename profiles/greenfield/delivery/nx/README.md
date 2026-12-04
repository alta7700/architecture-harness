# Verify affected application tasks

The library rehearsal starts from the accepted standalone application `dee9f806`, retains its history and npm scripts, and adds a reviewed task inventory and a lock for Nx 24.1.1. Its original Git bundle remains independently replayable. Use Node 24, npm, Git, an isolated PostgreSQL 18 database whose name ends in `_test`, and the Playwright 1.63.0 Chromium installation. The disposable database role must be able to create temporary databases for the migration tooling suite. The application job runs proposed project code. A Linux root orchestrator can set `HARNESS_TASK_UID=1000` to run npm and Nx under uid/gid 1000 with cleared supplementary groups using `setpriv`. Mount the kit and input repository read-only and keep output reports in a root-owned directory. The disposable checkout seals the source and installed tools before task execution. Each target gets a fresh home, native cache and graph-data directory in this mode. Task-result cache reads are disabled because application code owns its scratch files. Give it a disposable runner and database, read-only repository access, and a separate browser cache. The architecture and protected deployment jobs own their respective credentials and verdicts.

From the Harness root, set `DATABASE_URL` to that disposable database and run the rehearsal. Use a new directory for the results and a test-only location for browsers.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$(mktemp -d)/browsers"
browser_tools=$(mktemp -d)
npm install --prefix "$browser_tools" --ignore-scripts --no-audit --no-fund playwright@1.63.0
"$browser_tools/node_modules/.bin/playwright" install chromium
out=$(mktemp -d)/replay
node profiles/greenfield/delivery/nx/replay.mjs "$out"
node profiles/greenfield/delivery/nx/compare.mjs "$out"
```

The replay runs the library's real migration command, constructs deterministic consumer commits and invokes the public application checker on each pair. The `reports` directory contains the selected tasks, reasons from Nx, outcomes and diagnostics. `summary.json` retains the compared revisions, selected IDs and per-task results. A shelf label edit exercises the real browser suite and excludes the separate PostgreSQL integration suite. A revised `Storage.moveCopy` response first fails contract freshness. Regenerating the contract and client types exposes the old field use in the React caller. The full suite includes checks for all prior application guarantees, including database behavior and migration upgrades. Protected-input changes and incomplete coverage block the revision.

To prepare the same reference consumer without running the scenario matrix, run `node profiles/greenfield/delivery/nx/prepare.mjs NEW_DIRECTORY`. For the workshop integration exercise, `node profiles/greenfield/delivery/nx/workshop.mjs PROJECT` installs its own graph and matching lock into an original workshop checkout. Review and commit those inputs before choosing the trusted base. Each consumer owns its settings. Keep the existing aggregate npm commands for direct development checks.

### Run the application job

Use the accepted kit from a separate checkout. The `PROJECT` repository must contain the immutable base and candidate commits and the application database must already be migrated with the accepted command. A CI consumer obtains both revisions independently from its event. Write the report outside the project. Local reproduction uses the identical command.

```sh
node "$KIT/delivery/nx/run.mjs" --project "$PROJECT" --base "$BASE" --head "$HEAD" --report "$RESULT/application.json"
```

Here `KIT` is the directory `profiles/greenfield` in the accepted Harness checkout. Add `--full` for a deployment candidate or an explicit full-suite reproduction. The runner fetches the exact objects into an isolated checkout, installs its lock with lifecycle scripts disabled and uses the installed Nx binary. It reports the source tree, both Git IDs and the merge base. For a PR whose target advanced, scope the application diff from the unique merge base. Inspect protected differences against the entire trusted base tree. Choose the last successful lane revision as the base for a post-merge check. After a separately reviewed settings adoption, pass `--policy ADOPTED_POLICY_SHA` from the protected policy record. The local job compares every protected candidate input with that revision, lists mismatches and selects the full suite if protected inputs changed since the comparison base. The trusted controller validates the authority and ancestry of the supplied policy. Check the actual combined candidate before deployment.

The trusted base defines `.architecture/nx-tasks.json`. It names the project, complete required target inventory, genuine suite inputs, classified application paths, explicit documentation paths and extra protected inputs. `project.json` declares task commands, input sets, dependency order and cache policy. `nx.json` resolves named inputs. Registry and generated files feed the contract freshness check, React type-check, build and UI verification. Root and workspace manifests, the lock, TypeScript configs, graph/ignore settings, registered scripts and CI entry points are part of policy review. A candidate that changes these controls receives an incomplete result for the current trusted baseline. A separately reviewed adoption supplies a new base.

The runner compares Nx's actual task graph and its input-file explanation with changed paths. Unclassified files, shared inputs, a missing common ancestor or an inconclusive selector trigger the full configured inventory. A missing commit or required target records incomplete verification. Confirmed documentation-only changes and an empty diff get an explicit empty-plan explanation. Local deterministic tasks may use Nx's checkout-local cache. Live database and browser tests always execute. Nx selects and executes the application checks. The independent installed Harness report retains its 0/1/2 semantics and remains required on the same pair. [Nx task-based affected](https://nx.dev/docs/features/ci-features/affected)
