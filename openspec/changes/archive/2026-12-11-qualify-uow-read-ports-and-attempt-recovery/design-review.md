# Independent design review

| Item | Revision or result |
| --- | --- |
| Base (accepted local 0.3.1 upgrade work) | `69c525bd63778eb6beba066f58875dc1413a1cd2` |
| First design | `44bb100c5219fbc0bb6bb637548fe0ccdf884373` |
| Reviewed design for maintainer approval | `fbccd05607f50ac41d8b95483b59602d41dd4b00` |
| Transaction semantics reviewer | Recommended approval of the revised design |
| Acceptance criteria reviewer | Recommended approval of the revised design |

## Evidence available at design time

The 0.3.1 baseline observation used the installed verifier from producer `0556f34e0e0c2e25852beccdf2293f93b0d0bf1a`, a synthetic ownership inventory and real PostgreSQL 18.7 query results replayed into the recovery predicate. The read-only control reported `Missing competing write or command read for public.controls`. In the committed-attempt case the INSERT affected zero rows, the SELECT returned one, and both key comparisons matched. The predicate still returned `beforeWrites=false`. A lookup-first control returned `beforeWrites=true`. The reproduced report had SHA-256 `cb419fa65114ddcaae93205e5d1a3d928a85f6d84036cab7bddcdbdb25d264e7`. Full command execution and two-client schedules on the proposed checker are implementation acceptance tests.

## Review outcome

The transaction reviewer traced the submitted design through validation, runtime recording, verification, plan projection and CI join. The scoped Catalog read, compatible shared locks, both update orders, omitted conflict target with a nullable second unique key, fresh insertion and replay are consistent with the adopted single READ COMMITTED transaction. The lookup-first and writer-only paths retain their existing contract.

The acceptance reviewer found that the first design could be tested with identical initial and replay refusals. The existing worker and join compare a replay with the initial result. Such a test would miss that defect. The revised specification binds the responses separately. The synthetic command first returns PRICE_CHANGED and persists a closed attempt. On replay it must return ATTEMPT_CLOSED to the same caller with the identical closed row and no order. A replay returning PRICE_CHANGED must fail even when the stored state matches. On success the replay must return the original order receipt. The consumer supplies its own public responses.

Both reviewers checked the correction at the exact reviewed revision and reported no open findings. OpenSpec 2.2.0 passed `openspec validate qualify-uow-read-ports-and-attempt-recovery --strict` and `openspec validate --all --strict` (13 of 13). `git diff --check 69c525b..fbccd05` passed. The maintainer decision is pending.
