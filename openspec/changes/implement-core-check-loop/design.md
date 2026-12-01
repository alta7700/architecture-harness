# Design

## Context

The [accepted CLI contract](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture/README.md) specifies full Git IDs, stdout JSON, separate diagnostics and exits 0/1/2. The [worked report](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture/examples/check-report.json) supplies the fields and input-digest convention. The checkout has no npm package, product TypeScript or CI workflow at the accepted base.

## Goals / Non-Goals

Deliver the graph and budget slice as an installable npm tarball, one direct check path, synthetic Git controls and an actual CI run. A complete greenfield policy can require more capabilities than this package supplies. A caller then receives an incomplete report. Public registry publication, OpenSpec transition gates, full onboarding and an evaluation benchmark have later decision points.

## Business-module boundaries in the first TypeScript profile

At [PR #5 revision 78c2ef0](https://github.com/alta7700/architecture-harness/commit/78c2ef0398aef8a9202459c49fff184082387181) the maintainer chose the source graph for context cycles and distinct-context coupling. The new decision tightens DEP-01 for the profile's business modules. The earlier [Phase 3 public-import control](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/architecture/verification.md) treated a permitted direction and public entry as sufficient. Here the imported item must also be a public type and its import must disappear completely from emitted JavaScript. A direct import of another business module's operation fails even when both the direction and entry are approved and the graph is acyclic.

The adopted binding identifies business roots, each module's `public.ts`, the application composition root and its per-consumer assembly files. Classify a file by its approved role and resolved path. For example, `app/bootstrap/orders.ts` belongs to application assembly even though the filename refers to Orders. Changes to these classifications are policy inputs. The generic Harness core and its own driver/adapter layout retain their project bindings.

| Source → target | What the graph check verifies |
| --- | --- |
| Orders → Warehouse | An import of public types from Warehouse's `public.ts` can pass in an approved direction when fully erased. Several types from Warehouse contribute one context to Orders' coupling. Imports from a private file, an imported foreign operation, or an import that loads Warehouse at runtime block. |
| Orders ↔ Warehouse | Two individually permitted, fully erased public-type imports in opposite directions still form a blocking source cycle. Report both file witnesses. An observed illegal value edge still appears in the graph and does not add a second count for the same target. |
| Business module → application bootstrap | Block this dependency for every import kind. The consumer obtains operations as explicit factory parameters. |
| Consumer bootstrap or common entry → business module | Runtime wiring and instance creation may use the module's public entry. A private target blocks even if reached through a path alias. The common entry can import each consumer's assembly function. |
| Consumer bootstrap → another consumer's bootstrap | Block the edge. The common application entry invokes both assembly functions. It creates module instances once and registers the resulting handlers. |

For a cross-business import, check both the public symbol and the emitted edge. Use the TypeScript symbol at the public entry, following aliases, to distinguish a type declaration from an operation value. With TypeScript 5.9.3 both an import of a public interface and an erased `typeof reserve` query can emit only `export {};`. The latter imports an operation value to infer the consumer's signature and blocks. An alias or re-export must resolve to the approved entry and preserve the applicable rule on each in-scope edge. With TypeScript 5.9.3 and `verbatimModuleSyntax`, `import type {Label}` disappeared from the emitted module, while `import {type Label}` emitted an empty import that still loads the provider. Dependency-cruiser 18.9.0 labeled both edges `type-only`. With `tsPreCompilationDeps: "specify"` only the fully erased edge also had `pre-compilation-only`. Exercise both spellings with verbatim emit on and off and compare their classification to actual compiler output. Known violations produce exit 1 with complete evidence. An unresolved required public symbol, alias or emission classification produces exit 2 and preserves independently proven violations.

### Constructing and testing a consumer

Each business module exposes operation contracts and plain TypeScript factories through `public.ts`. Orders declares the signature it needs for `reserveStock`. Its `createCheckout({ reserveStock })` returns the checkout handler. Warehouse owns the equivalent factory for shipment and declares its dependency on authorization. Factory arguments expose the dependencies directly. The fixture uses no Awilix container.

| Location | Responsibility in the reference fixture |
| --- | --- |
| Common application entry | Create one Orders and one Warehouse instance with their own state. Pass these same instances to both assembly functions, then register the checkout and shipment handlers. |
| `app/bootstrap/orders.ts` | Assemble checkout using `orders.createCheckout({ reserveStock: warehouse.reserve })`. Warehouse supplies the real public reserve operation. |
| `app/bootstrap/warehouse.ts` | Assemble shipment using `warehouse.createShipment({ authorizeShipment: orders.authorizeShipment })`. Orders supplies the real public authorization query. |

The two use cases can call in opposite directions. Each handler invokes the function supplied by its assembly file. The graph records the files that import module entries. A checkout can await a reservation. On a separate shipment request Warehouse can await authorization from Orders. Neither invocation creates a source import between the business modules. Keep bootstrap imports as application edges when checking their restrictions. Attribute the coupling of each business module to its actual source imports.

In the assembled fixture, observe one creation per module, run the registered checkout successfully, and inspect its reservation via the public API of the Warehouse instance created by the common entry. This would expose a second, disconnected instance even with a clean import graph.

Use separate evidence for public behavior. Call the real checkout from the Orders public factory with a recording `reserveStock` stub. For an order with two different line items, assert the submitted items and quantities and the checkout result when the stub refuses. Call Warehouse's real public reserve operation with insufficient stock and check through its public API that no reservation was created and the original stock remains. A graph-clean mutation that drops a line item should keep the graph check green and fail the Orders test.

Choose the invocation and transaction boundary for each use case. Awaiting a reply from Warehouse alone makes no shared transaction commitment. For confirmed payment, Payments can save the payment and its `PaymentCaptured` outbox event in one local transaction, and Orders can process the event idempotently in its own transaction. These cases illustrate interactions the profile supports. Phase 4 implements graph checks and uses small fixture tests for their behavioral boundary. Payment processing, transaction coordination and outbox delivery remain examples.

## Decisions

### One driver and a finite input set

Expose `architecture-harness check --base <sha> --head <sha> [--change <id>] --format json`. Support the Node 24 development line used in the experiments and pin exact tool versions in the lock. Build and install the pack result in a separate consumer directory for the release check. Scope the package to the project until a public release is authorized.

Read both snapshots from Git without mutating the caller's checkout. On a pull request, use the event's `base.sha` and `head.sha`, fetch both commits and verify their IDs. The default synthetic merge checkout is a different input. Use a runner with read-only project permissions and locked driver, analyzer configuration and dependencies. [GitHub pull request event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) Treat candidate source as input. Keep raw tool output or a retrievable immutable artifact with the normalized report. Emit repository-relative sorted paths and a stable digest independent of the temporary directory. If inputs cannot be loaded, still return a diagnostic JSON result and exit 2 without fabricating a revision or a successful report.

Use a manually adopted graph/budget binding in Git. Start with the accepted base, profile pin and required capabilities. Inspect changes to ownership of paths, rules, scopes, tsconfig resolution and tool pins as policy inputs. Only an explicit, independently reviewed and maintainer-approved delta for the named scope may change the effective binding. A claim of a scoped exception must match the change, rule, scope, decision and duration. Reject a known unapproved amendment even when the old checks pass. Missing, stale or unverifiable required evidence yields 2. A new project with no accepted base has no successful feature verdict. Phase 4 consumes adoption records; Phase 5 adds the onboarding workflow.

### Source coverage and measurements

Use dependency-cruiser 18.9.0 with a source-aware configuration and the locked TypeScript resolver. Enumerate files from approved production roots in the candidate tree before invoking the adapter. Cross-check reachable local modules, including newly added files, aliases, public barrels and re-exports, against that inventory and the agreed context map. Treat external packages and built-ins according to the approved resolver scope. An unmapped internal path, ambiguous context, omitted file, unresolved alias or unsupported nonliteral dynamic dependency is incomplete. Detect unsupported import expressions from source syntax when a reporter can omit them entirely.

Check source boundaries on resolved edges. Aggregate edges between declared contexts and retain file witnesses for each leg of a cycle. For coupling, group cross-context edges by the bound source module and deduplicate by target context under the approved metric definition. For complexity, pin the TypeScript parser and ESLint's classic cyclomatic calculation, take the maximum across functions in the bound module and retain the maximizing location. Include a branchless function, empty scope with inventoried files but no functions (value zero), equality, and a one-branch increment. A missing or unreadable scope is incomplete. Record the chosen algorithm/version so future changes to its branch count require a new policy decision. [Budget measurements from Research](https://github.com/alta7700/architecture-harness/blob/af9a76e10b17be0b072a89bd8a1e9dc17450671b/docs/research/phase-1/findings/A06.md)

### Evidence, CI and first self-check

Follow the version 1 input, required-check, adapter-result, evidence and verdict structure. Preserve reporter exits, findings, coverage and unresolved input. Validate the returned scope and observed input digest against driver-owned expectations. Incomplete evidence takes exit 2 and keeps every independently established violation. Confirmed violations with complete coverage take exit 1. Complete checks with warnings alone take exit 0. Findings include rule IDs and witnesses. Threshold examples in fixtures are synthetic.

Use two explicitly named CI results.

1. **Package validation.** Build from the candidate revision with read-only permissions. Install its tarball in a clean consumer and run the actual binary on deterministic fixture histories. Include clean, violating and incomplete controls. A test expecting exit 1 succeeds only if the expected finding and that exit are both present. Also check the Harness's actual new TypeScript modules in a disposable project and inject a forbidden core-to-adapter import. This validates the candidate package. Publish the exact fixture B/I values and a regeneration recipe, package digest, run URL and JSON artifact for the local comparison.
2. **Project conformance.** For a real PR, start the checker, configuration and pins from the accepted base B and examine I as data. Use the actual process exit as the job outcome and retain its report on failure. CI on the first implementation PR cannot obtain a trusted driver or binding from the Phase 3 base. Surface a bootstrap preflight result as incomplete (2), and never issue a successful project-conformance claim from the candidate's checker. Make package validation separately observable on that first branch. If the hosted workflow needs an initial push trigger, that run records the committed fixture IDs it used.

Present the initial real driver version, bindings and lock at O for independent review and maintainer adoption in B. Project conformance can first succeed on a later candidate with that accepted base on the target branch. Until then the deliverable is the working CI path, the explicit bootstrap outcome and the self-check of real sources under the disclosed fixture baseline. The live adoption decision requires the concrete inputs. Approval of this proposal authorizes building and testing the candidate package.

## Risks / Trade-offs

- Analyzer success with zero findings may hide an empty scan. Compare driver-derived scope, parse pinned output and retain evidence of both missing coverage and valid findings.
- Git inputs can move between a local run and CI. Record full IDs and the chosen toolchain. Rerun after either accepted base or candidate changes.
- A hosted PR check demonstrates the workflow result. Enforcing a repository-wide merge rule or publishing npm credentials requires a separate maintainer operation. Shared credentials continue to limit identity assurances.
