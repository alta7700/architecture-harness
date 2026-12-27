# Tasks

## 1. Design and admission

- [x] 1.1 Reproduce both 0.4.1 limitations with public fixtures. Record versions, commands, observed outcomes and the scope of each control.
- [x] 1.2 Obtain independent design review and record the maintainer's authorization for the exact design.

## 2. PostgreSQL lock qualification

- [x] 2.1 Resolve the protected lock binding and its source, key, role, owner and live relation. Measure the minimum effective ACL on a disposable fixture and preserve ordinary SQL effects and grants. Reject a lock entry on a version outside the existing version 2 scope.
- [x] 2.2 Run each of two distinct command/repository bindings with identical lock SQL and one shared grant in both arrival orders. Use a reader without a claim and no parent DML. Remove the wait only from the second binding. Verify the holder, waiter, matching key, outcomes and independent read-only full-row observations of the parent. Detect a changed non-key field and deletion, and exercise an unavailable observer and missing reader privileges. Qualify wrong SQL, grant, role, row, competing session, missing observation, unrelated lock and distinct-parent controls.
- [x] 2.3 Carry the new evidence through the installed driver and independent join. Check that swapped, stale or incomplete proofs cannot qualify and that an independent violation remains visible alongside a gap.

## 3. Shared proof comparison

- [x] 3.1 Replay the protected version 2 schedule for each exact revision and verify execution and side references before comparing literal facts. Cover a read-only participant and claim-only eligibility.
- [x] 3.2 Exercise SQL, participant, result, state and a literal business runId. In a version 2-only project check separately that complete reordered rows give exit 1, missing or foreign sides give exit 2, and their combination retains the violation with exit 2. Keep the original raw captures and review digest intact. Regress legacy commands and version 3 receipts in a mixed project.
- [x] 3.3 Demonstrate packaged readiness and archive on separate Git commits, independent target baseline replay, and rejection of altered bindings or stale application code.

## 4. Release

- [x] 4.1 Build the 0.4.2 package pair, publish its hashes and pin the kit and generated workflow. Reconstruct old and new accepted project pins.
- [x] 4.2 Run clean local and hosted qualification of the installed driver, PostgreSQL and separate join. Obtain independent conformance review of the exact candidate and hand the requesting project a pinned kit and concrete recheck procedure.
