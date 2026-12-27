# Verification of Harness 0.3.5

| Artifact | Revision |
| --- | --- |
| Independently reviewed design | `15ee28d31f5649f5de60c32cf726b375f6fa23d1` |
| Package producer | `efeb801bb8dcd6764bfa1c8a7acae4df1fafe5b2` |
| Release kit | `488c9cc3b96c0f1e17d96e93c97869a5f666b1a2` |

The neutral 0.3.4 reproduction used separate commits for the implementation, evidence and verdict. Two successful implementation checks differed in 26 of 42 raw transaction observations. At the verdict commit, 36 of 42 observations differed. APR-01 was the only readiness blocker. The six other observations were identical.

The installed 0.3.5 worker replayed three previously captured consumer reports against their respective original Git plans. Each had 46 attributed observations out of 58 total. Their comparison digests, including the other twelve observations, agreed. These captures test the reported failure; the consumer's own release adoption and feature gate require new evidence on its accepted pin.

## Independent review

The implementation reviewer found that missing evidence in one scope could hide an independently established difference elsewhere. Corrections retain unique summaries, the relative order of comparable observations and stable SQL from each verified run. Diagnostics are counted from entry to return of that run. An absent successful branch can make its dependent fault probes incomplete; the last independent branch still contributes its SQL evidence.

The reviewer exercised a missing first branch and changed SQL in the final branch against the installed package. The comparator retained the SQL mismatch and the gaps together. Removing that branch alone preserved 31 verified rows. Swapping two present rows produced a blocker with all 36 rows verified. The reviewer independently checked the archive hashes and confirmed that replay preserved the raw inputs.

The reviewer recommended accepting the package producer against the reviewed design. On the final neutral project they compared the baseline and candidate React measurements and closed the ordinary BUD-01 warning. The unchanged `submit` function measured 13 against its advisory threshold of 10 in both captures, and both revisions had the same web source tree.

## Reproduction

Use the [installation and rehearsal instructions](https://github.com/alta7700/architecture-harness/blob/488c9cc3b96c0f1e17d96e93c97869a5f666b1a2/profiles/greenfield/transitions/postgres-schema.md#review-readiness-in-035) and the [pinned archive hashes](https://github.com/alta7700/architecture-harness/blob/488c9cc3b96c0f1e17d96e93c97869a5f666b1a2/profiles/greenfield/transitions/readiness-release.json). The fixture creates a separate Git history and disposable PostgreSQL databases. Its receipt directory contains the original reports, verified controls, joined task results and target decision.

On Node 24.18.0, `npm test` passed all 67 driver tests in a clean clone of the kit. With the installed toolchain and PostgreSQL 18.7, `node --test profiles/greenfield/test/transactions-review/{composite-receipts,persisted-receipts,receipt}.test.mjs` passed all 19 tests.

The local implementation `1c1c80a9`, evidence `e2544f6b` and review `315c4bf6` passed readiness and both archive checks. The canonical digest of the committed evidence report, including all raw transaction observations, remained `1bf97a927f3ea790120a5942a4a4b625e44dd7290aa6456ba1ef672375c4d839`. The rehearsal exercised 18 comparison cases, including incorrect receipt ownership or time, missing snapshots, changed stable SQL, missing summaries and interleaving with the legacy Storage command.

The [installed-package CI rehearsal](https://github.com/alta7700/architecture-harness/actions/runs/49169572850/job/151256997090) produced the same 18 outcomes. Both environments passed readiness at their own verdict commit, archive before and after relocation, two independent baseline captures and the full uncached 13-task Nx run with its join. Wrong receipt time alone returned 1 at target admission. Wrong time plus an absent snapshot returned 2 and reported both findings. The target ref stayed on its old base through both refusals and advanced on the valid evidence. The final target decision was `8ee4b0d7` locally and `2c3cbb5a` in CI.

In the separate [architecture verification matrix](https://github.com/alta7700/architecture-harness/actions/runs/49169573041), accepted-base conformance, candidate validation and the clean fixture passed. The deliberately violating and incomplete fixtures raised their expected failures.
