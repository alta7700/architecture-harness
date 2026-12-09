# Implementation and conformance review

The maintainer approved design `a11d1b4` including the UOW-01 amendment. The reviewed implementation and release pins are at `6bdb2cbf4eb43b7c6de087b5252f0357ec775b66`. Both 0.3.0 npm archives are built from producer `88bf2d3d5f08d22edcb6024c1ebd10dfb5169d1a`. [Maintainer decision](approval.md) · [Release manifest](../../../../profiles/greenfield/transitions/release.json)

## Results

| Owner commitment | Observed result |
| --- | --- |
| Reject an unlisted migration on either schema | Both installed CI entry points returned 2 for the same unlisted candidate on PostgreSQL 18.7. One database contained only the baseline. The other already contained the new table and the real second journal entry. Before and after each of the four refusals, the table and journal remained identical. |
| Use the reviewed migration inputs throughout | A clean install and a seeded upgrade produced the same accepted catalog and ordered journal. Repeating each was idempotent. The second-file fault returned SQLSTATE 22012 and rolled back the first file, retaining the old data and history. Reversing the journal order, adding an unapproved column and mismatching the UoW fixture were independently exercised. |
| Prove the shared outcome | A second connection observed the effects of Registry and Access. Sixteen runs covered two distinct successful attempts, refusal, faults after each writer, the completion boundary, expired operations, both conflict orders and recovery after lost commit acknowledgements. Both recovery queries supplied their own attempt ID and observed exactly one matching row before writing. |
| Preserve existing projects and controls | The original library and renamed TypeScript bindings were exercised. Astro-only and mixed projects generated and checked their clients, rejected a stale SDK and verified the bytes of a served site. Historical 0.2.1 replay produced six passes, two confirmed violations and one incomplete result, as expected. |
| Promote only a fully evidenced baseline | Local and hosted projects agreed on the feature commit and produced identical portable architecture evidence. All 13 independently executed Nx targets passed without cache. Both archive gates, the next baseline, its replay and the target-side Git compare-and-swap passed on both hosts. OpenSpec used the local calendar date in each archive directory. Each promotion verified its own archive commit. |

The full release workflow supplies downloadable raw reports for both independent CI jobs, their join, migration controls, the synthetic lifecycle and frontend regressions. The repository receipt records the revisions, file identities, recovered attempts, job links and output hashes. [Hosted qualification](https://github.com/alta7700/architecture-harness/actions/runs/48411551473) · [Machine-readable evidence](evidence/implementation.json) · [Single-owner regression suite](https://github.com/alta7700/architecture-harness/actions/runs/48411551417)

The repository's separate Architecture verification workflow publishes native exit codes for its deliberately failing fixtures. The clean fixture, candidate package and accepted-base project passed. The violation and incomplete fixtures exited 1 and 2, respectively. [Raw fixture jobs](https://github.com/alta7700/architecture-harness/actions/runs/48411551711)

## Independent review

The independent reviewer recommends accepting the implementation at `6bdb2cb`. All eight PostgreSQL workflow jobs passed. The review found no remaining P0, P1 or P2 findings.

Separate reviewers examined the policy and adoption chain, schema inventory and qualification, transaction instrumentation, CI and release assembly. The final reviewer did not implement the change. Review led to these tested corrections:

- Recompute the Git-derived plan on adoption, reject overlapping authorizations and verify the actual order used by the migration runner.
- Compare added probe privileges with the SQL reached by the observed command and its witnesses. Reject unrelated reads and unbound recipes.
- Verify that recovery binds the original attempt ID to the actual SQL parameter and returned row. The independent job checks this witness for each successful branch.
- Exercise the unlisted migration through both CI entry points and use a fixed, pinned worker entry that passes the Harness's own dependency checks.

The synthetic React desk retained its existing advisory complexity warning. Its UI source did not change in the enrollment feature. The release qualifies one PostgreSQL database and additive versioned SQL. A consuming project adopts its own release, schema and ownership bindings separately. Production deployment and qualification of the historical multi-feature delivery composition remain outside this change. [Consumer procedure](../../../../profiles/greenfield/transitions/README.md)
