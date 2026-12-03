# Regression map

The [library guide](../README.md#verify-the-baseline) lists working directories, prerequisites, setup, cleanup and focused commands. This table traces all 23 cases reported by Node at standalone revision `8c461cac2957d112b0867e2c29bf91f914e310f4`. Its three parent cases also counted towards that total. Their assertions and child cases are identified separately below.

| Case in the comparison run | Current test and retained observation |
| --- | --- |
| Published identifier patterns | [HTTP routes](contract/http/routes.test.ts) tests the generated path and request patterns on ordinary, Unicode and zero-byte inputs. |
| Physical copies survive intake, a new connection and a fresh React view (parent) | [Persistent intake](integration/postgres/intake.test.ts) and [browser intake](e2e/react/intake.test.ts) run the two child cases against independent disposable shelves. |
| HTTP inventory, validation and capacity | [Persistent intake](integration/postgres/intake.test.ts) checks the additive operation inventory, invalid identifiers and JSON, three concurrent requests for two slots, migration replay and a fresh connection. |
| The built screen accepts two physical copies | [Browser intake](e2e/react/intake.test.ts) finds both copy numbers after reload, changes shelves, checks the title and narrow viewport and captures browser exceptions. |
| Reviewed source and emitted dependencies | [Dependency inventory](architecture/dependencies.test.ts) resolves imports across both applications and the administrative scripts. |
| Reject adverse changes even when the import erases | [Boundary mutations](architecture/dependencies.test.ts) exercise driver, owner, private route, presentation, bootstrap, browser and generator edges. |
| Graph-clean capacity defect | [Domain mutation](architecture/dependencies.test.ts) changes the full-shelf comparison. Only the behavioral assertion detects the wrong outcome. |
| Served route inventory and failure guarantees | [HTTP routes](contract/http/routes.test.ts) checks registered operations, live failures and two controls that drop a route or its 500 schema. |
| Owner directories, composition, reuse and reconciliation (parent) | [Owner adapters](integration/postgres/owners.test.ts) exercises two callers of one Catalog, ordered directories, real second-owner commit/refusal and SQLSTATE 23503 with both rows retained. [Browser directories](e2e/react/directories.test.ts) hosts its three UI cases. |
| Existing build reflects renamed records | [Browser directories](e2e/react/directories.test.ts) reads changed records into the title, author, shelf heading, menu and intake selectors. |
| Failed directory, retry, missing selection and empty directory | [Browser directories](e2e/react/directories.test.ts) exercises failed, missing and empty results independently. |
| Uncertain intake through delay, failed read and navigation | [Browser directories](e2e/react/directories.test.ts) counts submissions before and after fresh reconciliation. |
| A shelf accepts its last place and refuses a full shelf | [Shelf rule](unit/domain/shelf.test.ts) calls the production decision directly. |
| Storage transaction guarantees on PostgreSQL (parent) | [Intake transactions](integration/postgres/intake-transaction.test.ts) and [browser recovery](e2e/react/commit-recovery.test.ts) retain the following nine cases. |
| Rollback after insert, production | [Intake transactions](integration/postgres/intake-transaction.test.ts) observes zero copies from an independent connection. |
| Rollback after insert, escaped connection | [Intake transactions](integration/postgres/intake-transaction.test.ts) detects the leaked row after an independently committed insert. |
| Rollback after insert, premature commit | [Intake transactions](integration/postgres/intake-transaction.test.ts) detects early commit on the same connection. |
| Staged refusal and repository expiry | [Intake transactions](integration/postgres/intake-transaction.test.ts) verifies rollback and rejects a late write after the returned refusal. |
| Success waits for acknowledgement | [Intake transactions](integration/postgres/intake-transaction.test.ts) observes a committed row while the response stays pending and then sees HTTP 201. |
| Acknowledgement lost after commit | [Intake transactions](integration/postgres/intake-transaction.test.ts) observes one committed row, a technical failure, one commit attempt and connection disposal. |
| Chromium rereads the destination after lost acknowledgement | [Browser recovery](e2e/react/commit-recovery.test.ts) finds the actual new row when intake targets a different shelf and again when that shelf is already open. |
| Reload after committed intake | [Browser recovery](e2e/react/commit-recovery.test.ts) reloads the tab with acknowledgement held. Delayed and failed GETs leave one POST and one row until an intentional intake after reconciliation. |
| Two intakes contend on the final place | [Intake transactions](integration/postgres/intake-transaction.test.ts) observes the PostgreSQL waiter and lock holder, then one 201, one 409 and one copy. |

New focused tests exercise the [application's port calls](unit/application/accept-copy.test.ts), [HTTP dispatch and domain outcome mapping](contract/http/routes.test.ts), [offline generation while driver loading is blocked](contract/http/offline.test.ts), and [repository revocation before completion and rollback](integration/postgres/owners.test.ts). Each uses the production implementation for the behavior it claims.

## Versioned migrations and code quality

Run `npm run test:tooling` from the library directory or `npm test` for the complete run. The [release fixtures](support/release.mjs) extract the actual comparison commit and create disposable release copies. The [database fixture](support/migration-database.mjs) creates each database under a unique name, connects the application as its usual role, and drops only that generated database at teardown. See the [setup and test prerequisites](../README.md#verify-the-baseline).

The [migration tests](tooling/migrations.test.mjs) exercise first installation, simultaneous invocations, upgrade with edited data, rejection before and after registration of 001, and transactional retry. The [quality tests](tooling/quality.test.mjs) run the documented commands in separate scratch directories and compare the probe file before and after each read-only check. Hosted CI runs lint, format, contract freshness, build, migration, all seven library suites and the separate profile binding controls.

## Shelf transfer

The application suite checks refusal precedence and zero writes on every known refusal. PostgreSQL cases observe real lock holders before counting, rollback after an update, and lost commit acknowledgement. HTTP tests compare complete shelf contents and placements on fresh reads and require the migrated disposable PostgreSQL database. The React suite exercises the same command through Chromium. Run the focused suites or the full workflow with the commands in the [library README](../README.md).
