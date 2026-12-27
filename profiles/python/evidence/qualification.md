# Stage 7 · review guide

This packet covers the synthetic lending example and the accepted Node 0.4.2 path. Start with [the profile boundaries and clean Python procedure](../integrated/README.md) or [the two-sided Node procedure](../node-qualification/README.md). The [independent review](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/07-stage.md) covers package `49aab2ccce56a29b3789b902a15cb9a4f4335044`. The [acceptance decision](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/acceptance.md) records the exact scope. Neither procedure authorizes a rollout.

## Revisions and authority

- [Approved design](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/design.md) at `deba49d439b592a3b0f430fac6e9869105495e49`. Review the [approval and exact deltas](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/approval.md), especially [compatibility and mandatory selection](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/specs/architecture-verification/spec.md).
- [Stage 6 decision](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-stage.md) and stage 7 starting point `698fe2cff69240ab47bf71a944c80ac5795a7a23`.
- Node comparison candidate `b0bf2d589c8029ada35acdfbcb769b0a4753bbb1`. This includes both Python packets. The evidence added after the run can be reviewed separately from the executable changes.

Use a fresh full clone detached at `49aab2ccce56a29b3789b902a15cb9a4f4335044` for the review ranges below. For the offline packet checks alone, the archived checkout also works. Set the approved SSH context and independently provided endpoint as described in the Node procedure. Keep them private.

```bash
set -euo pipefail
start=698fe2cff69240ab47bf71a944c80ac5795a7a23
export SHA=b0bf2d589c8029ada35acdfbcb769b0a4753bbb1
git diff --check "$start" HEAD
git diff --stat "$start" "$SHA"
git diff "$start" "$SHA" -- profiles/python/integrated profiles/python/node-qualification
git diff --name-status "$SHA" HEAD
git diff --exit-code "$SHA" HEAD -- profiles/python/integrated profiles/python/node-qualification profiles/greenfield src
node profiles/python/integrated/check-packets.mjs profiles/python/evidence/integrated/{primary,independent}
(cd profiles/python/evidence/node-qualification && shasum -a 256 -c SHA256SUMS)
```

## Python evidence

The [first operator](integrated/primary/result.json) used Harness `20461711d71b641778469d93b769f6df3bf48618`. The [independent operator](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/07-operator.md) ran from a detached checkout of `d7e8cecaf104eb4c688629fd4885a00fe4119152`. Its tree contains no primary packet. The full clone included a remote-tracking ref at `d7afeaae429eda5a7767ff7ea995ca850e82359f` containing that packet. The [controller](../integrated/controller) reads the selected history and creates a fresh output directory for this invocation. It runs receive before creating the local directory. Neither job uses the earlier packet as an input. Compare [both packets and original reports](integrated/README.md) with [the independent result](integrated/independent/result.json). Each operator ran an independent file-transport Git receive first and local jobs second. Four architecture, application and join triples returned 0/0/0, with 49 suite tests in each full application job. The comparison found 36 distinct executions and 24 cluster identifiers. Missing status for the base and unknown profile selection returned 2. The isolated ownership outcomes were 0 for own writes, 1 for a known foreign write and 2 for an unknown owner or mixed evidence. The mixed case retained the foreign finding. Standalone discovery remained incomplete with exit 2.

Use the [D1.4 selectors](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) only for the approved transition from library `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` to implementation `26039a0a8bfcbfa451f6df2767bab52e260769d8`. The external producer, settings and pin remain fixed. Archive `45473179a4af87ce88e6b56723e67e76cde87080` has a separate integrity check and no extension of execution authority.

These observations use native PostgreSQL 18.3 and Python 3.14.3 on macOS arm64, one provisioned account with shared dependency caches and a same-host clock. The [remote discovery report](integrated/remote-discovery.json.gz) is a separate limited-scope check. No hosted CI, isolated machine, production service, external delivery or cross-host clock was qualified.

## Node compatibility

One uninterrupted [run](../node-qualification/run) from a clean detached checkout compared historical Harness `9bb0ac35b50c1d6792b3b64b05e4d79e3b39f2a4` with the candidate above. Exit 0 included both installations, test suites, fresh project installations, joins, adverse controls, cleanup and packet verification. The checkout remained clean including ignored files.

| Observation | Historical | Candidate |
| --- | --- | --- |
| TAP tests passed | [68/68](node-qualification/historical.txt) in 647889.342041 ms | [68/68](node-qualification/candidate.txt) in 680259.604 ms |
| Failures, cancelled, skipped, todo | 0, 0, 0, 0 | 0, 0, 0, 0 |
| Selected findings and exits | [33 controls](node-qualification/historical-controls.json) | [33 controls](node-qualification/candidate-controls.json) |
| Baseline architecture | [0 with one warning](node-qualification/historical-architecture.json.gz) | [0 with one warning](node-qualification/candidate-architecture.json.gz) |
| Full application selection | [0](node-qualification/historical-application.json.gz) | [0](node-qualification/candidate-application.json.gz) |
| Genuine join | [0](node-qualification/historical-joined.json.gz) | [0](node-qualification/candidate-joined.json.gz) |
| Substituted head, policy and digest | [2/2/2](node-qualification/historical-join.json) | [2/2/2](node-qualification/candidate-join.json) |

[Comparison](node-qualification/comparison.json) records both private TAP digests, normalized summaries and uncompressed report digests. The [packet manifest](node-qualification/SHA256SUMS) has SHA-256 `a8af6cd131ea3e91f0bdb0d50b8a60a65b2f901063dfa4e8dd9ee69fcc7e2e00`. The normalized summaries matched the [historical reference](node.txt) byte for byte, SHA-256 `5697cbd0c9733cc9db7ef91ed3592ec0dc456cbd324415cfdf666229554c0409`. The two `*-join.json` records include the pins and coverage sets by count and digest. They differ only in kit revision. Raw TAP, connection details and private logs stay outside Git.

### Pin and project

Each side reconstructed [0.4.2](../../greenfield/transitions/shared-review-release.json) from producer `3d5f59fa27e9fe187edb179f1b20211323046a28`. The archives, runner and toolchain records matched byte for byte. The project installation also checked the driver, toolchain and shrinkwrap against the committed settings.

| SHA-256 input | Value on both sides |
| --- | --- |
| Driver archive | `af1d26915ec8e0a240746d298a0273a4fc9a9185434d77b6cebe05a6c85dff9c` |
| Tool archive | `3c81bcbc20ae1faee713f1a7ecaec0a416fb85c8a25f6e5a4e7897004fbfa808` |
| Installed driver | `44cfc88304a0c57f88802653b7d14048ac2d24c9c645cfce2f6906e1d54c15ff` |
| Toolchain content | `f19f434605a90bf4b222f4f5fc2a3892a41f972fe6b1d127d1ef2919e5944568` |
| Effective project policy | `6f706b339ec1e5e656b425c26d6ff50d5c0cea70c70503043bb23011e1661611` |

The upstream suites use the original library. The extra join uses the historical factory's synthetic React navigation opt-out fixture because the original library predates 0.4.2. Only the historical kit created it. Both installations checked independent clean clones of one bundle at base and head `f25262d87ecac2692248240f6a9e37972f74260a`, tree `8c4f718d502ea1c3a63c13e219ae3725512dc504`, with unchanged `.architecture` tree `6d2472505065e4a4ea85a634d8007f1536c18ba2`. This is an equal-revision baseline. It does not exercise adoption or a product upgrade.

### What the checks established

The [comparison code](../node-qualification/compare.mjs) matched the selected owner, actor, table and reason fields and exit codes. The 12 ownership, 10 contract and 11 transaction records on each side comprise six exits 0, eight exits 1, fifteen exits 2 and four direct contract comparisons without a process exit. An owner write passed, the Catalog write to Storage’s `storage.bins` table failed with 1, and an unowned dataset gave 2. A combined unknown site and known foreign effect retained the blocker at exit 2. A renamed used field and premature commit each gave 1. An omitted mounted operation and unresolved session each gave 2. The full named suites also exercised lock ordering, competing claims, receipts, rollback and replay. The separate shared enrollment suite and wider delivery workflows are outside this matrix.

[Each project check](../node-qualification/side.mjs) used separate architecture and application databases. All nine required architecture results covered the exact expected sets with no unresolved entries. DEP, OWN, EVD, UOW and APR each covered 30 entries. Four budget scopes covered 22, 4, 9 and 8. Both reports retained the BUD-01 complexity warning at `apps/web/src/MoveCopy.tsx:44:3` with 13 against 10. Nx 24.1.1 ran the only selected target `library-checks:contract` uncached. This fixture does not cover the routed UI or every library test. The kit's consumer join invoked the installed schema verifier. It rejected separate application report substitutions of the parent SHA for head, parent SHA for policy and zeroes for the policy digest. Corresponding architecture, application and joined reports matched byte for byte across installations.

### Environment and exclusions

The local client used macOS arm64, Git 2.54.0, Node 24.18.0, npm 11.16.0 with a populated offline host cache, psql 18.3 and Docker CLI 29.9.2. The restricted Node path excluded Python, Python 3, Python 3.14 and uv. No Python kit was installed there. This tests command availability on that path. It makes no claim that the entire host or a base image lacks Python binaries.

Only the authorized remote SSH context was used. Endpoint inspection preceded server identity checks, including after child environment filtering. Engine 29.10.2 x86_64 ran PostgreSQL 18.7. The transport used SSH loopback forwarding, synthetic inputs and temporary labelled volumes. The matrix and join cleanup checks found no remaining labelled containers or volumes. This operator ran no local Docker daemon or containers. Build and package caches may persist.

An excluded trial of the historical join stopped with architecture exit 2 during dependency image construction. The available worker diagnostic did not establish the cause. Six separate diagnostic builds reported npm EIDLETIMEOUT. The seventh completed with the same recipe. The next isolated join trial passed. The complete run above followed these probes with a warm builder, unchanged registry settings and unchanged worker and test timeouts. A cold registry path remains unqualified. No partial 67/68 result, interrupted run, disk exhaustion, isolated trial or earlier matrix contributes to these totals.
