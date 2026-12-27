# Compare the reviewed return revisions

Run from a trusted **full** Harness clone on macOS arm64 with the [offline prerequisites](../baseline/README.md#preconditions). Reserve space for two installations and concurrent native database clusters. No Docker or hosted service is required. Use an account with the pinned caches and no unrelated credentials.

```bash
profiles/python/comparison/replay stored
profiles/python/comparison/replay live
```

Use either mode independently. Each prints a new private directory and exits unsuccessfully on a missing positive check. A retry must use a fresh directory. No command creates a review, authorizes a change, updates a baseline, edits either project revision or archives a specification.

## Exact inputs

The [controller](replay) uses the [transition selectors](../qualification/select), including the [authorized full package](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md). The scheduler separately selected [this record](../evidence/return/record.json) at `58cdd5b546bf810fb815c3fe6b8ba5ee8da7725a`. The controller verifies the original [bundle and diff](../../../examples/python-library-history/return-verdict.sha256) and the only parent. It restores both original implementation pairs from Harness `3c78cd5817a80efe5293d2400597bdba3f5d9f6f` using Git objects. SHA-256 checks cover the 24 original inputs. The candidate has no role in choosing any of these revisions.

- **Stored** reconstructs one installed kit at the same immutable producer and restores the actual reports, pins and exits. The controller checks the [checksums](../evidence/return-comparison/SHA256SUMS), then compares both regenerated record reports, the within-revision comparison, summary and controls byte for byte. It does not start a cluster.
- **Live** starts fresh jobs only on the selected verdict revision. It installs the same producer independently for local and receive runs. It sends the exact SHA to a temporary bare Git repository by file transport. The receive hook runs the two jobs and join. The controller checks the received ref and calls the producer's status command separately after the event. Success requires both matching joins and statuses. As in stored mode, it compares each new pair against its corresponding preserved implementation pair. Retain the private directory to inspect new raw files.

## What counts as evidence

[Verification](verify) checks the recovered runner against every pin and rejoins both verdict pairs. The installed [records program](../postgres/records.mjs) receives the original local implementation directory with the local verdict directory, then the original CI implementation directory with the CI verdict directory. It recomputes both joins in each call, rechecks both raw captures against their respective trees, verifies ancestry and the authorized diff, compares obligations, tool and source inputs and reports differences by attempt. Each record report retains both complete plans, actual inputs, grants, execution identities, clusters, raw digests, file hashes and stable projections. The original files retain dynamic timestamps and all raw observations.

[Inspection](inspect.mjs) binds these results to the original file hashes and grant, checks the new grant including its exact record selector, regenerates the protected inventory and checks both precision matrices on each of four architecture captures. It requires four separate clusters and 20 distinct execution identities. Each stable projection must agree with the already retained implementation comparison. The installed same-revision comparer then checks the two verdict captures independently. It exercises controls on copies, including a second event and receipts attributed to the wrong attempts. Business times remain literal. Dynamic closure instants are validated per transaction against native PostgreSQL log times on the same host.

[Negative tests](controls.mjs) require mixed revisions to fail in both directions, a missing architecture file to block comparison, a substituted pair to fail, and removal of the separate record selector to leave comparison incomplete. The missing-file test copies the other six input files into an empty directory. The original pairs stay intact. Contradictions in complete evidence give 1. Missing mandatory evidence gives 2, with any independent findings retained. Neither failed controls nor the discovery-only component provide a positive join.

From the private directory inspect `original-local/`, `original-receive/`, `local/` and `event/reports/ac9e7abcecf9ddf321a634f9a4add1524c690c94/`. Compare `current.diff` with the [selected binary diff](../../../examples/python-library-history/return-verdict.diff). See [the review handoff](../../../examples/python-library-history/return-comparison.md) for the independent project history and acceptance boundary.
