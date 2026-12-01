# Phase 4 acceptance evidence

The maintainer approved the [design at e89bf65](https://github.com/alta7700/architecture-harness/tree/e89bf65ae9eab23c9483f402dca63e494c2217ac/openspec/changes/implement-core-check-loop). The [implementation diff](https://github.com/alta7700/architecture-harness/compare/e89bf65ae9eab23c9483f402dca63e494c2217ac...ae3e46f4549c3932143e165cf8f6b91f08b34aa9) ends at the adopted origin O, `ae3e46f4549c3932143e165cf8f6b91f08b34aa9`. The [GitHub PR run](https://github.com/alta7700/architecture-harness/actions/runs/46730682826) used the Phase 3 target `af9a76e10b17be0b072a89bd8a1e9dc17450671b` and that exact head. Its project change ID is `pr-5`.

## Adopted inputs

| Adopted input at O | Identity or setting |
| --- | --- |
| [Project binding](https://github.com/alta7700/architecture-harness/blob/ae3e46f4549c3932143e165cf8f6b91f08b34aa9/.architecture/project.json) | Git blob `98a7ab1512a71c8a1b9e9c3a5cca63afbc51dbda`. Driver → Core/Profile, Profile → Core. Coupling warnings above 2, 1 and 0 for Driver, Profile and Core respectively. Maximum function complexity warns above 10 in each component. |
| [Package and exact pins](https://github.com/alta7700/architecture-harness/blob/ae3e46f4549c3932143e165cf8f6b91f08b34aa9/npm-shrinkwrap.json) | architecture-harness 0.1.0, graph-budget-slice@0.1.0. Lock blob `c77b2cb03813efbd10c87e018f5dfd3870aae6fb`. TypeScript 5.9.3, dependency-cruiser 18.9.0, ESLint 10.16.0 and @typescript-eslint/parser 8.71.0. |
| Package manifest and TypeScript configuration | Git blobs `9a7a1450ec97ae6995582b362771d9ccb3af0516` and `0ec65a633085652ab2030d3be96289871a6e5388`. |
| Installed tarball | Node 24.18.0. SHA-256 `2e6334de47b046b64da0185805b758e500198076cbf6d4399311cd7a4be1bc28`. |

On 2026-12-01 the maintainer accepted Phase 4 and approved O as the baseline for the checker and Harness rules. The [decision-only commit B](https://github.com/alta7700/architecture-harness/blob/06fc0edb89bb31197e752726fdf7e348fa66797a/.architecture/adoption.json) records the origin and reviewer with empty lists of exceptions, hard limits and scoped amendments. The [review handoff](https://github.com/alta7700/architecture-harness/commit/991293f5a02389da786d75f3f9ff9512d7f9c8d2) identifies the submission. At the original Phase 3 PR base the conformance job recorded incomplete verification and exited 2. A later PR targeting an adopted B can run the accepted checker. The project job reads its change ID from the trusted event number. It obtains source and dependencies for the runner from the reviewed origin reachable from B, then passes both event commits to that runner.

## Package and CI

Run `npm ci --ignore-scripts`, `npm test` and `npm run verify:package` at O. See the [reproduction instructions](https://github.com/alta7700/architecture-harness/blob/ae3e46f4549c3932143e165cf8f6b91f08b34aa9/docs/architecture/core-check.md). The [package evidence](https://github.com/alta7700/architecture-harness/actions/runs/46730682826/artifacts/15533369049) contains 44 CLI reports, separate diagnostics, the package, its manifest and the mutation test output. The [project report](https://github.com/alta7700/architecture-harness/actions/runs/46730682826/artifacts/15532404471) records the first-base preflight.

The ordinary fixture histories share B `fd065c58aa735fd9f3335971c3a66f86fc1bd994`. Each raw job installs the tarball in a fresh consumer and propagates the actual exit of the checker.

| Job | Candidate I | Expected process result |
| --- | --- | --- |
| [Clean report](https://github.com/alta7700/architecture-harness/actions/runs/46730682826/artifacts/15533019315) | `fd065c58aa735fd9f3335971c3a66f86fc1bd994` | 0, complete |
| [Violation report](https://github.com/alta7700/architecture-harness/actions/runs/46730682826/artifacts/15531633223) | `cb577ee5b54fdb0390f46ab9b23988870f1f6a40` | 1, the public value import blocks and Warehouse counts once |
| [Incomplete report](https://github.com/alta7700/architecture-harness/actions/runs/46730682826/artifacts/15534100924) | `967999dfd1cdda9586e4bc1fc1f937658a806779` | 2, the dynamic target cannot be determined |
| Accepted-base project conformance | `ae3e46f4549c3932143e165cf8f6b91f08b34aa9` | 2, the real Phase 3 target has no adopted driver |

The hosted package job and raw clean job passed. The two negative fixture jobs failed with their expected check exits, and the project job failed at bootstrap preflight. The tarball matched byte for byte between local, independent clean archive and hosted builds. All 44 manifest entries matched, including B/I, normalized digests and exits. The three separately downloaded raw reports matched their local inputs, required coverage, adapter results, graph edges and verdicts.

The self-check regenerates a disposable Git history with all eight production files. Its synthetic B is `24f11e8a284ef3e864d701107bba3a19afc17a99`. The same revision passes with three warnings. A Core → Profile import at `9c20caf7edb16a9eaba3cd17e4762b607f0f808c` produces exit 1 and file witnesses. An additional local exercise ran the exact project job shell against a temporary decision-only B `3397b272c48ede93efb95a4af457314512763836` adopting O. The job built the checker from O. For a clean candidate, a forbidden Core dependency and an unsupported computed target, its process and reports returned 0, 1 and 2 respectively.

## Implementation review and coverage

| Obligation | Evidence exercised |
| --- | --- |
| Committed inputs and governance | Packed executable, subdirectory, dirty worktree, committed fix, invalid ID, missing first adoption, separate runner lock, approved scoped delta, unapproved relaxation, whole policy directory removal, later decision-only adoption, one-change exception, expired hard limit and missing write-ownership capability. |
| Source graph and budgets | Erased versus retained loads under both compiler settings, mixed imports from one module, erased queries naming a value, public type aliases and re-exports, private entries, unresolved symbols, layer direction, aggregate context cycle with both file edges, computed targets and uncovered files. Complexity controls cover no functions, a branchless function, equality and a one-branch increment. |
| Evidence and precedence | Core tests reject missing, stale, duplicate and malformed outputs and unsupported reporter formats, preserve confirmed findings with partial coverage, and reject an unverified exception. A native zero exit can still carry a blocking boundary violation. |
| Composition and behavior | Four isolated forbidden imports cover both directions around bootstrap, another consumer's assembly, and private factory access from the common entry. Three independent public tests exercise shared creation, two-way operations, the full checkout request, refusal and preserved stock. Dropping one line item keeps the graph green and fails the public Orders test. |

On the final O revision the independent reviewer confirmed all 19 approved scenarios, reproduced the four core tests, three behavior tests, negative mutation and 44 packaged checks, and verified the downloaded CI artifacts. A separate execution of the project workflow step applied an approved `pr-5` delta using the runner from a synthetic adopted origin. OpenSpec 2.2.0 validated the named change and all six workspace items. The reviewer found the implementation ready for maintainer acceptance.

Independent review exposed an inaccurate mixed-edge label, loss of missing-symbol evidence beside a known value, a false namespace-type finding, an unchecked report format, irrelevant documentation symlinks, restoration of removed policy files, and the next-feature baseline transition. Further review caught a missing change ID in the project job and a file-mode difference between fresh and incremental tarballs. The final controls include the corresponding cases. The new origin procedure is documented in the reproduction guide.

The reviewer closed the three ordinary self-check warnings for this pilot revision. The measured values and thresholds remain in the report.

| Component | Maximum / warning threshold | Review disposition |
| --- | --- | --- |
| Core | 42 / 10 in `finish` | One verdict reconciles schema, identity, coverage, exceptions and exit precedence. A malformed report and a simultaneous proven violation have independent controls. Core imports zero project contexts. |
| Driver | 32 / 10 in policy validation | The function validates the accepted input boundary, including context roles, scope and the exact hard-budget decision. Delta, deletion and subsequent adoption controls exercise this boundary. Driver imports the two approved contexts. |
| Profile | 37 / 10 in `inspectSources` | The adapter relates TypeScript declarations and emitted positions to native graph coverage. Mixed, missing and computed targets have distinct controls. Its one imported project context is Core. |

The deliverable covers a manually adopted graph/budget slice on committed TypeScript sources. Ownership enforcement, full contract evidence, onboarding, lifecycle gates and the evaluation benchmark retain their later decision points. A project that requires an unavailable capability receives exit 2.

## Synchronized architecture model

The canonical specification incorporates the six Phase 4 requirements and nineteen scenarios. The archived delta preserves their approved wording. The project binding at O and the decision at B identify the executable policy. The following Git blobs identify the architecture text at closure even after a later phase changes those paths.

- `docs/adr/0003-core-check-adoption.md` — `51d231880758f4e5c8e00628103b833b64f92b6d`.
- `openspec/specs/architecture-verification/spec.md` — `b946004a11d3904f37d0aeb9c6662e235aedabc2`.
