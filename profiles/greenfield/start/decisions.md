# Record one project's decisions

Use the full commit IDs from the project's own history. Each decision records its author and reason. A delegated decision also names who granted the authority and its precise scope. A successful command supplies mechanical evidence. The reviewer and decision maker supply their own verdicts.

## From brief to feature admission

1. Commit the brief. Record the independent design review and the owner's decision on the brief revision before creating the working initial application. After testing its real behavior and discovering both workspaces, record acceptance of the exact application commit.
2. Commit the [settings origin](bindings.md). Review it independently. Record adoption in a later commit in `.architecture/adoption.json` with `origin` (full settings commit), a stable `id`, distinct `reviewer` and `maintainer` identities, and arrays `deltas`, `exceptions`, `hard`. Empty arrays describe a project with no such approvals. Run the baseline check.
3. For a new capability, include a concrete `## Purpose` in its delta so OpenSpec can seed the canonical spec. Before changing production roots, commit the change's design and `obligations.json` under `openspec/changes/<change>/`. The inventory contains `change`, `acceptedApplication` and a nonempty `obligations` array. Each entry has `id`, integer `version` and `selectors`. A Markdown selector such as `specs/intake/spec.md#Requirement: Accept a submission` covers the complete requirement and its scenarios. JSON selectors use a file and JSON Pointer, such as `contract.json#/paths/~1submissions/post`.
4. Put the feature's decision files in `architecture/decisions/<change>/`. The independent review commit contains `design-review.json` with `role: "independent reviewer"`, `verdict: "approved"`, `designCommit`, the reviewer identity and findings. The separate `approval.json` commit records `change`, `authority: "maintainer"`, `decision: "approved"`, `designCommit`, the actual decision maker and reason, `independentReview: {commit, path}`, `inventory: {commit, path, sha256}`, and `obligations: [{id, version}, …]`. Use repository-relative paths. The inventory commit equals the design commit. Compute its SHA-256 over the **file bytes**, e.g. `git show "$DESIGN:openspec/changes/$CHANGE/obligations.json" | shasum -a 256`.
5. Commit the base-owned workflow and `.architecture/active-change` by feature admission. Use the resulting approved base for Apply and the implementation check. Changes to approved meaning require renewed review and decision.

## From implementation to archive

Save the raw `check` JSON outside the project. From the consumer root, set `RAW_REPORT` to that file and `EVIDENCE` to the decision directory's `evidence.json`. With the verified `HARNESS_CHECKER` in the environment, run

```sh
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dist = join(process.env.HARNESS_CHECKER, 'node_modules/architecture-harness/dist');
const { portableReport } = await import(pathToFileURL(join(dist, 'driver/lifecycle.js')));
const { digest } = await import(pathToFileURL(join(dist, 'core/public.js')));
const report = JSON.parse(readFileSync(process.env.RAW_REPORT, 'utf8'));
if (report.verdict.exit !== 0) throw Error('Resolve the findings before conformance review');
const evidence = portableReport(report);
writeFileSync(process.env.EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
console.log(digest(evidence));
JS
```

Commit that evidence. Give the independent reviewer the approved design, implementation diff, original report, tests and database observations. Upon conformance, the reviewer's separate `verdict.json` records `role: "independent conformance reviewer"`, `verdict: "conforms"`, reviewer identity and reason, `implementation`, `evidence` (the evidence commit), `reportSha256` (the printed canonical digest), `approval`, a `warnings` object mapping each reported ID to a reasoned disposition, and nonempty `modelValues: [{pointer, value}, …]` describing exactly the agreed business change. Run `accept-readiness` at the verdict commit.

Record the owner's decision in a separate `acceptance.json` with `role: "maintainer"`, `decision: "accepted"`, the decision maker and `verdict` (the review commit). In a later commit, synchronize an architecture model under `architecture/` with the reviewed values, `reason`, `approval`, `verdict` and `acceptance` (decision commit IDs). Add `{"change":"<change>","model":{"commit":"<model commit>","path":"architecture/model.json"}}` to `model-sync.json` in the active change. Verify archive readiness, run `openspec archive "$CHANGE" --yes --json`, commit the relocated change and canonical specs, and verify archive again with the same base. Run `openspec validate --all --strict` on the canonical spec and retain the report for the archived revision.
