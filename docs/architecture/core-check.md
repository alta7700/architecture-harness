# Running the graph and budget check

Use Node 24 and Git. From the package checkout run `npm ci --ignore-scripts`, `npm test` and `npm run verify:package`. The last command builds and packs the CLI, installs it in a fresh consumer using the pinned dependencies and the available npm cache, creates deterministic Git histories, and writes the tarball, full reports and revision manifest under `artifacts/`. Each report contains the native graph output and the ESLint messages for its measurement. The manifest includes the tarball SHA-256 and one comparison digest per check. The comparison covers the input, required scope, adapter results, resolved edges, measurements and verdict.

Install the resulting tarball into a separate consumer. From any directory inside the project being checked, run its binary with the full accepted and candidate commit IDs.

```sh
architecture-harness check --base "$accepted_sha" --head "$candidate_sha" --change "$change_id" --format json >report.json
```

The optional change ID selects scoped decisions at the base. The process returns 0 for complete results including ordinary warnings, 1 for a complete result with a blocking finding, and 2 for incomplete verification. A report can contain both a proven violation and an evidence gap. Native diagnostics and measurement witnesses are available inside the JSON even when the process fails.

## Initial adoption and later changes

The maintainer adopted the [Harness binding](../../.architecture/project.json) and checker at [ae3e46f](https://github.com/alta7700/architecture-harness/commit/ae3e46f4549c3932143e165cf8f6b91f08b34aa9). The [decision record](../../.architecture/adoption.json) was committed at [06fc0ed](https://github.com/alta7700/architecture-harness/commit/06fc0edb89bb31197e752726fdf7e348fa66797a). Its scope is the committed TypeScript under `src`. Driver may import the public Profile and Core entries. Profile may import Core. The coupling thresholds count distinct source contexts. Each component has a complexity warning above ten. All six adopted budgets have warning severity.

The manually reviewed origin O includes the runner source, the project binding, root package manifest, compiler configuration and exact runner shrinkwrap. The Harness binds its own npm shrinkwrap. An application can keep its package-manager lock and store the separate runner lock at `.architecture/runner-shrinkwrap.json`. Version 0.1.0 uses dependency-cruiser 18.9.0, TypeScript 5.9.3, ESLint 10.16.0 and @typescript-eslint/parser 8.71.0. This slice supports a single root package and compiler configuration, committed regular TypeScript sources, public entries and explicit production roots. It reports uncertainty for unsupported resolver inputs, computed targets and missing capabilities. The full greenfield profile also needs ownership and contract evidence.

After independent review, a maintainer can adopt O in a decision-only target commit B with a record at `.architecture/adoption.json`. The record names O, the reviewer and the maintainer. The two identities must differ. The target branch supplies the trust boundary for this manual procedure. The record carries arrays of scoped deltas, hard budget decisions and one-change exceptions. The complete working examples are in `scripts/history.mjs` and `scripts/verify-package.mjs`. Before first adoption the project check is incomplete.

A delta identifies the change, protected file, exact JSON pointer, before/after canonical SHA-256 digests, reviewer, maintainer and decision ID. Other edits keep the old binding and produce GOV-01. A hard threshold requires its own approved decision matching the entire budget binding. A temporary exception matches the approved binding, rule, metric, scope and change and keeps the measured value in the report. When a project accepts an amended binding, it records the newly reviewed origin in a decision-only target commit before the next feature. A stale base is incomplete.

## Reproducing CI

The candidate package job runs the same commands as local verification. Its package-evidence artifact contains `manifest.json`, `candidate.tgz` and the individual reports. Compare the package hash and every entry under `runs` in the local and hosted manifests. The three ordinary fixture jobs independently install the tarball, regenerate a clean, violating or incomplete history, propagate the real process exit and upload the report even on failure. The violating and incomplete controls deliberately produce failed jobs.

The three ordinary fixture reports use the same B/I pairs as their entries in the package manifest. For a real pull request, the trusted event number supplies the change ID (for example `pr-5`). Scope CI decisions to that ID and use it for local reproduction. The separate project job verifies the event's base and head commits, loads the reviewed runner from the accepted origin, and examines the candidate as data. The initial Phase 3 target has no adopted checker. Its bootstrap preflight produces exit 2 and uploads the exact event pair with the diagnostic. Package validation and the self-check on a disposable copy of the real Harness sources provide separate evidence. A subsequent PR targeting the accepted Phase 4 branch can use the runner from `ae3e46f` for project conformance.

The Orders/Warehouse tests run in a separate process through the public functions. They verify the two-way wiring and shared instances, the exact checkout request sent to the warehouse, refusal handling and preservation of stock. The dropped-item mutation deliberately fails the behavioral tests with a clean graph.
