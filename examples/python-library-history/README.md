# Review the first loan · stage 1, task 1.1

[Stage 6 accepted example and archive verification](return-archive.md)

[Stage 6 independent verdict comparison before acceptance](return-comparison.md)

[Stage 6 implementation evidence and independent review handoff](return-qualified.md)

[Stage 6 return proposal and pre-Apply replay](return-proposal.md)

[Adopted stage 5 baseline and verification](adopted.md)

[Stage 5 service, proposed settings and pin](baseline.md) extend this independent history for review.

The [stage 1 implementation and independent review probe](first-loan.md) continue this history in a separate full bundle. The commands below still reproduce the four pre-code commits.

**The owner's delegated representative approved the brief after independent review.** See the [decision and its scope](architecture/decisions/first-loan.md). Read the [one-page brief](architecture/brief.md), [agent entry](agent-entry.md) and [independent verdict](architecture/reviews/first-loan.md). These files mirror the [project history](library.bundle). The second file is named `AGENTS.md` inside the project. The verdict covers the proposed brief at `6744c7a`, packaged in Harness commit `8d346959f07897d5934c59abc9036bce55378261`.

| Project commit on `dev` | Contents |
| --- | --- |
| `269a372f5cd876d06d53ee29dc348d15bec329ee` | One sentence in `architecture/brief.md` after `git init -b dev` in a new empty directory |
| `6744c7a27ea34adfc6f5db8120df0b3e5ec555f5` | Proposed L1–L5 v1 and startup instructions for the next agent |
| `f998d538d4b6bce16e2757321a6e5d66aef246c8` | Independent review of L1–L5 v1 before any application code |
| `5186c153806349233f79cbac690c088eea676589` | Delegated decision authorizing L1–L5 v1 before implementation |

At this checkpoint the project has no application code, bindings or remote. The starter is pinned at Harness `1df40a3866d66108b397069d35350339a2fe2495`. The [Harness design](../../openspec/changes/archive/2026-12-27-add-python-library-profile/design.md) at `deba49d439b592a3b0f430fac6e9869105495e49` sets the exercise. Neither revision grants project authority.

## Replay the checkpoint

Run in Bash from the Harness root. Verify a complete single-branch bundle, a four-commit chain and identical review files. The clone is disposable. Its origin points to the local bundle.

```bash
set -euo pipefail
files="$PWD/examples/python-library-history"
bundle="$files/library.bundle"
root=$(mktemp -d)
project="$root/library"
first=269a372f5cd876d06d53ee29dc348d15bec329ee
brief=6744c7a27ea34adfc6f5db8120df0b3e5ec555f5
review=f998d538d4b6bce16e2757321a6e5d66aef246c8
decision=5186c153806349233f79cbac690c088eea676589
echo "5c341ce9e29dc92c35d559a1c6dcc0cfa77be5af7786e57524ef0b6783cada1c  $bundle" | shasum -a 256 -c -
git bundle verify "$bundle"
test "$(git bundle list-heads "$bundle")" = "$decision refs/heads/dev"
git clone -b dev "$bundle" "$project"
git -C "$project" fsck --full --strict --no-reflogs
test "$(git -C "$project" rev-list HEAD)" = "$(printf '%s\n' "$decision" "$review" "$brief" "$first")"
test "$(git -C "$project" ls-tree -r --name-only "$first")" = architecture/brief.md
test "$(git -C "$project" ls-tree -r --name-only "$brief")" = "$(printf 'AGENTS.md\narchitecture/brief.md')"
test "$(git -C "$project" diff --name-only "$brief" "$review")" = architecture/reviews/first-loan.md
test "$(git -C "$project" diff --name-only "$review" "$decision")" = architecture/decisions/first-loan.md
git -C "$project" show "$first:architecture/brief.md"
git -C "$project" diff --check "$first" "$decision"
cmp "$files/architecture/brief.md" "$project/architecture/brief.md"
cmp "$files/agent-entry.md" "$project/AGENTS.md"
cmp "$files/architecture/reviews/first-loan.md" "$project/architecture/reviews/first-loan.md"
cmp "$files/architecture/decisions/first-loan.md" "$project/architecture/decisions/first-loan.md"
git -C "$project" log --reverse --format=fuller -p
```

## Reproduce the starter's missing evidence

Continue in the same shell in a full Harness checkout. Node 24.18.0 and npm 11.16.0 installed the [pinned 0.4.2 kit](../../profiles/greenfield/transitions/shared-review-release.json) outside the example. Running its TypeScript discovery on the first commit returned exit 2 with the single gap `Missing regular committed file: package.json`. This control cannot verify Python. No application or database checks ran.

```bash
kit="$PWD/profiles/greenfield/start"
node "$kit/setup.mjs" install-shared-review "$root/checker"
rc=0
node "$kit/run.mjs" onboard --checker "$root/checker" --project "$project" --head "$first" > "$root/gap.json" || rc=$?
cat "$root/gap.json"
test "$rc" = 2
node -e 'require("node:assert/strict").deepEqual(require(process.argv[1]).gaps, ["Missing regular committed file: package.json"])' "$root/gap.json"
```

## Questions for independent review

Compare the project diff with [tasks 1.1–1.8](../../openspec/changes/archive/2026-12-27-add-python-library-profile/tasks.md), the [Python scenarios](../../openspec/changes/archive/2026-12-27-add-python-library-profile/specs/greenfield-python-profile/spec.md) and [PostgreSQL scenarios](../../openspec/changes/archive/2026-12-27-add-python-library-profile/specs/postgres-schema-transitions/spec.md).

- Do L1–L2 protect the actor, permission and last copy through the decision, with a precise commit point and zero effects on refusal?
- Do L3–L4 distinguish all four failures, bind the original receipt to its reader and input, and prevent reissuance while an attempt is invisible?
- Does L5 require evidence of the actual decision, both acquisition orders, rollback and durable effects? Are the alternatives and their costs clear?
- Does the decision stop at issuance, leaving listing and adoption to stage 5 and a separately authorized return to stage 6?

Task 1.1 is complete. Implement the first loan on a descendant of the decision commit. Stage 1 still requires independent review of the implementation and its actual test evidence.

## Local checks on the original two-commit proposal at Harness `8d34695`

- The replay above passed. The original installation used the offline npm cache. The clone reused that checker. Inspection of `git cat-file --batch-all-objects --batch-check` and the full patch history found two commits with synthetic identities, four trees and three text blobs.
- `pandoc -f gfm -t html` (3.9.0.2) and offline Chrome 159.0.8154.113 print output gave one A4 page at 10.5 pt with 16 mm margins. The review files contain Markdown only.
- OpenSpec 2.2.0 passed `openspec validate add-python-library-profile --strict` and `openspec validate --all --strict` (13/13). No task was completed at this checkpoint.
