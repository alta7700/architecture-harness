# Observations on the released PostgreSQL verifiers

All project inputs below are synthetic. The small Ledger fixture isolates OWN-01. The established reference library supplies the control UoW and a separate real pair of CI receipts. The kit is `8b2ca4977248c678f86e39fa0ea3fda110b203e0`, its two installed 0.2.1 packages were built at `75b4867551e5727e25f4a28e24689c24993922dd`, Node is 24.18.0 and the DB reports PostgreSQL 18.7. [Release pins](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/astro/release.json)

| Actual input varied | Observed result |
| --- | --- |
| Synthetic baseline `cc49486`, one registered SQL migration, one owner write | OWN-01 returned 0. The installed driver resolved the committed file and the worker found the Ledger write. |
| Candidate `7ebd375` adds a second SQL migration. Same head and binding, first on the base DB, then on a separate DB migrated through both versions by node-pg-migrate 9.0.0 | **0 → 2.** On the second DB the adapter names the unowned table `public.notes`, the changed journal and the catalog mismatch. Both runs completed normally. The complete candidate CI was outside this experiment. [Raw observations](ownership.json) |
| ALTER only the live baseline table to add a column | Independent catalog read found columns `id,label`. OWN-01 still returned 0. An in-memory binding adding a future Notes root against the baseline returned 2 and named its missing source. [Probe](ownership.mjs) |
| Reset empty parent with incoming FK in a disposable session | Parent-only TRUNCATE returned SQLSTATE `0A000`. Listing both tables in one reset succeeded, then both accepted a seed row. [Observation](ownership.json) |
| Installed UoW adapter for Storage.acceptCopy on the public library | Original success, rollback and late-use probes returned 0. Adding `catalog.books` as a precondition still returned 0 with no explicit query to that table in the successful trace. The fixture stubs its book lookup. This observation concerns the proof of that precondition. [UoW observations](uow-observed.json) |
| Add `catalog.books` to that command’s declared writes, then separately add an H-only SQL file to its fixture schema | Additional write yielded 2 for an unresolved participant. The new schema path raised a missing-base-file diagnostic before the worker ran. These are adapter experiments with in-memory bindings. [Probe](uow-probe.mjs) |
| Give the real library transaction runner and UoW two narrow synthetic write operations | Both successful inserts returned the same PostgreSQL transaction identifier. Another session saw 0/0 before completion, 0/0 after failure between writes, 0/0 after a refusal following both writes, and 1/1 after commit. This exercises the application's existing transaction primitive. The fixture does not establish a multi-owner Harness verdict. [Runtime observations](shared-observed.json) · [Probe](shared-session.mjs) |
| Approved synthetic JSON delta in the library’s protected project.json | The driver resolver accepted the exact new public entry and reported GOV-01 on a changed value or absent change selection. The unadopted candidate could not serve as its own next baseline. Nx returned 0 with zero tasks on B/B and 2 **before tasks** on the exact approved B/H. On a separate real CSS receipt pair, the join passed, then rejected changing only the policy locator. Protected paths depend on the consumer binding. [Policy observations](policy-observed.json) · [Probe](policy-probe.mjs) |

The two CI paths were inspected at the pinned revision. The architecture wrapper migrates a base checkout. The application wrapper selects H and its worker migrates that tree before running Nx. The installed driver collects only listed migration files for ownership and reads transaction fixture schemas from B. The local experiments directly exercise these adapter and planner boundaries. An end-to-end hosted transition is a proposed acceptance test. [Architecture job](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/start/ci.sh) · [Application wrapper](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/astro/application-ci.sh) · [Application worker](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/delivery/worker/run.sh) · [Driver](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/src/driver/greenfield.ts)

## Reproduce

Use Git, Node 24, npm, Docker and psql. Set `EVIDENCE` to the absolute path of this directory and `KIT_ROOT` to a separate full Harness checkout at the pinned kit revision. Use a fresh temporary directory for the installed checker and outputs. The database probes create their own disposable containers and the minimal example applies both real migrations in those containers.

```sh
cd "$KIT_ROOT"
export KIT_ROOT
OUT=$(mktemp -d)
export HARNESS_CHECKER="$OUT/checker"
node profiles/greenfield/start/setup.mjs install-astro "$HARNESS_CHECKER"
npm ci --prefix examples/library --ignore-scripts --no-audit --no-fund
node "$EVIDENCE/ownership.mjs" "$HARNESS_CHECKER" > "$OUT/ownership.json"
node "$EVIDENCE/uow-probe.mjs" > "$OUT/uow-observed.json"
node "$EVIDENCE/shared-session.mjs" > "$OUT/shared-observed.json"
for result in ownership uow-observed shared-observed; do
  diff -u "$EVIDENCE/$result.json" "$OUT/$result.json" || exit 1
done
```

For the independent policy experiment use the Astro-only reference rehearsal with the installed checker at the same pin. Produce its `style` architecture and application results. Supply the rehearsal directory containing `history.json`, `consumer/`, `style.json`, `app-style.json` and the served tree `app-style.json.site/`. The script clones its own temporary copy and compares both outcomes. [Reference rehearsal instructions](https://github.com/alta7700/architecture-harness/blob/8b2ca4977248c678f86e39fa0ea3fda110b203e0/profiles/greenfield/astro/README.md#rehearse-the-reference)

```sh
node "$EVIDENCE/policy-probe.mjs" "$KIT_ROOT" "$HARNESS_CHECKER" "$REHEARSAL" > "$OUT/policy-observed.json"
diff -u "$EVIDENCE/policy-observed.json" "$OUT/policy-observed.json"
```
