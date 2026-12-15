# Qualify a parent row lock and review literal shared transactions

## Project adoption

Use Node 24 and a checkout at the qualified **kit** revision. The [distribution manifest](shared-review-release.json) records the producing revision and both npm archive hashes. Run the following from the kit in a fresh directory layout.

```sh
node profiles/greenfield/start/setup.mjs install-shared-review /tmp/checker-042
node profiles/greenfield/start/setup.mjs workflow-postgres > /tmp/consumer-042.yml
```

Compare the installed `runner.json`, driver shrinkwrap, toolchain fingerprints and generated workflow with the project's protected inputs. Review the change from the project's accepted base. After adopting the distribution, the CI workflow reconstructs the exact pair through `install-project NEW_DIRECTORY PROJECT_DIR ACCEPTED_SHA`. A project with a React routing contract can also use `workflow-navigation` to generate the event-pinned workflow.

## A command that locks its parent

In the protected transaction-probes file add `parentLock` to the command's `shared` recipe. The command must already qualify for version 2 shared proof through a scoped read participant or an adopted attempt claim. Two commands taking the same lock each have their own binding. An [executable registry example](fixture/parent-lock/trial.mjs) binds inspection and review separately.

| Field | Meaning |
| --- | --- |
| `table`, `keyColumn`, `value` | Schema-qualified parent table, non-null single-column primary key, and the synthetic key both calls address. |
| `sql`, `site`, `operation` | Exact parameterized locking SELECT, the writer's tracked SQL call location, and its bound public operation. |
| `parameterIndex` | Zero for the supported `WHERE key = $1 FOR UPDATE` lookup. The query returns the key itself. |
| `first`, `second` | Two successful branch IDs. They address the same parent with different durable request keys. |
| `orders.AB`, `orders.BA` | Each has `first` and `second` results in arrival order, and `state` covering all observed business write targets after both complete. |

Declare the one effective `probe` UPDATE privilege on the parent key when needed. The observer `probe_reader` needs SELECT on the full parent row. Newly needed privileges enter the reviewed transition delta. The parent stays outside the command's write targets. The worker checks the probe's ability to lock before and after temporarily withholding that one grant, then exercises both real requests in both orders. PostgreSQL must identify the holder while its peer waits. The reader independently observes parent cardinality, identity and the digest of all typed fields before and after the pair.

Keep any real writes in their ordinary ownership bindings. Once the source exists, run the installed architecture check, the project's application CI and the independent join on the same base/head. The existing command recovery contract still requires the retry to read its own saved attempt and return its literal result.

## Recheck a consumer

1. Prepare the distribution change against the project's accepted settings. After the project adopts it, reconstruct the checker from that base with `install-project` and compare the resulting runner, toolchain and driver shrinkwrap with the proposed installation.
2. Bind each locking command's own public operation, repository site and branches. Use a disposable PostgreSQL 18 database whose name ends in `_test`. Prepare the base/head schema with `node "$KIT/profiles/greenfield/start/schema.mjs" prepare "$PROJECT" "$BASE" "$HEAD" "$HARNESS_CHECKER"`. Use separate databases for the architecture and application jobs.
3. From the project root run the installed driver’s `check --base "$BASE" --head "$HEAD" --change "$CHANGE" --format json`. Inspect the two orders in `evidence.transactions.parentLocks` for each command. Confirm that the waiter blocked on the holder, each public result belongs to its request, and the original parent survived intact. Run the project's application job and join its artifacts with the architecture report using the generated workflow.
4. Commit the full portable evidence, then record the independent verdict on its own commit. Run `gate accept-readiness --base "$BASE" --head "$VERDICT" --change "$CHANGE" --format json`. It replays the original capture and the fresh verdict-side capture against their own Git inputs. A successful Harness rehearsal qualifies the checker. The project still makes its own feature acceptance and baseline adoption decisions.

## Comparing reviews

Scoped commands using literal results are replayed on the Git revision that produced each capture. In a valid pair, execution references can differ. The verified SQL, participants, public values, before/after states, event order and side relationships must agree. Keep the unmodified evidence commit and the independent review digest. A proved difference yields exit 1. Incomplete evidence yields exit 2 and retains other confirmed findings. Existing generated-receipt commands retain their version 3 proof.
