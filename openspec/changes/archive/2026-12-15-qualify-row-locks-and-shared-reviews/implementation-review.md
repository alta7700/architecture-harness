# Verify parent row locks and revision-bound shared proofs

| Artifact | Git revision |
| --- | --- |
| Approved design | `873ac53c06b46aa427cfa0d121f7cc697d7598de` |
| Independent design review | `e578fae48e9ffc79f66e7e6db25d3f9005a3c79a` |
| Package producer | `3d5f59fa27e9fe187edb179f1b20211323046a28` |
| Kit, join and generated workflow | `9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4` |

Two installations built both npm archives from the named producer, using Node 24.18.0. SHA-256 was `af1d26915ec8e0a240746d298a0273a4fc9a9185434d77b6cebe05a6c85dff9c` for the driver and `3c81bcbc20ae1faee713f1a7ecaec0a416fb85c8a25f6e5a4e7897004fbfa808` for the toolchain. Given a consumer base that had adopted 0.4.1, the new kit reproduced the historical runner, toolchain and driver shrinkwrap byte for byte. It also reproduced both archives and the installed fingerprints from a synthetic 0.4.2 base. The generated consumer workflow checks out the kit by its full revision. [Distribution manifest](https://github.com/alta7700/architecture-harness/blob/9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4/profiles/greenfield/transitions/shared-review-release.json)

## What independent review changed

The reviewer observed that changing a successful holder's COMMIT to ROLLBACK could leave the earlier candidate green. The installed verifier checks that the actual holder committed and dispatched its bound write after obtaining the lock. A stale request that made no business change can roll back. Tests also remove only the second command's locking call while leaving both repositories and their identical SQL in the source.

Review of a partially missing version 2 capture exposed two different failure modes. A lost observation could hide a wrong result in another attributable part of the same execution. A return value attached to an entirely foreign invocation could be counted as a violation of the current command. The verifier retains independently attributable facts on both revisions and reports a coverage gap for a foreign side. Another review control copied a genuine execution under an unknown command name. The driver and join now resolve the captured inventory against the protected Git bindings before dispatching individual replays. Business payload fields named `runId` compare literally.

## Reproduce the qualification

Use the kit above, Docker, Node 24, OpenSpec 2.2.0 and a dedicated PostgreSQL 18 database. Export its connection as `HARNESS_POSTGRES_URL` and set `PLAYWRIGHT_BROWSERS_PATH` to an absolute path before installing Chromium. The application job runs Nx in a temporary home. From the kit checkout:

```sh
npm ci --prefix examples/library --ignore-scripts --no-audit --no-fund
examples/library/node_modules/.bin/playwright install chromium
trial=$(mktemp -d)
node profiles/greenfield/start/setup.mjs install-shared-review "$trial/checker"
for scenario in parent-lock reviewed-literal mixed-review; do
  node profiles/greenfield/transitions/rehearse.mjs --scenario "$scenario" \
    --checker "$trial/checker" --out "$trial/$scenario" || exit 1
done
```

In the parent trial PostgreSQL denied the scoped lock with SQLSTATE `42501` while the one approved column grant was withheld. Both commands acquired the same parent in both arrival orders after restoration. Independent PostgreSQL and application observations identified the winning request, the stale request and the unchanged parent. Changing the non-key numeric value beyond 20 decimal places, deleting the row and withholding an observer privilege each produced its expected diagnostic. [Parent controls](https://github.com/alta7700/architecture-harness/blob/9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4/profiles/greenfield/transitions/fixture/parent-lock/qualify.mjs)

## Installed results

| Synthetic project | Evidence exercised | Hosted target verdict |
| --- | --- | --- |
| Immutable desk and two revision commands | Four separately attributed waits, 27 negative controls and eight PostgreSQL controls | Adopted; [downloaded join](https://github.com/alta7700/architecture-harness/actions/runs/49421610014/job/152132789811) returned 0 |
| Literal outcomes with scoped reads | 31 scoped and six legacy observations. Of 29 comparison controls, one returned 0, eight returned 1 and twenty returned 2 | Adopted; [downloaded join](https://github.com/alta7700/architecture-harness/actions/runs/49421610014/job/152132789712) returned 0 |
| Claim-only v2, generated receipts v3 and legacy | 15 v2, 36 v3 and six legacy observations. Of 28 controls, one returned 0, six returned 1 and twenty-one returned 2 | Adopted; [downloaded join](https://github.com/alta7700/architecture-harness/actions/runs/49421610014/job/152132789776) returned 0 |

All 18 PostgreSQL workflow jobs passed on the kit revision. Each of the three projects recorded implementation, portable evidence and independent verdict in separate Git commits. The jobs performed readiness, archive and target-side adoption and transferred the Git history and separate application and architecture reports to a fresh runner. Each downloaded join reported 13 successful application targets. The two intentionally failing jobs in the separate architecture workflow propagated their expected native results. Their raw reports record exit 1 for the forbidden dependency and exit 2 for the unresolved target. [PostgreSQL workflow](https://github.com/alta7700/architecture-harness/actions/runs/49421610014) · [Architecture controls](https://github.com/alta7700/architecture-harness/actions/runs/49421610233)

The clean kit checkout passed all 67 root tests with `npm test` and all 44 package control cases with `npm run verify:package`. The local PostgreSQL regression suite passed all 63 cases with `node --test --test-concurrency=1 profiles/greenfield/test/schema-transition.test.mjs profiles/greenfield/test/transactions-review/*.test.mjs`.

All three clean local rehearsals also completed both baseline checks, the uncached 13-task Nx run, the independent join and the target-side ref update. The disposable targets adopted `bad46afa` for the two lock commands, `3f637748` for literal outcomes and `9f5b5880` for the mixed project. Three negative target-adoption controls for the literal project returned 1, 2 and 2, and left the accepted ref on its previous base. The local literal controls also submitted the exact same extra row on both sides to verify that the command inventory independently rejects it.

An independent conformance reviewer returned **conforms** for the exact producer and kit above. They recomputed the complete reviewed report digest from the stored evidence, obtaining `4d127936908c167563f03a2f0b4097cbb0b6026ccef2b5e82fac38b908352281`, and independently ran the join against the preserved project inputs. It returned 0 for the original pair and 2 when the blocking observation came from the other command. A separate review also injected an identical out-of-inventory observation into both reports. Both unknown and mislabelled legacy command names yielded incomplete evidence.
