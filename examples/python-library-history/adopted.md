# Adopted library baseline · task 5.6

The owner's delegated representative authorized the exact protected inputs in the [project decision](../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/05-project-base.md) at Harness `a61c89957ea6a7d6044a600664e8bf7bf3d9dc7e`. The [coordinator's independent review](../../openspec/changes/archive/2026-12-27-add-python-library-profile/reviews/05-pre-adoption.md) at `b56467e969c482ea0241df329da19ef9843d9dc1` covered the corrected implementation through `6623df3edf6f2cf79fe390c92e9d8a9050427e96`. The [original design](../../openspec/changes/archive/2026-12-27-add-python-library-profile/design.md) is at `deba49d439b592a3b0f430fac6e9869105495e49`.

## Custody and scope

[adopted.bundle](adopted.bundle) is the complete standalone dev history for issuance and active-loan listing. Its SHA-256 is `44d79cd73ae26d44423866dbcba227b9b0441c30a75f79b5463df8d646aa4567`. Keep [baseline-review.bundle](baseline-review.bundle) and the earlier [proposal](baseline.md) for independent comparison.

| Input | Full Git commit |
| --- | --- |
| Service | `f8dfb70accd1dc90708470db7a7e7e224ac5ab92` |
| Protected settings | `40f285335f84ec6e33e17b297b846477616f116b` |
| Runner pin | `934e44b7a3a0662711f992338af2370523b45e39` |
| Independent project review | `24bc4313a6d895fd1e3d16bb93da0601b033fad2` |
| Adopted project base | `a86c8b0d30cea5c32fb3f8844fcd31b238781f27` |
| Harness producer in the pin | `021c44eaeda768ea44242cc027516cf0379c2215` |

The only change after review is .architecture/adoption.json. It records the delegated role, distinct reviewer, decision reference, settings and runner digests, reason and an empty hard-limit list. The four earlier protected documents remain byte-identical. The approved warning thresholds are zero imported contexts per module, maximum complexity three for Catalog and five for Lending. Issuance only inserts into the outbox. The witness reads it independently.

The project commit is a transcription of the external decision under a role identity. Establish authority from the linked decision and review. A Git author field or a candidate JSON document cannot establish it. The service's original README and AGENTS.md still describe the earlier pre-adoption checkpoint because the authorized commit adds only the decision. Use this page and the actual history for the current baseline. No project OpenSpec initialization, return operation, general release or stage acceptance is included.

## Inspect without changing either history

Run from the full Harness checkout in Bash.

```bash
set -euo pipefail
history="$PWD/examples/python-library-history"
base=a86c8b0d30cea5c32fb3f8844fcd31b238781f27
review=24bc4313a6d895fd1e3d16bb93da0601b033fad2
pin=934e44b7a3a0662711f992338af2370523b45e39
project=$(mktemp -d /private/tmp/library-review.XXXXXXXX)
git bundle verify "$history/baseline-review.bundle"
git bundle verify "$history/adopted.bundle"
git clone -q -b dev "$history/adopted.bundle" "$project"
git -C "$project" fsck --full --strict
test "$(git -C "$project" rev-parse HEAD)" = "$base"
test "$(git -C "$project" rev-parse HEAD^)" = "$review"
test "$(git -C "$project" rev-parse HEAD^^)" = "$pin"
git -C "$project" diff --check "$pin" "$base"
git -C "$project" diff "$pin" "$review"
git -C "$project" diff "$review" "$base"
git diff a61c89957ea6a7d6044a600664e8bf7bf3d9dc7e HEAD -- examples/python-library-history profiles/python openspec/changes/add-python-library-profile/tasks.md
echo "$project"
```

## Reproduce the results

Use the [macOS arm64 prerequisites](../../profiles/python/baseline/README.md#preconditions) and a full Git history. The [replay](../../profiles/python/adoption/replay) selects the exact producer and base from this trusted checkout, checks both bundle digests and installs from independently provisioned offline caches. Start each run at the Harness root. The script prints the new private working directory.

```bash
profiles/python/adoption/replay stored
```

Stored mode installs the checker and reconstructs the synthetic child in a disposable clone. It checks the retained artifacts, reruns the installed join and SHA status checks, recomputes the two-run comparison and compares the results byte for byte. It requires no running database or Docker daemon.

```bash
profiles/python/adoption/replay live
```

Live mode requires the operator's authorized SSH Docker context and matching independently supplied endpoint exported as DOCKER_CONTEXT and DOCKER_ENDPOINT. Only the separate discovery regression uses that engine. The local and file-receive jobs use native PostgreSQL and independent installations. Each receiver and output directory starts empty. No push leaves the machine. Check the exact SHA with the trusted status command even after a successful Git receive.

See the [stage evidence and negative cases](../../profiles/python/evidence/adopted.md) for expected results and the division between project adoption and further qualification.
