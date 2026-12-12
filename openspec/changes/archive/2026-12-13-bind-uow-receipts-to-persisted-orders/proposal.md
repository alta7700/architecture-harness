## Why

Harness 0.3.2 compares the second of two compatible readers with the literal receipt from its own single-client trial. A database identity restarts at 1 in each isolated trial. Two successful orders in one trial receive distinct numbers. Database creation times can also change across trials. The checker can therefore reject a receipt that matches exactly the row saved for that attempt.

## What Changes

- Allow an approved command to bind generated values to independently observed rows identified by the command's attempt key. Verify receipt fields, state and exact row counts for each key.
- Apply these bindings during local verification and CI replay, including first execution, loss of a success acknowledgement, concurrent calls, retry and refusal. Keep literal expectations for existing projects and for business values such as the approved price.
- Qualify a matching driver, worker and join with a neutral PostgreSQL 18 fixture. Proposed package version is 0.3.3. Consumer adoption remains a separate decision.

## Capabilities

### New Capabilities

### Modified Capabilities

- `postgres-schema-transitions` gains a UOW-01 requirement for proving database-generated receipt and state fields in a shared transaction.

## Impact

Affected components include prospective project bindings, probe observations, scope and recovery comparisons, the Git-derived proof and the installed CI join. The command keeps its READ COMMITTED boundary, ownership and claim-then-lookup algorithm. [Design](design.md)
