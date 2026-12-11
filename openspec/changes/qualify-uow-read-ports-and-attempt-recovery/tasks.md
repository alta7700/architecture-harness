# Tasks

## 1. Bind participants, preconditions and the optional attempt claim

- [ ] 1.1 Extend transition validation and target-plan projection for reader ports and conflict recipes. Test an existing writer-only declaration unchanged and a reader with two owned tables. Verify unresolved owners, missing paths, empty read sets and a reader substituted for a required writer cannot pass.
- [ ] 1.2 Bind the optional claim and locking lookup to their source sites, table, unique key and parameter mappings. Round-trip a protected binding through the driver and CI plan. Document a synthetic example and validate it with the installed command.

## 2. Verify callback-scoped reads on PostgreSQL

- [ ] 2.1 Correlate public invocation, repository statement, backend, transaction and branch in the worker. Test a valid scoped reader, wrong session, write through the reader, missing attribution and a retained port used during completion or after expiry. Document the expected verdict for each class.
- [ ] 2.2 Exercise the public fixture with separate price and stop updates in both blocker orders and with two compatible readers. Check the blocker identity, returned business outcome and independent post-state for each schedule. Inject failure after the reader and after each writer and verify the agreed rollback state.

## 3. Prove the outcome of an attempt claim

- [ ] 3.1 Inspect the bounded INSERT, live arbiter candidates, bound values and catalog dependencies on the migrated database. Cover an explicit key, the omitted-target case with a second nullable UNIQUE, an ambiguous arbiter, an enabled statement trigger and a sequence default. Document the supported SQL and the diagnostic for unproven effects.
- [ ] 3.2 Observe ordered completed statements, count, input/output key and saved outcome in the same READ COMMITTED transaction. Test fresh insert, committed replay, lookup-first recovery, a preceding write, wrong key, missing count, missing row and a repeated effect after lookup. Verify observable violations and incomplete evidence keep their distinct verdicts.
- [ ] 3.3 Run the public command from two PostgreSQL clients contending on one key. Force first-claim commit and rollback separately. Verify the identical success receipt after reply loss, PRICE_CHANGED followed by ATTEMPT_CLOSED with the same closed row and no order, and exactly one durable attempt after either race. A replay incorrectly returning PRICE_CHANGED must fail in the installed checker and join.

## 4. Join the evidence and qualify the installed checker

- [ ] 4.1 Reconstruct the expected branches and proof from approved Git inputs in the CI join. Exercise missing, duplicated, reordered and cross-run facts, including an asserted passing summary with the wrong source identity. Verify incomplete evidence retains confirmed findings and document the receipt format.
- [ ] 4.2 Build and install the matching driver and toolchain into a clean fixture and run the real command, database worker and join in CI on PostgreSQL 18. Verify exits 0, 1 and 2, the original writer-only and lookup-first controls, OWN-01 and unchanged historical pins. Record exact revisions, commands and results for independent implementation review.

## Workflow follow-up

- Present the implementation and independent review to the maintainer for acceptance. After acceptance, sync the Harness model and archive the change.
