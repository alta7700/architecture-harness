# Design

## Context

The [accepted CLI contract](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture/README.md) specifies full Git IDs, stdout JSON, separate diagnostics and exits 0/1/2. The [worked report](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture/examples/check-report.json) supplies the fields and input-digest convention. The checkout has no npm package, product TypeScript or CI workflow at the accepted base.

## Goals / Non-Goals

Deliver the graph and budget slice as an installable npm tarball, one direct check path, synthetic Git controls and an actual CI run. A complete greenfield policy can require more capabilities than this package supplies. A caller then receives an incomplete report. Public registry publication, OpenSpec transition gates, full onboarding and an evaluation benchmark have later decision points.

## Two choices for the maintainer

A exports a public function that accepts B's public type. B calls that function. Both individual context directions in this example are permitted. With TypeScript 5.9.3 the emitted A module has no import of B. With dependency-cruiser 18.9.0, turning on pre-compilation dependencies exposed the additional A → B edge as `type-only`. The two graphs answer different questions.

| Decision | Proposed behavior for this release | Cost and alternative |
| --- | --- | --- |
| Cycle through a type-only edge | Block a context cycle in the **source** graph. A change to B's public type can force A to change, so the two contexts already depend on each other. Label the witness so a reviewer sees the erased edge. | Valid runtime initialization can still get a failing build. Using runtime-only cycles permits this case and gives a narrower acyclicity guarantee. |
| Counting distinct imported contexts | Count a context referenced exclusively through public types **once**. Importing values from it as well keeps the total at one. Use the source definition in the metric identity and report. | A context sharing many public types can attract a warning. A runtime-only metric would count zero until the first value import. |

The author recommends both source definitions. They are separate policy decisions for approval on this proposal. Record the selected pair and concrete expected verdicts before Apply. The package needs only the approved pair for this release. These choices do not establish numeric hard limits. Under either pair a direct import of a foreign internal type still violates the public-entry rule.

## Decisions

### One driver and a finite input set

Expose `architecture-harness check --base <sha> --head <sha> [--change <id>] --format json`. Support the Node 24 development line used in the experiments and pin exact tool versions in the lock. Build and install the pack result in a separate consumer directory for the release check. Scope the package to the project until a public release is authorized.

Read both snapshots from Git without mutating the caller's checkout. CI gets B from its accepted target and I from the PR event. Use a runner with read-only project permissions and locked driver, analyzer configuration and dependencies. Treat candidate source as input. Keep raw tool output or a retrievable immutable artifact with the normalized report. Emit repository-relative sorted paths and a stable digest independent of the temporary directory. If inputs cannot be loaded, still return a diagnostic JSON result and exit 2 without fabricating a revision or a successful report.

Use a manually adopted graph/budget binding in Git. Start with the accepted base, profile pin and required capabilities. Inspect changes to ownership of paths, rules, scopes, tsconfig resolution and tool pins as policy inputs. Only an explicit, independently reviewed and maintainer-approved delta for the named scope may change the effective binding. A claim of a scoped exception must match the change, rule, scope, decision and duration. Reject a known unapproved amendment even when the old checks pass. Missing, stale or unverifiable required evidence yields 2. A new project with no accepted base has no successful feature verdict. Phase 4 consumes adoption records; Phase 5 adds the onboarding workflow.

### Source coverage and measurements

Use dependency-cruiser 18.9.0 with a source-aware configuration and the locked TypeScript resolver. Enumerate files from approved production roots in the candidate tree before invoking the adapter. Cross-check reachable local modules, including newly added files, aliases, public barrels and re-exports, against that inventory and the agreed context map. Treat external packages and built-ins according to the approved resolver scope. An unmapped internal path, ambiguous context, omitted file, unresolved alias or unsupported nonliteral dynamic dependency is incomplete. Detect unsupported import expressions from source syntax when a reporter can omit them entirely.

Check source boundaries on resolved edges. Aggregate edges between declared contexts and retain file witnesses for each leg of a cycle. For coupling, group cross-context edges by the bound source module and deduplicate by target context under the approved metric definition. For complexity, pin the TypeScript parser and ESLint's classic cyclomatic calculation, take the maximum across functions in the bound module and retain the maximizing location. Include a branchless function, empty scope with inventoried files but no functions (value zero), equality, and a one-branch increment. A missing or unreadable scope is incomplete. Record the chosen algorithm/version so future changes to its branch count require a new policy decision. [Budget measurements from Research](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/research/phase-1/findings/A06.md)

### Evidence, CI and first self-check

Follow the version 1 input, required-check, adapter-result, evidence and verdict structure. Preserve reporter exits, findings, coverage and unresolved input. Validate the returned scope and observed input digest against driver-owned expectations. Incomplete evidence takes exit 2 and keeps every independently established violation. Confirmed violations with complete coverage take exit 1. Complete checks with warnings alone take exit 0. Findings include rule IDs and witnesses. Threshold examples in fixtures are synthetic.

Use isolated Git histories to test the actual binary on real revisions. The CI job builds and tests the package, invokes the same check as the local instructions, retains its JSON on all outcomes, and fails for an unexpected result or a failed conformance check. Keep tests that *expect* exits 1 or 2 separate from the direct job whose process status controls conformance. Supply evidence comparing local and hosted results on the same pair of commits.

The target of the first self-check is the Harness's own new TypeScript modules. Map driver → core and driver → adapters, with the core independent of the driver, concrete tools and OpenSpec. During bootstrap replay the actual sources in a disposable two-revision project with an explicitly labeled fixture base and then inject one forbidden core-to-adapter import. Report the clean and failing outcomes separately from verification against an adopted repository base. Stage the actual project binding and pins for independent review and maintainer adoption as required by the accepted first-baseline procedure. Until that adoption, real repository conformance reports incomplete. A green fixture test alone cannot count as a green repository conformance check.

## Risks / Trade-offs

- Analyzer success with zero findings may hide an empty scan. Compare driver-derived scope, parse pinned output and retain evidence of both missing coverage and valid findings.
- Git inputs can move between a local run and CI. Record full IDs and the chosen toolchain. Rerun after either accepted base or candidate changes.
- A hosted PR check demonstrates the workflow result. Enforcing a repository-wide merge rule or publishing npm credentials requires a separate maintainer operation. Shared credentials continue to limit identity assurances.
