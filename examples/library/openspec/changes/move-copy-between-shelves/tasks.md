# Tasks

## 1. Storage command and persistence

- [x] 1.1 Exercise the pure capacity rule and a move command with narrow fake ports. Cover unknown copy, stale source (including replay), unknown destination, full shelf and one update on success. Assert zero placement writes on every known refusal.
- [x] 1.2 Bind the move port through the shared Unit of Work. Lock one copy, then the two shelves in canonical order, count in a subsequent statement and update the existing row. Test one changed copy among siblings, rollback after an injected post-update fault, and loss of acknowledgement after an actual commit on PostgreSQL.
- [x] 1.3 Run independent-session move/move and move/intake last-slot controls, both mixed winners, concurrent stale commands on one copy and opposite-direction moves. Capture the blocking PIDs and explicit pre-count shelf-lock witness. Demonstrate that bypassing intake serialization fails the control.

## 2. Public API and desk

- [x] 2.1 Register the owner-local operation, generate OpenAPI and client types offline and compile the actual client. Check the original four operations against the accepted baseline and the new operation against each approved schema and outcome. Test malformed input, equal shelves, unknown IDs, precedence, long/overflow copy IDs and a successful lookup above 99,999. Update the reviewed import and route inventories.
- [x] 2.2 Add the Russian move interaction to a physical copy card. Use the observed source and the selected destination, persist pending state before dispatch, and reconcile through fresh public reads. Exercise success, full, stale, failed reads, a reload after an uncertain commit and deliberate subsequent action in Chromium. Check the POST count, copy identity, both shelves and unaffected siblings.
- [x] 2.3 In disposable variants drop the placement on full refusal and remove or widen its public contract. Retain the clean import graph for the behavioral defect, the failing public-state oracle and the failing contract check. Preserve all prior baseline guarantees. Run lint, format check, contract freshness, build and the complete library tests.

## Workflow follow-up

- Before starting tracked implementation, record the independent design review and explicit maintainer approval of the standalone design commit and obligation versions. Establish the reviewed and adopted project bindings/runner and verify pre-Apply on the actual library history.
- Run the accepted immutable checker locally and in hosted CI over the same base and implementation. Obtain independent conformance review of the diff, writes, contracts, React behavior, adverse controls and warnings. Present the implementation and evidence to the maintainer for acceptance.
- After acceptance, synchronize the project model, retain the reasons and immutable decision/evidence locators, check archive readiness, archive the native library change and verify its canonical spec and receipts after relocation.
