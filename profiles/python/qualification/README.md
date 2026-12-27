# Verify the authorized implementation

Start in a clean full Harness checkout containing this directory. Use the [offline native prerequisites](../baseline/README.md#preconditions) on macOS arm64. Keep both executor and trusted controller free of unrelated credentials. These jobs start disposable native PostgreSQL 18.3 instances. Neither command calls Docker. The additional remote discovery trial belongs to the [earlier proposal](../../../examples/python-library-history/return-transition.md).

```bash
profiles/python/qualification/replay stored
profiles/python/qualification/replay live
```

Each command allocates and prints a new private directory. Keep the path for inspection. The two modes are independent.

- **Stored** restores original bytes from the [new evidence directory](../evidence/return-implementation/), checks SHA-256, reconstructs the two pinned installations and verifies the positive joins. It needs no database service. It uses one reconstruction of the successor for both sets of reports, checking both retained pins.
- **Live** performs a fresh unmodified adopted replay, then starts [two implementation runs](jobs) using independent installations. The second receives only the selected SHA over Git file transport in a private bare repository. The producer's post-receive hook starts the jobs. The controller checks the received ref and runs the separate SHA status command again after the event command. Both jobs and join must return zero. This is a local CI fixture on the same host, account and caches. No hosted CI or independent operator qualification is implied.

The [controller selection](select) ignores ambient transition variables. It chooses [the real authorization](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) and restores the library, implementation and old base from the exact package selected by that decision. The package SHA takes precedence over the earlier proposed selector in the historical trial notes. The producer reads review and authorization only from the protected Harness history and verifies the chain in the independent library object store. Neither the active branch name nor a candidate file grants authority.

[Verification](verify) first rejoins each matching pair and demands byte equality with the original successful join. [Inspection](inspect.mjs) checks both grants, canonical envelopes, the complete generated inventories, caller digests, both ID matrices, distinct runs and clusters, warnings and the installed client. Only after both positive runs does the controller compare their PostgreSQL reports using the installed comparer. It also runs the separate recheck on each and requires the same stable per-attempt facts. The derived PostgreSQL files are deterministic pretty-printed copies of the enclosed reports with a final newline. The enclosing original byte streams remain intact. The installed comparison edits copies for negative controls. Do not count a failed mixed-revision join, a partial run or an interrupted process as a successful positive test.

Retain the [summary](../evidence/return-implementation/summary.json) and [comparison](../evidence/return-implementation/comparison.json). In stored mode both must reproduce byte for byte. Fresh times, execution IDs and raw digests vary in live mode. Treat the historical isolated trials with pending status and the new authorized jobs as separate evidence. The inner discovery component continues to report discovery-only scope. The installed outer job checks the complete set.

## Future independent verdict · instructions only

The independent reviewer starts at the exact implementation in the [implementation bundle](../../../examples/python-library-history/return-implementation.bundle). Keep the review commit a direct child of that SHA. Review the actual diff and bindings under [steps 6–8](../transition/README.md#chain-for-a-subsequent-external-decision). A new independent selector in trusted Harness history must bind that record-only diff. The task bookkeeping tip and the pin branch are ineligible. Do not execute this procedure until the record decision exists.

After that separate decision, use the **stored** directory above for the original implementation pair. The controller supplies absolute paths for `root` (trusted full Harness history), `work` (the printed stored directory) and `library` (clean independent project clone with the implementation, approved proposal objects and verdict present). Supply the exact external record decision in `selection` and project verdict SHA in `verdict`. Use Bash. The original producer stays unchanged. No variable below creates a decision.

```bash
set -euo pipefail
source "$root/profiles/python/qualification/select"
activate_selection
export AH_RETURN_LIBRARY="$library" AH_RETURN_RECORD="$selection"
cd "$library"
test "$(git show -s --format=%P "$verdict")" = "$head"
git diff --check "$head" "$verdict"
git diff --no-renames --binary "$head" "$verdict" > "$work/review.diff"
b="$work/next/profiles/python/baseline"
"$b/run" "$library" "$base" "$verdict" "$work/verdict-local"
"$b/event" "$library" "$base" "$verdict" "$work/verdict-event"
"$b/status" "$base" "$verdict" "$work/verdict-event/reports"
compare="$work/local/checker/postgres/records.mjs"
node "$compare" "$verdict" "$work/local" "$work/verdict-local" > "$work/local-record.json"
node "$compare" "$verdict" "$work/event/reports/$head" "$work/verdict-event/reports/$verdict" > "$work/receive-record.json"
```

Keep both original pairs, both new pairs, diff and both comparison outputs. Exit 1 means verified outcomes differ. Exit 2 means insufficient authority or evidence. Neither result permits acceptance. An authorized comparison does not itself accept the feature or adopt a new baseline.

## Review the feature separately

[Design decision](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-design.md) · [Transition decision](../../../openspec/changes/archive/2026-12-27-add-python-library-profile/decisions/06-transition.md) · [Authoring audit](../../../examples/python-library-history/return-audit.md).

In the printed directory, inspect the implementation without switching the project branch.

```bash
cd "$work/app"
git diff --check c11d6f4 26039a0
git diff c11d6f4 26039a0
git diff --exit-code a86c8b0 26039a0 -- .architecture db scripts uv.lock pyproject.toml
git grep -nE 'return_handler|return_uow|decide_return|return_routes' 26039a0 -- src tests
openspec validate return-loan --strict
```

Read the project change at `openspec/changes/return-loan/` against P2 `046b150f07d8f01203145cb9eb9a6929509c71c3`. Inspect D1.1–D1.4 and R1–R4, V1–V4. Trace the wiring in Lending `public.py`, the authenticated route, the claim and recovery branch before protection, the call to the pure decision in `application/returns.py`, and the completion predicate in the existing unit of work. Challenge whether the decision is actually on the production path. Check guarded writes, denied access, both issuance orders and the HTTP paging barrier against the implementation and integration tests.

In either architecture file, inspect `postgres.evidence.backend.payload.checks.commands`. Start with raw calls and correlate the links with reader, key, operation, process, session, transaction, task, binds and snapshots. Check the two return-key and two return-copy orders, six faults and four recovery cases. Use `discovery.evidence.backend.head.observations` for both configurations. Check the two preceding legacy calls separately from actual return traffic and verify both neighboring rows. Application reports contain each independent command, exit and output. The comparison retains controls alongside the per-attempt projection. Keep the original bytes with it.
