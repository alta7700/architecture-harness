# Tasks

This proposal awaits independent design review and explicit maintainer approval of the revision and its obligations. Start Apply only after that decision. Keep Harness authorization separate from approvals in the example project.

## 1. Run the first loan from an empty repository

- [x] 1.1 Exercise the starter from empty Git on `dev`. Produce a one-page lending brief with ownership, response timing, retries, refusal, title lookup failure and alternatives. Verify independent review and the owner's decision on the exact obligations before reference code.
- [x] 1.2 Pin Python 3.14, uv, the application and test dependencies, Dbmate and PostgreSQL 18. Verify a clean locked install, strict mypy on source and tests, Ruff lint and format checks. Document these commands, formatting and isolated test setup.
- [x] 1.3 Implement the lending decision, command ports and explicit composition. Run pure domain tests without framework imports and application tests with fake repositories. Demonstrate that changing eligibility changes the actual decision.
- [x] 1.4 Build the first migration, pooled asyncpg UoW, module-owned SQL and FastAPI endpoint. Exercise 201, 401, 403, 404, 409 and actor spoofing over real HTTP. Verify loan, attempt and outbox contents on an independent connection.
- [x] 1.5 Exercise two readers, duplicate keys and permission revocation in both orders with controlled waits on the relevant rows. Verify one winner for the last copy, the correct refusal and no partial writes.
- [x] 1.6 Inject faults after staged writes and verify rollback. Separately drop the database acknowledgement after commit with HTTP live (unconfirmed 503) and the HTTP response after confirmed commit (no client status). Recover the original 201 receipt after restart and loss of eligibility. Check input conflict and reader isolation.
- [x] 1.7 Hold the first commit behind a test barrier. Observe 503, an empty fresh read and a blocked same-key retry. Run late commit and definitive rollback separately. Verify original receipt recovery or safe key reuse with rechecked eligibility, exactly one loan, one successful attempt and one event.
- [x] 1.8 Publish reproducible local startup, migration, seed, cleanup, fault trials and per-layer test instructions in the example. Replay the committed baseline without Harness. Give an independent reviewer a passing HTTP variant with the decision displaced into SQL and verify rejection.

## 2. Establish independent observation on the working slice

- [x] 2.1 Correlate asyncpg dispatches with isolated PostgreSQL records and a separate read-only observer. Test repeated SQL from different sites on a reused connection, an attributed rollback, a dropped event and a hidden second connection with unchanged final state. Stop qualification if required attribution remains unresolved.
- [x] 2.2 Define and document the versioned payload and failure mapping in the installed checker. Replay positive, violation, missing, mixed and unsupported-version fixtures. Verify exits 0, 1, 2, 2 and 2 respectively, retaining raw digests and every proved finding.
- [x] 2.3 Package the locked Python worker separately from accepted Node dependencies. Verify clean installation from the pinned kit, detection of an altered worker and an explicit gap for a missing required runtime.
- [x] 2.4 Reproduce historical Node 0.4.2 verification without Python. Compare ownership, contract, UoW, lock and receipt controls against the candidate checker. Document the compatibility matrix and any unqualified paths.

## 3. Discover project boundaries and public operations

- [x] 3.1 Connect Python discovery to profile selection, onboarding and policy resolution. Generate a reviewable diff from committed sources, registrations and observations. Show incomplete readiness for the working but unadopted baseline and reject candidate self-approval.
- [x] 3.2 Implement Grimp and AST witnesses, including aliases, re-exports, guarded type imports and consumer bootstrap. Exercise direction, type-only cycle, runtime import, private entry, sibling wiring, swapped handler and container-to-commit controls. Report unresolved dispatch.
- [x] 3.3 Report Ruff C901 and unique context coupling separately. Verify warning disposition and an approved blocking limit on the same measurement. Document supported layouts, tool selection and unsupported constructs.
- [x] 3.4 Compare registrations, exported OpenAPI and actual HTTP by settings variant. Test a configuration-only route, a hidden write and missing invocation. Regenerate and typecheck the pinned consumer, exposing both stale output and a removed unused guarantee.

## 4. Qualify PostgreSQL ownership and command guarantees

- [x] 4.1 Verify the manifest before both jobs. Reject changed historical bytes, links, duplicate versions, reordered or missing files and unlisted additions before any sentinel task runs. Document the verified Dbmate command for first install and update.
- [x] 4.2 In disposable copies exercise a reviewed second migration on clean and populated databases. Compare actual order, digests, catalog, seeds and repeats. Inject a failing migration and reject a sorted-only journal and a probe against the old schema.
- [x] 4.3 Extract parameterized inline and module-owned file SQL with operation and source witnesses. Test finite choices including an unexecuted foreign branch, interpolation, unresolved identifiers and an unknown owner. Document the supported subset.
- [x] 4.4 Resolve effective targets against the migrated schema. Exercise direct writes, a writing CTE and both upsert paths. For trigger, cascade and function fixtures require an explained effect chain or an explicit blocking gap.
- [x] 4.5 Bind the real UoW to the trusted runner. Exercise refusal, cancellation, each injected failure, early commit, isolation drift, escaped ports during completion and after release. Verify fresh rows, connection cleanup and recovery of the original committed attempt.
- [x] 4.6 Replay the contention suite through the installed checker. Identify sessions, direction, row, blocker and outcomes. Reject sequential execution, an unrelated wait, a missing order and duplicate winners. Document how to inspect each witness.
- [x] 4.7 Reconcile the four recovery trials from 1.6 and 1.7 with the independent database and HTTP records. Reject an empty-read rollback inference, a stranded key and duplicate effects. Verify exit 2 for missing attribution or unresolved final evidence.

## 5. Verify the read path and adopt the baseline

- [x] 5.1 Add the active-loans query, typed projections and injected Catalog lookup. Verify page and count through an intervening committed fixture update, single reads outside write UoW and a missing title with no lending effect. Test 401 without data and 200 for each of two readers. Remove the reader filter independently from page and count, detect both leaks and verify unchanged loans, attempts and events.
- [x] 5.2 Check parameter and result metadata plus real decoded values. Catch swapped fields, nullability, cardinality and timestamp errors. Compare domain and projected activity on both sides of return using database fixtures.
- [ ] 5.3 Record per-operation statements and transactions for one and twenty loans, lock waits and controlled external calls during transactions. Detect a per-row lookup variant and document diagnostic interpretation without a timing gate.
- [ ] 5.4 Run identical seeded loan, refusal, race and recovery trials twice. Verify per-attempt provenance before comparison. Reject exchanged receipts, altered time, reassigned snapshots, SQL or participant substitution, equal totals with wrong actors and omitted observations.
- [ ] 5.5 Wire the installed checker, application tasks and join into local and CI instructions. Test affected selection, full fallback and conflicting policy or revision inputs. Preserve mandatory coverage and the distinct unadopted result.
- [ ] 5.6 Commit the complete starting service separately from proposed settings. Review the generated bindings and pin independently. Record actual project adoption before a feature candidate and verify the accepted base from a clean checkout.

## 6. Measure a return under existing ownership

- [ ] 6.1 Open the return change. Before Apply, verify the APR-01 checkpoint covers the versioned intent, owner, operation, permitted access, public outcomes, verification obligations and any required protected transition. Confirm independent review and maintainer approval without requiring future code or observations.
- [ ] 6.2 Implement and document return under the existing owner and UoW. Extract paths, SQL and execution facts from the implementation and compare with the authorized plan. Show an extra observed access cannot authorize itself. Verify 401, matching foreign and missing 404s, 200 replay and 409 for changed loan ID or another key after closure. Verify no receipt leakage or refusal effects.
- [ ] 6.3 Prove overlapping returns in both orders with identical keys (200 twice, same receipt) and different keys (200 and 409). Verify one closure, one successful return attempt and one return event. Exercise rollback, both receipts after restart and the paging race over HTTP.
- [ ] 6.4 Repeat the stable return scenario before a changed variant. Compare distinct implementation and verdict revisions, retaining the original evidence. Reject a second event and a receipt assigned to the wrong attempt.
- [ ] 6.5 Audit the feature diff and authoring steps. Publish counts and locations for new business inputs, fixtures, generated facts, manual duplicates and unresolved items. Eliminate required re-entry of derivable facts and rerun discovery.
- [ ] 6.6 Obtain the independent example verdict and maintainer acceptance. Verify model synchronization, decision links and archive for the example feature before qualifying the Harness change.

## 7. Qualify the integrated release candidate

- [ ] 7.1 Have an independent operator reproduce the documented path in a clean checkout and CI with installed artifacts. Compare reports, coverage, ownership exits 0/1/2, application results and join across both environments.
- [ ] 7.2 Repeat the Node compatibility matrix on the exact candidate. Provide pin reconstruction, unchanged project controls and separate Python evidence to independent conformance review. Resolve findings and present the reviewed revision for maintainer acceptance.

## Workflow follow-up

- Record Harness acceptance only after the maintainer decides, synchronize the affected model and decision history, then archive this change and verify the resulting specifications and links.
