# Independent design review · add-python-library-profile

**Verdict — conforms for design review.** No unresolved design blocker remains at `deba49d439b592a3b0f430fac6e9869105495e49` against `1df40a3866d66108b397069d35350339a2fe2495`. The maintainer decides whether to authorize Apply. The example project's adoption and return feature retain their own decisions. This review makes no claim of implementation conformance, runtime feasibility or release readiness.

## Scope and method

Reviewed the proposal, design, three specification deltas and tasks against the accepted ownership, Unit of Work, independent verification, approval and migration obligations. Inspected the change from the base and the revision after feedback on `880a7ac91e3fb8e667fc30b6fd4b56876e7f8971`. Only the seven planning files under `openspec/changes/add-python-library-profile/` differ from the base.

The sequence is appropriate for a new Python service. Exercise a real lending decision through HTTP and PostgreSQL before generalizing verification. Keep the TypeScript project on its adopted settings and prove historical checks without Python. Restrict behavioral comparison to the reference scenarios. Defer other language adapters and existing-project adoption.

## Closed findings

1. **An invisible attempt can commit later.** The revised design separates loss of database acknowledgement from loss of the HTTP response. It also holds a pending attempt while a retry contends on the same identity, with separate late-commit and rollback outcomes. The previous result is recovered or the key becomes reusable with a fresh eligibility check. See design §3 and tasks 1.6–1.7 and 4.7.
2. **Reader isolation needs separate checks on rows and totals.** Task 5.1 requires both negative controls and anonymous access checks. Tasks 6.2–6.3 define borrower and missing-resource responses, mismatched inputs, duplicate and competing return keys, and one durable closure and event. These remain proposed example guarantees for owner review.
3. **Approval must precede implementation.** The architecture-verification delta and tasks 6.1–6.2 distinguish prospective obligations and permissions from discovered SQL, registration and execution. The implementation cannot grant itself new permissions or redefine expected results.

## Conditions to preserve during implementation

- Treat task 2.1 as an early feasibility decision. Demonstrate independent attribution of a rolled-back statement and a hidden second connection even when final rows agree. Include identical SQL from distinct source sites on a reused connection. Unresolved attribution requires exit 2 and stops qualification. Retain independently established violations.
- Verify direct SQL through closed alternatives, including unexercised branches and indirect effects. Unresolved ownership blocks. Execute the read snapshot and authorization controls against real PostgreSQL.
- Use the return feature as the cost test. Show the source and destination of each duplicated fact. Required manual re-entry of a reliably derived fact fails qualification. The independent reviewer must still verify that the actual handler exercises the domain rule.
- Re-run design review for material changes to scope, ownership, observable outcomes, access, evidence or approval rules.

## Verification record

On the clean local branch at the reviewed commit, OpenSpec 2.2.0 reported 4/4 planning artifacts complete, a valid change, and 13/13 items passing strict validation. Verified working files against Git, relative document links, unique task identifiers and WHEN/THEN markers. The three deltas contain 16 requirements and 49 scenarios. The plan has 37 tasks across seven stages.

```sh
git diff --check 1df40a3866d66108b397069d35350339a2fe2495..deba49d439b592a3b0f430fac6e9869105495e49
openspec status --change add-python-library-profile
openspec validate add-python-library-profile --strict
openspec validate --all --strict
```

The proposal contains no implementation. No application tests, PostgreSQL experiments, hosted CI or deployment ran as part of this review.
